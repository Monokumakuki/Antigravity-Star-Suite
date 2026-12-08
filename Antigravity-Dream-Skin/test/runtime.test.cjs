const{test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const{DreamSkinSettings}=require("../src/domain/settings.cjs"),{DreamSkinThemeLoader}=require("../src/domain/theme-loader.cjs");
test("output glass mode persists, validates and reaches host payload",()=>{
 const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),"dream-output-")),"settings.json"),s=new DreamSkinSettings(file);
 assert.equal(s.get("outputMode"),"transparent");s.update({outputMode:"glass"});assert.equal(new DreamSkinSettings(file).get("outputMode"),"glass");
 assert.equal(new DreamSkinThemeLoader().payload(s.getAll()).outputMode,"glass");s.update({outputMode:"invalid"});assert.equal(s.get("outputMode"),"transparent");
});
test("missing or corrupt wallpaper resources leave the loader available for recovery",()=>{
 const rootDir=fs.mkdtempSync(path.join(os.tmpdir(),"dream-missing-"));
 const loader=new DreamSkinThemeLoader({rootDir});
 assert.throws(()=>loader.verifyIntegrity(),/清单缺失或损坏/);
 fs.mkdirSync(loader.wallpaperPackDir,{recursive:true});
 fs.writeFileSync(path.join(loader.wallpaperPackDir,"manifest.json"),JSON.stringify({file:"wallpaper.png",sha256:"invalid"}));
 assert.throws(()=>loader.verifyIntegrity(),/图片无法读取/);
 fs.writeFileSync(path.join(loader.wallpaperPackDir,"wallpaper.png"),"damaged");
 assert.throws(()=>loader.verifyIntegrity(),/校验失败/);
});
test("disabled by default, zero scrim survives reload, protection cannot be disabled",()=>{const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),"dream-test-")),"settings.json"),s=new DreamSkinSettings(file);assert.equal(s.get("enabled"),false);s.update({scrim:0,fit:"cover",protectEditor:false});assert.equal(new DreamSkinSettings(file).get("scrim"),0);assert.equal(s.get("protectEditor"),true);});
test("wallpaper hash and safe path verified, payload contains original image",()=>{const l=new DreamSkinThemeLoader(),v=l.verifyIntegrity();assert.equal(v.width,1672);assert.equal(v.height,941);assert(l.payload({scrim:0,fit:"contain"}).image.startsWith("data:image/png;base64,"));assert.equal(l.payload({scrim:0}).scrim,0);l.manifest.file="../escape.png";assert.throws(()=>l.verifyIntegrity(),/无效壁纸路径/);});

const {HostController}=require("../src/domain/host-controller.cjs");
function fixture(){
 let state={themed:false},blockSnapshot=null,blockApply=null;
 const applied=[],writes=[];
 const client={
  closed:false,
  async evaluate(expression){
   if(expression.startsWith("({ready:")){
    if(blockSnapshot){const gate=blockSnapshot;blockSnapshot=null;await gate;}
    return {...state};
   }
   if(expression.startsWith("(async function installTheme")){
    const payload=JSON.parse(expression.slice(expression.lastIndexOf(")({")+2,-1));
    applied.push(payload);
    if(blockApply){const gate=blockApply;blockApply=null;await gate;}
    state={themed:true,owner:payload.owner};
    return {applied:true};
   }
   if(expression.includes("destroy()")){
    if(!expression.includes("===")||state.owner===controller.owner){writes.push("destroy");state={themed:false};}
    return null;
   }
   throw new Error("Unexpected operation");
  },
  close(){this.closed=true;}
 };
 const controller=new HostController(
  {payload:settings=>({...settings,image:"data:image/png;base64,fixture"})},
  ()=>{},
  {discover:async()=>({target:{webSocketDebuggerUrl:"ws://127.0.0.1:1/test"}}),createClient:()=>client}
 );
 return {controller,applied,writes,setState:v=>state=v,holdSnapshot:p=>blockSnapshot=p,holdApply:p=>blockApply=p};
}
const nextTask=()=>new Promise(resolve=>setImmediate(resolve));

test("latest disabled setting drains an in-flight connection before update resolves",async()=>{
 const f=fixture();let release;f.holdSnapshot(new Promise(resolve=>release=resolve));
 const first=f.controller.update({enabled:true,fit:"contain",scrim:12});
 await nextTask();
 const last=f.controller.update({enabled:false,fit:"cover",scrim:0});
 release();await Promise.all([first,last]);
 assert.equal(f.applied.length,0);
 assert.equal(f.controller.status.applied,false);
 assert.equal(f.controller.settings.scrim,0);
 await f.controller.stop();
});

test("an update during apply is flushed and caller mutations cannot change a queued setting",async()=>{
 const f=fixture();let release;f.holdApply(new Promise(resolve=>release=resolve));
 const settings={enabled:true,fit:"contain",scrim:12};
 const first=f.controller.update(settings);settings.fit="invalid-caller-mutation";
 await nextTask();
 const final=f.controller.update({enabled:true,fit:"cover",scrim:0});
 release();await Promise.all([first,final]);
 assert.equal(f.applied[0].fit,"contain");
 assert.equal(f.applied.at(-1).fit,"cover");
 assert.equal(f.applied.at(-1).scrim,0);
 await f.controller.stop();assert.equal(f.writes.length,1);
});

test("another owner's skin remains untouched and status never falsely claims it was restored",async()=>{
 const f=fixture();f.setState({themed:true,owner:"other-owner"});
 await f.controller.update({enabled:false});
 assert.match(f.controller.status.message,/另一个/);
 await f.controller.update({enabled:true,fit:"contain",scrim:12});
 assert.equal(f.controller.status.connected,true);
 assert.equal(f.controller.status.applied,false);
 assert.equal(f.applied.length,0);
 await f.controller.stop();assert.equal(f.writes.length,0);
});

test("a local peer that never upgrades to WebSocket has a bounded handshake",async t=>{
 const net=require("node:net"),{Cdp}=require("../../shared/host.cjs"),sockets=new Set();
 const server=net.createServer(socket=>{sockets.add(socket);socket.on("close",()=>sockets.delete(socket));});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 t.after(async()=>{for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve));});
 const client=new Cdp("ws://127.0.0.1:"+server.address().port+"/",{handshakeTimeout:40});
 const start=Date.now();
 await assert.rejects(client.send("Runtime.evaluate"),/handshake.*timed out/i);
 client.close();assert(Date.now()-start<3000);
});

test('wallpaper positioning and zoom survive restart and clamp invalid ranges',()=>{
 const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'dream-pan-')),'settings.json'),s=new DreamSkinSettings(file);
 s.update({positionX:12,positionY:73,zoom:1.4});const restored=new DreamSkinSettings(file);assert.equal(restored.get('positionX'),12);assert.equal(restored.get('positionY'),73);assert.equal(restored.get('zoom'),1.4);
 s.update({positionX:-1,positionY:999,zoom:99});assert.equal(s.get('positionX'),0);assert.equal(s.get('positionY'),100);assert.equal(s.get('zoom'),2.2);
 const payload=new DreamSkinThemeLoader().payload(restored.getAll());assert.equal(payload.positionX,12);assert.equal(payload.positionY,73);assert.equal(payload.zoom,1.4);
});

test('DreamSkinSettings recovers from BOM or corrupt primary file via .bak backup', () => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dream-bak-'));
 const file = path.join(dir, 'settings.json');
 const s = new DreamSkinSettings(file);
 s.update({ enabled: true, outputMode: 'glass', opacity: 100, cardOpacity: 10, glassBlur: 6, wallpaperId: 'h5:carbon-c06' });
 s.update({ scrim: 14 });
 fs.writeFileSync(file, '{broken-json');
 const recovered = new DreamSkinSettings(file);
 assert.equal(recovered.get('enabled'), true);
 assert.equal(recovered.get('outputMode'), 'glass');
 assert.equal(recovered.get('opacity'), 100);
 assert.equal(recovered.get('cardOpacity'), 10);
 assert.equal(recovered.get('wallpaperId'), 'h5:carbon-c06');

 fs.writeFileSync(file, '\uFEFF' + JSON.stringify(recovered.getAll()));
 const bomLoaded = new DreamSkinSettings(file);
 assert.equal(bomLoaded.get('opacity'), 100);
 assert.equal(bomLoaded.get('glassBlur'), 6);
});

test('installTheme dark detection and real frosted glass over H5 HTML without poster override', async () => {
 const { installTheme } = require('../src/host/theme.cjs');
 const makeStyleMap = () => {
  const map = new Map();
  return {
   setProperty(k, v) { map.set(k, String(v)); },
   getPropertyValue(k) { return map.get(k) || ''; },
   removeProperty(k) { map.delete(k); },
   getPropertyPriority() { return ''; },
   get backgroundColor() { return map.get('backgroundColor') || ''; },
   set backgroundColor(v) { map.set('backgroundColor', String(v)); },
   get backgroundImage() { return map.get('backgroundImage') || ''; },
   set backgroundImage(v) { map.set('backgroundImage', String(v)); },
   get opacity() { return map.get('opacity') || ''; },
   set opacity(v) { map.set('opacity', String(v)); },
  };
 };
 const makeEl = (tag) => {
  const attrs = new Map(), children = [];
  const el = {
   tagName: tag.toUpperCase(),
   id: '',
   className: '',
   style: makeStyleMap(),
   dataset: {},
   textContent: '',
   isConnected: true,
   children,
   parentElement: null,
   contentWindow: null,
   classList: { add() {}, remove() {}, contains() { return false; } },
   setAttribute(k, v) { attrs.set(k, String(v)); },
   getAttribute(k) { return attrs.get(k) ?? null; },
   hasAttribute(k) { return attrs.has(k); },
   removeAttribute(k) { attrs.delete(k); },
   append(...items) { for (const x of items) { children.push(x); x.parentElement = el; } },
   prepend(...items) { for (const x of [...items].reverse()) { children.unshift(x); x.parentElement = el; } },
   remove() { el.isConnected = false; },
   contains(other) { return other === el || children.includes(other); },
   querySelectorAll() { return []; },
   querySelector() { return null; },
   closest() { return null; },
   matches() { return false; },
   addEventListener() {},
   getBoundingClientRect() { return { left: 0, top: 0, width: 1200, height: 800, bottom: 800 }; },
  };
  return el;
 };
 const rootEl = makeEl('div'); rootEl.id = 'root';
 const bodyEl = makeEl('body'); bodyEl.append(rootEl);
 const headEl = makeEl('head');
 const docEl = makeEl('html'); docEl.className = 'dark'; docEl.append(headEl, bodyEl);
 const created = [];
 globalThis.document = {
  documentElement: docEl,
  head: headEl,
  body: bodyEl,
  hidden: false,
  getElementById(id) { return created.find(x => x.id === id) || null; },
  querySelector(sel) { return sel.includes('#root') ? rootEl : null; },
  querySelectorAll() { return []; },
  createElement(tag) { const el = makeEl(tag); created.push(el); return el; },
  addEventListener() {},
  removeEventListener() {},
 };
 globalThis.getComputedStyle = (el) => ({
  backgroundColor: 'rgba(0, 0, 0, 0)',
  color: el === rootEl ? 'rgb(228, 228, 231)' : 'rgb(0, 0, 0)',
  getPropertyValue() { return ''; },
 });
 globalThis.MutationObserver = class { observe() {} disconnect() {} };
 globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
 globalThis.Image = class { addEventListener() {} };
 globalThis.addEventListener = () => {};
 globalThis.removeEventListener = () => {};
 globalThis.innerWidth = 1200; globalThis.innerHeight = 800;
 globalThis.window = globalThis;
 try {
  const status = await installTheme({
   owner: 'test-owner',
   mediaKey: 'h5:carbon-c06',
   htmlUrl: 'http://127.0.0.1:1/t/media/c06.html',
   opacity: 1,
   scrim: 0.14,
   fit: 'adaptive',
   outputMode: 'glass',
   composerStyle: 'glass',
   glassBlur: 6,
   cardOpacity: 10,
   sidebarTransparent: true,
   sidebarOpacity: 76,
  });
  assert.equal(status.applied, true);
  const layer = created.find(x => x.id === 'agy-dream-wallpaper-v2');
  const options = created.find(x => x.id === 'agy-dream-options-v2');
  assert.equal(layer.style.backgroundColor, '#242033');
  assert.match(options.textContent, /rgb\(31 25 49 \/ 0\.052\)/);
  assert.match(options.textContent, /backdrop-filter:blur\(6px\)/);
  assert.doesNotMatch(options.textContent, /--agy-dream-glass-poster/);
  assert.match(options.textContent, /:is\(ul,ol\)\[data-agy-dream-segment\].*padding-inline-start:34px!important/);
  globalThis.window.__agyDreamSkinV2?.destroy();
 } finally {
  delete globalThis.document;
  delete globalThis.getComputedStyle;
  delete globalThis.MutationObserver;
  delete globalThis.ResizeObserver;
  delete globalThis.Image;
  delete globalThis.window;
 }
});

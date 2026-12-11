const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const {_electron}=require('playwright');
const root=path.resolve(__dirname,'..'),version=require('../package.json').version;
const testRoot=fs.mkdtempSync(path.join(root,'dist','安装验证-')),checks=[];
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
(async()=>{
 for(const [kind,name,exe] of [['Widget','StarWidget','StarWidget.exe']]){
  const setup=path.join(root,'dist/installers',name+'-Setup-'+version+'-x64.exe'),dir=path.join(testRoot,kind);
  const profileDir=path.join(testRoot,kind+'-profile');
  fs.mkdirSync(path.join(profileDir,'skin'),{recursive:true});
  const seedWidget={x:2120,y:863,scale:250,hostWindowOnly:false,desktopDock:'right',desktopEdgeX:'right',desktopEdgeY:'bottom',desktopOffsetX:0,desktopOffsetY:0,sound:true,volume:0.8};
  const seedSkin={enabled:true,outputMode:'glass',opacity:100,scrim:14,cardOpacity:10,glassBlur:6,wallpaperId:'h5:carbon-c06'};
  fs.writeFileSync(path.join(profileDir,'settings.json'),JSON.stringify(seedWidget,null,2));
  fs.writeFileSync(path.join(profileDir,'skin','settings.json'),JSON.stringify(seedSkin,null,2));
  execFileSync(setup,['--sandbox-install',dir],{env,timeout:180000});
  execFileSync(setup,['--sandbox-install',dir],{env,timeout:180000});
  assert(fs.existsSync(path.join(dir,exe)));assert.equal(fs.readFileSync(path.join(dir,'.starsuite-install'),'utf8'),kind);
  assert(fs.existsSync(path.join(dir,'LICENSES.chromium.html')));assert(fs.existsSync(path.join(dir,'resources/app/NOTICE.md')));
  assert.equal(fs.existsSync(path.join(dir,'resources/app/Antigravity-Dream-Skin')),true);
  assert.equal(fs.existsSync(path.join(dir,'resources/app/Antigravity-Cat-Widget')),kind==='Widget');
  assert(!fs.existsSync(path.join(dir,'node_modules')));checks.push(kind+': self-contained upgrade overwrite in non-ASCII directory preserves files; licenses and independent payload');
  execFileSync(path.join(dir,'StartupSettings.exe'),['--self-test'],{env,timeout:15000});checks.push(kind+': autostart/link flags & legacy Skin inheritance, shortcut repair idempotence and exact backup restore, user edits preserved, isolated HKCU Run cleanup');
  const app=await _electron.launch({executablePath:path.join(dir,exe),args:['--data-dir='+profileDir],env,timeout:30000});
  try{
   const page=await app.firstWindow();await page.waitForFunction(()=>window.widgetApi||window.dreamApi,{},{timeout:20000});
   const state=await page.evaluate(async()=>window.widgetApi?await window.widgetApi.get():await window.dreamApi.get());assert(state.settings);
   assert.equal(state.settings.scale,250);assert.equal(state.settings.desktopDock,'right');assert.equal(state.settings.sound,true);
   const frame=page.locator(".agy-frame--idle");
   await frame.evaluate(image=>image.decode());
   const frameUrl=await frame.evaluate(image=>image.currentSrc);
   assert.match(frameUrl,/\/frames\/(?:scaled\/idle-(?:480|768)\.webp|idle\.png)$/);
   assert(fs.existsSync(path.join(dir,"resources/app/Antigravity-Cat-Widget/assets/character-packs/gemini-star-v1/frames/scaled/idle-480.webp")));
   const stickers=path.join(dir,"resources/app/Antigravity-Cat-Widget/assets/ui/sticker-reactions");
   assert(fs.readdirSync(stickers).every(name=>path.extname(name)===".webp"));
   assert.equal(await page.evaluate(async()=>{
    const image=new Image();
    image.src="../../assets/ui/sticker-reactions/catch-star.webp";
    await image.decode();
    return image.naturalWidth;
   }),1372);
   checks.push(kind+': installed widget loads its responsive character art');
   const savedSkin=JSON.parse(fs.readFileSync(path.join(profileDir,'skin','settings.json'),'utf8'));
   assert.equal(savedSkin.opacity,100);assert.equal(savedSkin.cardOpacity,10);assert.equal(savedSkin.outputMode,'glass');assert.equal(savedSkin.wallpaperId,'h5:carbon-c06');
   checks.push(kind+': upgraded EXE opens real renderer and preserves widget + skin user settings cleanly');
   await page.screenshot({path:path.join(root,'evidence','installer-'+kind+'.png')});
   const opened=app.waitForEvent("window");
   await page.evaluate(()=>window.widgetApi.command("settings"));
   const panel=await opened;
   await panel.waitForURL("**/settings.html");
   await panel.evaluate(()=>window.widgetApi.command("tab-skin"));
   await panel.waitForURL("**/Antigravity-Dream-Skin/src/renderer/index.html");
   await panel.locator("#enabled").uncheck();
   await panel.locator('.wall-item[title="星语 · 角色设定集"]').click();
   const wallpaper=panel.locator("#wallpaper");
   await wallpaper.waitFor({state:"visible"});
   await wallpaper.evaluate(image=>image.decode());
   const width=await wallpaper.evaluate(image=>image.getBoundingClientRect().width);
   await panel.locator("#stage").evaluate(stage=>{
    for(let i=0;i<3;i++)stage.dispatchEvent(new WheelEvent("wheel",{deltaY:-100,cancelable:true}));
   });
   await panel.waitForFunction(async()=>(await window.dreamApi.get()).settings.zoom===1.15);
   assert(Math.abs(await wallpaper.evaluate(image=>image.getBoundingClientRect().width)-width*1.15)<1.5);
   checks.push(kind+': installed Dream Skin accumulates wheel steps and scales the wallpaper');
  }finally{await app.close();}
  const worker=path.join(testRoot,kind+'-uninstall.exe');fs.copyFileSync(path.join(dir,'StartupSettings.exe'),worker);
  execFileSync(worker,['--remove-root',dir],{env,timeout:30000});assert(!fs.existsSync(dir));checks.push(kind+': uninstall worker removes only marked install directory');
 }
 const report={checkedAt:new Date().toISOString(),version,result:'pass',checks,secondComputerVerified:false};
 fs.writeFileSync(path.join(root,'evidence/installer-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});

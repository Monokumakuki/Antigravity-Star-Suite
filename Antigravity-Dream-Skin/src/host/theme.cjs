// Serialized into the host by its existing local CDP endpoint. No app files are modified.
async function installTheme(config){
 const key="__agyDreamSkinV2";
 if(window[key]){if(window[key].owner!==config.owner)throw new Error("皮肤由另一个运行实例管理");if(window[key].status().applied){await window[key].update(config);return window[key].status();}window[key].destroy();}
 const pickRoot=()=>{for(const selector of ["#root","#app","#agy-app","main"]){const el=document.querySelector(selector);if(el&&el.getBoundingClientRect().height>innerHeight*.4)return el;}return [...document.body.children].find(el=>!el.id.startsWith("agy-dream")&&el.getBoundingClientRect().height>innerHeight*.4)||null;};
 const root=pickRoot();
 if(!root)return{applied:false,reason:"unsupported-root",build:(String(navigator.userAgent||"").match(/Antigravity\/[\d.]+/)||[null])[0]};
 async function prepare(theme){
  if(typeof theme.htmlUrl==="string"||typeof theme.html==="string"){
   const element=document.createElement("iframe");
   element.setAttribute("sandbox","allow-scripts");
   element.setAttribute("tabindex","-1");
   element.style.cssText="position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none";
   if(typeof theme.htmlUrl==="string"){
    element.src=theme.htmlUrl;
   }else{
    const policy='<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; script-src &apos;unsafe-inline&apos;; style-src &apos;unsafe-inline&apos;; img-src data: blob:; media-src data: blob:; connect-src data:">';
    const relay='<script>addEventListener("message",e=>{if(e.source===parent&&e.data?.type==="star-wallpaper-move")dispatchEvent(new MouseEvent("mousemove",{clientX:e.data.x,clientY:e.data.y}));});(()=>{const n=window.requestAnimationFrame.bind(window);let d=false;window.requestAnimationFrame=cb=>n(t=>{const r=cb(t);if(!d){d=true;window.requestAnimationFrame=n;try{parent.postMessage({type:"star-wallpaper-ready"},"*");}catch{}}return r;});})();<\/script>';
    element.srcdoc=theme.html.replace(/<head(?:\s[^>]*)?>/i,head=>head+policy+relay);
   }
   const poster=new Image();
   const posterSrc=theme.posterUrl||theme.glassPoster;
   if(theme.posterUrl)poster.crossOrigin="anonymous";
   if(posterSrc)poster.src=posterSrc;
   return {element,html:true,poster,posterSrc:posterSrc||null,ready:false};
  }
  if(!theme.video&&!theme.videoUrl&&!theme.staged){
   const element=new Image();
   const src=theme.imageUrl||theme.image;
   if(theme.imageUrl)element.crossOrigin="anonymous";
   await new Promise((resolve,reject)=>{
    element.onload=resolve;
    element.onerror=()=>reject(Error("壁纸图片加载失败"));
    element.src=src;
   });
   if(typeof element.decode==="function")await element.decode().catch(()=>{});
   return {element};
  }
  const element=document.createElement("video");
  Object.assign(element,{muted:true,loop:true,autoplay:true,preload:"auto",playsInline:true});
  if(theme.videoUrl)element.crossOrigin="anonymous";
  const chunks=theme.staged?window.__agyDreamStagedVideo:null;
  if(theme.staged&&(!chunks||chunks.owner!==theme.owner||!chunks.parts.length))throw Error("视频缓存不可用");
  const revokeUrl=theme.videoUrl?null:URL.createObjectURL(new Blob(chunks?.parts||[Uint8Array.fromBase64(theme.video)],{type:theme.mime}));
  const url=theme.videoUrl||revokeUrl;
  if(chunks)delete window.__agyDreamStagedVideo;
  try{
   await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("视频壁纸加载超时")),4200);
    element.onloadeddata=()=>{clearTimeout(timer);resolve();};
    element.onerror=()=>{clearTimeout(timer);reject(Error("视频壁纸解码失败"));};
    element.src=url;
   });
   return{element,video:true,revokeUrl};
  }catch(error){if(revokeUrl)URL.revokeObjectURL(revokeUrl);throw error;}
 }
 let media=await prepare(config);
 if(!root.isConnected){if(media.revokeUrl)URL.revokeObjectURL(media.revokeUrl);return{applied:false,reason:"detached-root"};}
 const saved=[],seen=new WeakSet();
 const protect=".monaco-editor,.cm-editor,.xterm,.integrated-terminal,textarea,pre,code,[contenteditable=true],[role=dialog],[role=menu],[role=listbox],[role=article],.prose,.markdown-body";
 const layer=document.createElement("div");layer.id="agy-dream-wallpaper-v2";layer.setAttribute("aria-hidden","true");
 Object.assign(layer.style,{position:"fixed",inset:"0",overflow:"hidden",zIndex:"0",pointerEvents:"none",backgroundRepeat:"no-repeat",backgroundPosition:"center",backgroundColor:"#f8f6ff"});
 const style=document.createElement("style");style.id="agy-dream-style-v2";style.textContent=`
 html.agy-dream-active-v2 img:is([alt^="agy-meme · "],[src*="/agy-meme/assets/sticker/" i],[src*="/agy-meme-data/images/" i],[src*="/plugin_data/agy-meme/images/" i]) {
  width:auto!important;height:auto!important;max-width:min(70px,100%)!important;max-height:70px!important;object-fit:contain!important;image-rendering:auto!important;
 }
 html.agy-dream-active-v2 [class~="group/media"]:has(img:is([alt^="agy-meme · "],[src*="/agy-meme/assets/sticker/" i],[src*="/agy-meme-data/images/" i],[src*="/plugin_data/agy-meme/images/" i])) {width:fit-content!important;max-width:70px!important;}
 html.agy-dream-active-v2 [class~="group/media"]:has(img:is([alt^="agy-meme · "],[src*="/agy-meme/assets/sticker/" i],[src*="/agy-meme-data/images/" i],[src*="/plugin_data/agy-meme/images/" i])) > .italic {display:none!important;}
 html.agy-dream-active-v2 [data-agy-dream-segment][data-agy-dream-sticker-only][data-agy-dream-sticker-only][data-agy-dream-sticker-only] {width:fit-content!important;max-width:92px!important;padding:6px!important;border-radius:12px!important;}
 @media (prefers-reduced-motion: no-preference) {
  #agy-dream-wallpaper-v2 {transition:opacity 180ms ease-out;}
  @starting-style {#agy-dream-wallpaper-v2 {opacity:0!important;}}
 }
 html.agy-dream-active-v2 body { background:var(--agy-dream-base-bg)!important; }
 html.agy-dream-active-v2 [data-agy-dream-root] { position:relative;z-index:1; }
 html.agy-dream-active-v2 [data-agy-dream-clear] { background-color:transparent!important;background-image:none!important; }
 html.agy-dream-active-v2 [data-agy-dream-protect] { background-color:var(--agy-dream-old-bg)!important;backdrop-filter:none!important; }
 html.agy-dream-active-v2 [data-agy-dream-card] { background-color:var(--agy-dream-card-bg)!important;backdrop-filter:blur(12px);border-radius:12px; }
 html.agy-dream-active-v2 [data-agy-dream-chrome] { background-color:var(--agy-dream-chrome-bg)!important;backdrop-filter:blur(12px); }
 html.agy-dream-active-v2 :is(.bg-sidebar,aside,[role=navigation]) {background-color:var(--agy-ui-surface)!important;background-image:radial-gradient(ellipse at 0 0,#a88ee51f,transparent 65%),repeating-linear-gradient(135deg,transparent 0 38px,#b994ee08 38px 39px)!important;border-color:#ae8eda38!important;}
 html.agy-dream-active-v2 :is(header,[role=tablist],[role=status],.titlebar) {background-color:var(--agy-ui-surface)!important;border-color:#ae8eda38!important;}
 html.agy-dream-active-v2 :is(.bg-sidebar,[role=navigation],aside) :is([aria-selected=true],[aria-current=true],[data-state=active],[class~="bg-sidebar-muted"],[class~="bg-sidebar-secondary"]) {background-color:var(--agy-ui-selected)!important;background-image:radial-gradient(circle at 92% 22%,#f0c5ff55 0 2px,transparent 3px),repeating-linear-gradient(125deg,transparent 0 18px,#b9a2f519 18px 19px),linear-gradient(110deg,#9e8ce524,#e5b5f415)!important;box-shadow:inset 3px 0 #bda2f2,inset 0 0 0 1px #bda2f238;border-radius:9px;}
 html.agy-dream-active-v2 :is(button,a,[role=tab]):hover:not(:disabled) {outline-color:#b99bea;background-color:var(--agy-ui-hover);}
 html.agy-dream-active-v2 :is([role=tab][aria-selected=true],[role=tab][data-state=active]) {background:var(--agy-ui-selected)!important;box-shadow:inset 0 -2px #b99bea;}
 html.agy-dream-active-v2 :is(button,a,input,textarea,[contenteditable=true]):focus-visible {outline:2px solid #b49aee;outline-offset:2px;}
 html.agy-dream-active-v2 :is([role=menu],[role=dialog],[role=listbox]) {background-color:var(--agy-ui-surface)!important;border-color:#ae8eda38!important;box-shadow:0 8px 28px #15101f38;}
 html.agy-dream-active-v2 [data-agy-dream-reading] {background:transparent!important;border:0;box-shadow:none;}
 html.agy-dream-active-v2 :is([data-agy-dream-reading],[data-agy-dream-card],.md-sticky-message-bleed,.surface-composer,.surface-composer-card,form),
 html.agy-dream-active-v2 :is([data-agy-dream-reading],[data-agy-dream-card],.md-sticky-message-bleed,.surface-composer,.surface-composer-card,form) *:not(.monaco-editor,.monaco-editor *,.cm-editor,.cm-editor *,.xterm,.xterm *,.integrated-terminal,.integrated-terminal *) {background-color:transparent!important;background-image:none!important;backdrop-filter:none!important;}
 html.agy-dream-active-v2 :is([data-agy-dream-reading],.md-sticky-message-bleed)::after,html.agy-dream-active-v2 :is([data-agy-dream-reading],.md-sticky-message-bleed)::before {background:none!important;box-shadow:none!important;}
 html.agy-dream-active-v2 .md-sticky-message-bleed {box-shadow:none!important;}
 html.agy-dream-active-v2 .agy-sheet :has(>.md-sticky-message-bleed){position:relative!important;top:auto!important;}
 html.agy-dream-active-v2 :is([data-agy-dream-reading],.md-sticky-message-bleed) *::after,html.agy-dream-active-v2 :is([data-agy-dream-reading],.md-sticky-message-bleed) *::before{background:none!important;box-shadow:none!important;}
 html.agy-dream-active-v2 [data-agy-dream-welcome] { padding-top:0!important;justify-content:flex-end!important;padding-bottom:28px!important; }
 html.agy-dream-active-v2 .agy-sheet {border-radius:22px;overflow:hidden;box-shadow:inset 0 0 0 1px #c5afe626;}
 html.agy-dream-active-v2 [data-agy-dream-fade] {background:none!important;box-shadow:none!important;}
 html.agy-dream-active-v2 .agy-sheet .surface-composer[class] {border-radius:22px!important;background-color:transparent!important;background-image:var(--agy-ui-glass)!important;backdrop-filter:blur(22px) saturate(125%)!important;box-shadow:inset 0 1px 0 #e3d4ff29,inset 0 0 0 1px #c8afe62e,0 10px 30px #100c1b26;}
 html.agy-dream-active-v2 [data-agy-output-mode="glass"] [data-agy-dream-segment][data-agy-dream-segment] {background-color:transparent!important;background-image:var(--agy-ui-glass)!important;backdrop-filter:blur(18px) saturate(115%)!important;border-radius:14px;box-shadow:inset 0 1px 0 #e3d4ff24,0 4px 16px #100c1b18;padding:12px 16px;}
 html.agy-dream-active-v2 .agy-sheet .surface-composer-card {border-radius:21px!important;}
 html.agy-dream-active-v2 :is([role=dialog],[role=menu],[role=listbox]) {border-radius:16px;}
 `;
 function mark(el,attribute){if(!el.hasAttribute(attribute)){saved.push([el,attribute,null]);el.setAttribute(attribute,"");}}
 const trackedVars=new WeakMap();
 function variable(el,key,value){
  let keys=trackedVars.get(el);
  if(!keys){keys=new Set();trackedVars.set(el,keys);}
  if(!keys.has(key)){keys.add(key);saved.push([el,"style:"+key,el.style.getPropertyValue(key),el.style.getPropertyPriority(key)]);}
  el.style.setProperty(key,value);
 }
 function restore([el,attr,value,priority]){if(attr.startsWith("style:")){const k=attr.slice(6);trackedVars.get(el)?.delete(k);value?el.style.setProperty(k,value,priority):el.style.removeProperty(k);}else value===null?el.removeAttribute(attr):el.setAttribute(attr,value);}
 mark(root,"data-agy-output-mode");mark(root,"data-agy-dream-root");mark(root,"data-agy-dream-clear");
 const scrimLayer=document.createElement("div");scrimLayer.style.cssText="position:absolute;inset:0;pointer-events:none;border-radius:inherit;z-index:2";layer.append(scrimLayer);
 const nativeBackgrounds=new WeakMap();
 const isOpaqueColor=c=>c&&c!=="transparent"&&c!=="rgba(0, 0, 0, 0)";
 const rgbSum=c=>{const m=String(c||"").match(/[\d.]+/g);return m&&m.length>=3?Number(m[0])+Number(m[1])+Number(m[2]):null;};
 function surfaceBackground(el){
  for(let node=el;node;node=node.parentElement){const bg=nativeBackgrounds.get(node)||(!node.hasAttribute("data-agy-dream-clear")?getComputedStyle(node).backgroundColor:"");if(isOpaqueColor(bg))return bg;}
  return "#fff";
 }
 function detectDark(){
  const hints=[document.documentElement.className,document.body.className,document.documentElement.getAttribute("data-theme")||"",document.documentElement.getAttribute("data-color-scheme")||"",document.body.getAttribute("data-theme")||""].join(" ").toLowerCase();
  if(/\b(vscode-light|light)\b/.test(hints)&&!/\bdark\b/.test(hints))return false;
  if(/\b(vscode-dark|dark)\b/.test(hints))return true;
  const hostVar=getComputedStyle(document.documentElement).getPropertyValue("--vscode-editor-background").trim();
  if(hostVar){const s=rgbSum(hostVar);if(s!==null)return s<360;if(/^#[0-9a-f]{6}/i.test(hostVar)){const n=parseInt(hostVar.slice(1,7),16);return ((n>>16)&255)+((n>>8)&255)+(n&255)<360;}}
  for(const node of [document.body,root,document.documentElement,...document.querySelectorAll(".monaco-workbench,.agy-sheet,aside,nav,main")]){
   const bg=nativeBackgrounds.get(node)||(!node.hasAttribute("data-agy-dream-clear")?getComputedStyle(node).backgroundColor:"");
   if(isOpaqueColor(bg)){const sum=rgbSum(bg);if(sum!==null)return sum<360;}
  }
  const fg=rgbSum(getComputedStyle(root).color)||rgbSum(getComputedStyle(document.body).color);
  if(fg!==null&&fg>380)return true;
  if(fg!==null&&fg<180&&document.body.className)return false;
  try{if(typeof matchMedia==="function")return matchMedia("(prefers-color-scheme: dark)").matches;}catch{}
  return true;
 }
 let dark=detectDark();
 const fallback=surfaceBackground(root);
 function syncToneVariables(){
  variable(document.body,"--agy-ui-surface",dark?"#211e2d":"#f3edfc");
  variable(document.body,"--agy-ui-selected",dark?"#443754":"#e5d8f6");
  variable(document.body,"--agy-ui-reading",dark?"#211e2df5":"#fffafff5");
  variable(document.body,"--agy-ui-hover",dark?"#a58ade1c":"#b494e526");
  variable(document.body,"--agy-ui-glass",dark?"linear-gradient(165deg,#4b3e546e,#17121f99)":"linear-gradient(165deg,#fffaff99,#ddd0ed66)");
  for(const [name,value] of Object.entries(dark?{"--background":"#1c1926","--card":"#262132","--popover":"#2b2537","--muted":"#30283e","--secondary":"#342b43","--sidebar":"#211e2d","--sidebar-muted":"#443754","--border":"#ac8ddd32","--ring":"#baa0ef"}:{"--background":"#faf7ff","--card":"#fffaff","--popover":"#fffaff","--muted":"#eee4f7","--secondary":"#eadff6","--sidebar":"#f3edfc","--sidebar-muted":"#e5d8f6","--border":"#a98bd63b","--ring":"#9d7bd1"}))variable(root,name,value);
  variable(document.body,"--agy-dream-base-bg",dark?"#211e2d":"#f3edfc");
 }
 syncToneVariables();
 let active=true,timer,settleTimer,observer,resize,geometryTarget=null;
 function geometry(){
  const pane=[...document.querySelectorAll(".agy-sheet")].sort((a,b)=>b.getBoundingClientRect().width*b.getBoundingClientRect().height-a.getBoundingClientRect().width*a.getBoundingClientRect().height)[0];
  const welcome=pane&&[...pane.querySelectorAll("div")].find(e=>e.classList.contains("pt-[30vh]"));
  if(welcome)mark(welcome,"data-agy-dream-welcome");
  const region=pane||root,work=region.getBoundingClientRect(),r=config.sidebarTransparent?root.getBoundingClientRect():work;
 Object.assign(layer.style,{inset:"auto",left:r.left+"px",top:r.top+"px",width:r.width+"px",height:r.height+"px",borderRadius:pane&&!config.sidebarTransparent?"22px":"0"});
  if(resize&&geometryTarget!==region){if(geometryTarget&&geometryTarget!==root)resize.unobserve(geometryTarget);resize.observe(region);geometryTarget=region;}
  const image=media.html&&!media.ready&&media.poster?.naturalWidth?media.poster:media.element,sourceWidth=image.naturalWidth||image.videoWidth||r.width,sourceHeight=image.naturalHeight||image.videoHeight||r.height;
  const inset=config.edgeInset||0,width=Math.max(1,r.width-2*inset),height=Math.max(1,r.height-2*inset);
  const factor=(config.fit==="contain"?Math.min(width/sourceWidth,height/sourceHeight):Math.max(width/sourceWidth,height/sourceHeight))*(config.zoom??1);
  layer.style.backgroundSize="100% 100%,"+Math.round(sourceWidth*factor)+"px "+Math.round(sourceHeight*factor)+"px";
  layer.style.backgroundPosition="center,"+(config.positionX??50)+"% "+(config.positionY??50)+"%";
  if(media.video){
   const w=sourceWidth*factor,h=sourceHeight*factor;
   Object.assign(media.element.style,{position:"absolute",width:w+"px",height:h+"px",left:(r.width-w)*(config.positionX??50)/100+"px",top:(r.height-h)*(config.positionY??50)/100+"px",opacity:"1"});
  }
  return{region,scope:pane||root,width:work.width,height:work.height};
 }
 function markReading(scope){
  const stickerImg='img:is([alt^="agy-meme · "],[src*="/agy-meme/assets/sticker/" i],[src*="/agy-meme-data/images/" i],[src*="/plugin_data/agy-meme/images/" i])';
  for(const article of scope.querySelectorAll(".scroll-mt-4,[role=article],article,.prose,.markdown-body,[data-message-author-role],[data-testid*=message]")){const plate=article.closest(".scroll-mt-4,[data-message-author-role]")||article;mark(plate,"data-agy-dream-reading");seen.add(plate);for(const segment of article.querySelectorAll("p,h1,h2,h3,h4,h5,h6,ul,ol,blockquote,table,[class~='group/media']")){if(!segment.parentElement.closest("p,h1,h2,h3,h4,h5,h6,ul,ol,blockquote,table,pre,.monaco-editor,.cm-editor,.xterm,form,[class~='group/media']")){mark(segment,"data-agy-dream-segment");const text=(segment.innerText??segment.textContent??"").trim();if(!text&&segment.querySelector(stickerImg)&&!segment.querySelector("a,code,pre,blockquote,ul,ol,table"))mark(segment,"data-agy-dream-sticker-only");}}}
 }
 function scan(){
  if(!active)return;
  // Release removed page nodes; restore them first so reattachment can be themed again.
  for(let i=saved.length-1;i>=0;i--)if(!saved[i][0].isConnected){restore(saved[i]);seen.delete(saved[i][0]);saved.splice(i,1);}
  const area=geometry();
  const fades=[];
  for(const fade of area.scope.querySelectorAll(".absolute.bottom-0.pointer-events-none")){
   const rect=fade.getBoundingClientRect();
   if(rect.height<=80&&rect.width>area.width*.3&&getComputedStyle(fade).backgroundImage.includes("linear-gradient"))fades.push(fade);
  }
  const clears=[],cards=[],protects=[],chromes=[];
  for(let parent=area.scope;parent&&root.contains(parent);parent=parent.parentElement){if(!nativeBackgrounds.has(parent)&&!parent.hasAttribute("data-agy-dream-clear")){const bg=getComputedStyle(parent).backgroundColor;if(isOpaqueColor(bg))nativeBackgrounds.set(parent,bg);}clears.push(parent);if(parent===root)break;}
  markReading(area.scope);
  for(const composer of area.scope.querySelectorAll(".surface-composer,form")){
   let plate=composer,parent=composer.parentElement;
   while(parent&&parent!==root){
    const r=parent.getBoundingClientRect();
    if(r.width>area.width*.8||r.height>area.height*.3)break;
    if(r.width>0&&r.height>0)plate=parent;
    parent=parent.parentElement;
   }
   if(!seen.has(plate)){cards.push(plate);seen.add(plate);}
  }
  for(const el of root.querySelectorAll("div,main,section,aside,nav,header,form,textarea,pre,code,[contenteditable=true],[role=dialog],[role=menu],[role=listbox]")){
   if(!area.scope.contains(el))continue;
   if(seen.has(el)||el===layer||el===style||el.closest("#agy-dream-wallpaper-v2"))continue;
   const rect=el.getBoundingClientRect();if(rect.width<1||rect.height<1)continue;
   const css=getComputedStyle(el),bg=css.backgroundColor;
   if(isOpaqueColor(bg)&&!el.hasAttribute("data-agy-dream-clear"))nativeBackgrounds.set(el,bg);
   if(el.matches(protect)){
    protects.push([el,surfaceBackground(el)]);seen.add(el);continue;
   }
   if(el.closest(protect))continue;
   if(bg!=="rgba(0, 0, 0, 0)"&&bg!=="transparent"&&(el.matches("aside,nav,header,[role=navigation]")||(rect.width<innerWidth*.35&&rect.height>innerHeight*.55)||(rect.top<90&&rect.width>innerWidth*.65&&rect.height<110))){
    chromes.push(el);seen.add(el);continue;
   }
   if(el.matches(".surface-composer,.surface-composer-card,form")){
    cards.push(el);seen.add(el);continue;
   }
   if(el.matches("div,main,section")&&rect.width>innerWidth*.42&&rect.height>innerHeight*.36){
    clears.push(el);seen.add(el);
   }
  }
  const nextDark=detectDark();
  if(nextDark!==dark){
   dark=nextDark;syncToneVariables();
   for(const el of root.querySelectorAll("[data-agy-dream-chrome]"))variable(el,"--agy-dream-chrome-bg",dark?"rgba(25,20,38,.76)":"rgba(249,244,255,.80)");
   for(const el of root.querySelectorAll("[data-agy-dream-card]"))variable(el,"--agy-dream-card-bg",dark?"rgba(31,29,43,.95)":"rgba(255,255,255,.94)");
   const extra=document.getElementById("agy-dream-options-v2");if(extra)extra.textContent=appearance();
   layer.style.backgroundColor=config.fit==="adaptive"?(dark?"#242033":"#ede4f7"):"transparent";
  }
  for(const fade of fades)mark(fade,"data-agy-dream-fade");
  for(const el of clears)mark(el,"data-agy-dream-clear");
  for(const [el,bg] of protects){mark(el,"data-agy-dream-protect");variable(el,"--agy-dream-old-bg",bg);}
  for(const el of chromes){mark(el,"data-agy-dream-chrome");variable(el,"--agy-dream-chrome-bg",dark?"rgba(25,20,38,.76)":"rgba(249,244,255,.80)");}
  for(const el of cards){mark(el,"data-agy-dream-card");variable(el,"--agy-dream-card-bg",dark?"rgba(31,29,43,.95)":"rgba(255,255,255,.94)");}
 }
 function schedule(){clearTimeout(timer);timer=setTimeout(()=>{if(!active)return;markReading(root.querySelector(".agy-sheet")||root);scan();},90);}
 function clearPoster(){
  if(!active||!media.html)return;
  layer.style.backgroundImage="none";
 }
 function onFrameMessage(event){
  if(active&&media.html&&event.source===media.element.contentWindow&&event.data?.type==="star-wallpaper-ready"){
   media.ready=true;clearPoster();
  }
 }
 addEventListener("message",onFrameMessage);
 function paint(){
  root.setAttribute("data-agy-output-mode",config.outputMode||"transparent");
  layer.style.filter=config.wallpaperBlur?"blur("+config.wallpaperBlur+"px)":"";
  style.style.setProperty("--agy-dream-card-alpha",(config.cardOpacity??60)/100);
  layer.dataset.media=media.html?"html":media.video?"video":"image";
  for(const [key,value] of Object.entries({"--agy-dream-blur":(config.glassBlur??18)+"px","--agy-dream-alpha":(config.cardOpacity??60)/100,"--agy-dream-sidebar":config.sidebarTransparent?"0":(config.sidebarOpacity??76)/100})){
   layer.style.setProperty(key,value);
  }
  const extra=document.getElementById("agy-dream-options-v2");
  if(extra)extra.textContent=appearance();
  if(media.video){
   if(!media.element.isConnected)layer.prepend(media.element);
   syncPlayback();
  }
  if(media.html){
   if(!media.element.isConnected){
    media.element.addEventListener("load",()=>{syncPlayback();clearTimeout(settleTimer);settleTimer=setTimeout(()=>{if(active&&media.html&&!media.ready){media.ready=true;clearPoster();}},900);},{once:true});
    media.poster.addEventListener("load",()=>{if(active&&media.html&&!media.ready)geometry();},{once:true});
    layer.prepend(media.element);
   }
   media.element.style.opacity="1";
  }
  const useOverlay=Boolean(media.html||media.video);
  scrimLayer.style.background=useOverlay&&config.scrim?"rgba(20,15,35,"+config.scrim+")":"transparent";
  const imgSrc=config.imageUrl||config.image||(media.html&&!media.ready?media.posterSrc:null);
  layer.style.opacity=String(config.opacity??.55);layer.style.backgroundImage=useOverlay?(imgSrc?'url("'+imgSrc+'")':'none'):'linear-gradient(rgba(20,15,35,'+config.scrim+'),rgba(20,15,35,'+config.scrim+'))'+(imgSrc?',url("'+imgSrc+'")':'');layer.style.backgroundSize=useOverlay?(config.fit==="adaptive"?"cover":config.fit):(config.fit==="adaptive"?"100% 100%,cover":"100% 100%,"+config.fit);layer.style.backgroundPosition=useOverlay?((config.positionX??50)+"% "+(config.positionY??50)+"%"):("center,"+(config.positionX??50)+"% "+(config.positionY??50)+"%");layer.style.backgroundColor=config.fit==="adaptive"?(dark?"#242033":"#ede4f7"):"transparent";scan();}
 function appearance(){
  const tint=dark?"31 25 49":"247 241 255";
  const alpha=(config.cardOpacity??60)/100;
  const glassBgAlpha=alpha<=0?0:+(Math.max(.025,alpha*.52)).toFixed(3);
  const borderAlpha=(dark?Math.max(.08,alpha*.24):Math.max(.22,alpha*.42)).toFixed(3);
  const sheen=dark?"linear-gradient(165deg,rgb(255 255 255 / "+(alpha*.08).toFixed(3)+"),transparent 55%)":"linear-gradient(165deg,rgb(255 255 255 / "+Math.min(.42,alpha*.35).toFixed(3)+"),transparent 55%)";
  const blur=(config.glassBlur??18);
  const map={
   transparent:"background:transparent!important;backdrop-filter:none!important;box-shadow:none!important;",
   "dark-tint":"background:rgb("+tint+" / "+alpha+")!important;backdrop-filter:none!important;",
   glass:"background-color:rgb("+tint+" / "+glassBgAlpha+")!important;background-image:"+sheen+"!important;backdrop-filter:blur("+blur+"px) saturate(116%)!important;-webkit-backdrop-filter:blur("+blur+"px) saturate(116%)!important;border:1px solid rgb(255 255 255 / "+borderAlpha+")!important;box-shadow:inset 0 1px 0 #ffffff14,0 3px 12px #100d2019!important;",
   liquid:"background:linear-gradient(150deg,#d7b8fb54,transparent),rgb("+tint+" / "+alpha+")!important;backdrop-filter:blur("+blur+"px) saturate(140%)!important;box-shadow:inset 0 1px 1px #efe1ff99,0 5px 16px #46336d33!important;"
  };
  const scope="html.agy-dream-active-v2";
  return scope+" :is(.bg-sidebar,aside,[role=navigation],[data-agy-dream-chrome]){background-color:"+(config.sidebarTransparent?"transparent":"rgb("+tint+" / "+(config.sidebarOpacity??76)/100+")")+"!important;"+(config.sidebarTransparent?"background-image:none!important;backdrop-filter:none!important;":"")+"}"+
   scope+" [data-agy-dream-segment][data-agy-dream-segment][data-agy-dream-segment]{"+(map[config.outputMode]||map.transparent)+(config.outputMode!=="transparent"?"border-radius:14px;padding:12px 16px;":"")+"}"+
   (config.outputMode!=="transparent"?scope+" :is(ul,ol)[data-agy-dream-segment][data-agy-dream-segment][data-agy-dream-segment]{padding-inline-start:34px!important;}":"")+
   (config.composerStyle==="glass"
     ?scope+" body .agy-sheet :is([data-agy-dream-card],.surface-composer-card):not(.surface-composer){background:transparent!important;backdrop-filter:none!important;border-color:transparent!important;box-shadow:none!important;}"+
      scope+" body .agy-sheet .surface-composer.surface-composer,"+scope+" body form[data-agy-dream-card]:not(:has(.surface-composer,.surface-composer-card)):not(.surface-composer *){"+map.glass+"}"
     :scope+" :is(.agy-sheet .surface-composer[class],[data-agy-dream-card][data-agy-dream-card]){"+(map[config.composerStyle]||map.glass)+"}");
 }
 async function update(next){
  if(next.mediaKey!==config.mediaKey){
   const replacement=await prepare(next);
   if(!active){if(replacement.revokeUrl)URL.revokeObjectURL(replacement.revokeUrl);return;}
   releaseMedia();media=replacement;
  }
  config={...next,image:next.image===undefined&&next.mediaKey===config.mediaKey?config.image:next.image,imageUrl:next.imageUrl===undefined&&next.mediaKey===config.mediaKey?config.imageUrl:next.imageUrl};paint();
 }
 function syncPlayback(){
  if(media.html){
   media.element.contentWindow?.postMessage({type:"star-wallpaper-visible",visible:!document.hidden},"*");
   return;
  }
  if(!media.video)return;
  if(document.hidden||matchMedia("(prefers-reduced-motion: reduce)").matches)media.element.pause();
  else if(media.element.paused)media.element.play().catch(()=>{});
 }
 document.addEventListener("visibilitychange",syncPlayback);
 let lastPointer=-Infinity;
 function relayPointer(event){
  if(!media.html)return;
  const now=performance.now();
  if(now-lastPointer<32)return;
  lastPointer=now;
  const rect=layer.getBoundingClientRect();
  media.element.contentWindow?.postMessage({type:"star-wallpaper-move",x:event.clientX-rect.left,y:event.clientY-rect.top},"*");
 }
 document.addEventListener("mousemove",relayPointer,{passive:true});
 function releaseMedia(){clearTimeout(settleTimer);settleTimer=0;if(media.html)media.element.remove();if(media.video){media.element.pause();media.element.removeAttribute("src");media.element.load();media.element.remove();if(media.revokeUrl)URL.revokeObjectURL(media.revokeUrl);}}
 function destroy(){
  active=false;clearTimeout(timer);clearTimeout(settleTimer);observer?.disconnect();resize?.disconnect();removeEventListener("message",onFrameMessage);document.removeEventListener("visibilitychange",syncPlayback);document.removeEventListener("mousemove",relayPointer);releaseMedia();layer.remove();style.remove();options.remove();document.documentElement.classList.remove("agy-dream-active-v2");
  for(const entry of saved.reverse())restore(entry);
  saved.length=0;
  delete window[key];return{removed:true};
 }
 const options=document.createElement("style");options.id="agy-dream-options-v2";
 document.head.append(style,options);document.body.prepend(layer);document.documentElement.classList.add("agy-dream-active-v2");
 paint();observer=new MutationObserver(()=>{if(!active)return;schedule();});observer.observe(root,{childList:true,subtree:true});resize=new ResizeObserver(schedule);resize.observe(root);
 const status=()=>({mediaKey:config.mediaKey,applied:active&&root.isConnected&&layer.isConnected&&style.isConnected,protected:root.querySelectorAll("[data-agy-dream-protect]").length,surfaces:root.querySelectorAll("[data-agy-dream-clear]").length,trackedChanges:saved.length,pane:!!document.querySelector(".agy-sheet"),build:(String(navigator.userAgent||"").match(/Antigravity\/[\d.]+/)||[null])[0]});
 window[key]={update,destroy,status,owner:config.owner,setOpacity(value){layer.style.transition="none";layer.style.opacity=String(value);}};return status();
}
module.exports={installTheme};

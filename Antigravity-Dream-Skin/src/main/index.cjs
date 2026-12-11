const{app,BrowserWindow,ipcMain,dialog}=require("electron"),path=require("node:path"),os=require("node:os");
const{DreamSkinSettings,DEFAULT_SETTINGS}=require("../domain/settings.cjs"),{DreamSkinThemeLoader}=require("../domain/theme-loader.cjs"),{HostController}=require("../domain/host-controller.cjs"),{HostGuard}=require("../../../shared/host-guard.cjs");
const {WallpaperLibrary,builtin}=require("../domain/wallpaper-library.cjs");
const {createFileActions}=require("./file-preview.cjs");
const {pathToFileURL}=require("node:url");
const {execFile}=require("node:child_process"),{promisify}=require("node:util");
const run=promisify(execFile),root=path.resolve(__dirname,"../../..");
const localIntegration=path.join(root,"tools/local-integration");
function initializeDreamSkin({panel,assistantStickers,dataDir=path.join(os.homedir(),".antigravity-dream-skin"),args=process.argv}={}){
 let win,quitting=false,fileActions;
 const previewWindows=new WeakSet();
 const windowForSkin=()=>panel?panel():win;
 function watchPreviewWindow(window){
  if(previewWindows.has(window))return;
  previewWindows.add(window);
  const report=visible=>{
   if(!window.isDestroyed())window.webContents.send("dream:preview-visible",visible);
  };
  for(const event of ["hide","minimize"])window.on(event,()=>report(false));
  for(const event of ["show","restore"])window.on(event,()=>report(true));
 }
 function sendState(){
  const window=windowForSkin();
  if(window&&!window.isDestroyed())window.webContents.send("dream:state",snapshot());
 }
 const settings=new DreamSkinSettings(path.join(dataDir,"settings.json")),loader=new DreamSkinThemeLoader();
 const library=new WallpaperLibrary(dataDir,loader);
 const presets=["fit","scrim","opacity","positionX","positionY","zoom","edgeInset","wallpaperBlur","glassBlur","cardOpacity","sidebarOpacity","sidebarTransparent","outputMode","composerStyle"];
 function select(id){
  if(!library.items(settings.getAll()).some(item=>item.id===id))throw Error("找不到此壁纸");
  if(id===settings.get("wallpaperId"))return;
  settings.update({wallpaperId:id});
 }
 async function launch(restart=false){
  if(process.platform==="darwin"){
   if(restart)throw Error("先保存工作并退出 Antigravity，再点击联动启动。");
   await run("/usr/bin/open",["-a","Antigravity","--args","--remote-debugging-address=127.0.0.1","--remote-debugging-port=0"]);
   return;
  }
  const launcher=path.join(localIntegration,"AntigravitySuite.exe");
  if(restart){
   const {probeHosts,relaunchHost}=require("../../../shared/host-guard.cjs");
   const hosts=await probeHosts();
   const host=Array.isArray(hosts)?hosts[0]:hosts?.hosts?.[0];
   if(host?.exe){const result=await relaunchHost({hostExe:host.exe,pids:hosts.filter(item=>item.exe===host.exe).map(item=>item.pid)});if(!result.started)throw Error("宿主未重启，请关闭阻止退出的窗口后重试");return;}
  }
  const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
  await run(launcher,{env,windowsHide:true});
 }
 if(args.includes("--enable"))settings.update({enabled:true});
 if(args.includes("--disable"))settings.update({enabled:false});
 // Host updates can reset the launch entry and drop the debug connection; keep it repaired.
 const hostGuard=new HostGuard({onEvent:()=>{try{controller.tick();}catch{}}});
 const controller=new HostController(loader,sendState,{assistantStickers,fileAction:input=>{
  if(!quitting){fileActions??=createFileActions();return fileActions.handle(input);}
 },hint:()=>process.platform==="darwin"?"请退出 Antigravity 后，从这里点击联动启动":hostGuard.hint,resolveMedia:async state=>{
  if(state.wallpaperId==="we:auto")await library.refresh({force:false,needWorkshop:false,needRunning:state.weOnlyWhenRunning===true});
  else if(state.wallpaperId.startsWith("we:")&&!library.weFolder(state.wallpaperId))await library.refresh({force:false,needWorkshop:false,needRunning:false});
  if(state.wallpaperId.startsWith("we:"))await library.prepare(state);
  const media=library.resolve(state);
  if(!media)throw Error("壁纸资源不可用");
  return media;
 }});
 const snapshot=()=>{
  const state=settings.getAll(),media=library.resolve(state);
  let wallpaperError=null;
  if(!media){try{loader.verifyIntegrity();}catch(error){wallpaperError=error.message;}}
  const toUrl=file=>file?pathToFileURL(file).href:null;
  return{settings:state,defaults:DEFAULT_SETTINGS,status:controller.status,wallpaper:media?.label,wallpaperError,items:library.items(state),we:{installed:!!library.active.installDir,running:library.running,active:library.active.title},preview:media?{src:toUrl(media.kind==="image"?media.file:media.poster),video:media.kind==="video"?toUrl(media.file):null,html:media.kind==="html"?toUrl(media.file):null,id:media.id}:null};
 };
 function show(){
  if(win&&!win.isDestroyed()){win.show();win.focus();return;}
  win=new BrowserWindow({width:1080,height:870,minWidth:820,minHeight:650,autoHideMenuBar:true,title:"Gemini · Dream Skin",backgroundColor:"#f6f3fb",webPreferences:{preload:path.join(__dirname,"preload.cjs"),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  win.loadFile(path.join(__dirname,"../renderer/index.html"));win.webContents.setWindowOpenHandler(()=>({action:"deny"}));
  win.webContents.on("will-navigate",e=>e.preventDefault());
  win.on("closed",()=>{win=null;app.quit();});
 }
 const trusted=e=>{const window=windowForSkin();return window&&!window.isDestroyed()&&e.sender===window.webContents;};
 ipcMain.handle("dream:get",e=>{
  if(!trusted(e))return null;
  const window=windowForSkin();
  watchPreviewWindow(window);
  if(!library.workshopCheckedAt)void library.refresh(false).then(sendState);
  return {...snapshot(),previewWindowVisible:window.isVisible()&&!window.isMinimized()};
 });
 ipcMain.handle("dream:save",async(e,partial)=>{if(!trusted(e))return null;const allowed=Object.fromEntries(Object.entries(partial||{}).filter(([k])=>["enabled","fallbackWall","weOnlyWhenRunning","wallpaperId","favorites","wallPresets",...presets].includes(k)));settings.update(allowed);await controller.update(settings.getAll());return snapshot();});
 ipcMain.on("dream:opacity",(event,value)=>{
  if(trusted(event)&&typeof value==="number"&&Number.isFinite(value))controller.previewOpacity(Math.max(0,Math.min(100,value)));
 });
 ipcMain.handle("dream:refresh",async e=>{if(!trusted(e))return null;await library.refresh(true);await controller.tick();return snapshot();});
 ipcMain.handle("dream:wall",async(e,action,value)=>{
  if(!trusted(e))return null;
  let message="";
  try{
   if(action==="select"){
    select(value);
    void controller.update(settings.getAll());
    if(value==="we:auto"&&settings.get("weOnlyWhenRunning")&&!library.running)message="Wallpaper Engine 未运行。关闭「仅运行时联动」即可读取上次选择的壁纸。";
    return {...snapshot(),message:message||"已选择壁纸"};
   }
   else if(action==="next"){
    const items=library.localItems(),index=items.findIndex(item=>item.id===settings.get("wallpaperId"));
    if(items.length)select(items[(index+1)%items.length].id);
   }else if(action==="favorite"){
    const id=settings.get("wallpaperId"),favorites=new Set(settings.get("favorites"));
    if(favorites.has(id))favorites.delete(id);else favorites.add(id);
    settings.update({favorites:[...favorites]});
   }else if(action==="import"){
    const selected=await dialog.showOpenDialog(windowForSkin(),{properties:["openFile"],filters:[{name:"壁纸素材",extensions:["png","jpg","jpeg","webp","gif","mp4","webm"]}]});
    if(!selected.canceled)select(library.import(selected.filePaths[0]));
   }else if(action==="remove"){
    const id=settings.get("wallpaperId");
    if(id.startsWith("local:")){
     const answer=await dialog.showMessageBox(windowForSkin(),{type:"question",message:"删除当前导入的壁纸？",buttons:["取消","删除"],defaultId:0,cancelId:0});
     if(answer.response===1&&library.remove(id)){
      const wallPresets={...settings.get("wallPresets")};
      delete wallPresets[id];
      settings.update({wallpaperId:builtin,wallPresets,favorites:settings.get("favorites").filter(key=>key!==id),fallbackWall:settings.get("fallbackWall")===id?builtin:settings.get("fallbackWall")});
     }
    }
   }else if(action==="desktop"){await library.desktop(settings.getAll());message="已设置 Windows 桌面壁纸";}
   else if(action==="host"){await launch();message="已请求联动启动";}
   else if(action==="restart"){await launch(true);message="已请求重启宿主";}
   else if(action==="shortcuts"||action==="restore-shortcuts"){
    const file=path.join(root,"tools","install-taskbar-patch.ps1");
    await run("powershell.exe",["-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-File",file,...(action==="restore-shortcuts"?["-Restore"]:[])],{windowsHide:true,timeout:15000});
    message=action==="shortcuts"?"联动快捷方式已配置":"已恢复原快捷方式";
   }else if(action==="host-select"){
    const selected=await dialog.showOpenDialog(windowForSkin(),{properties:["openFile"],filters:[{name:"Antigravity",extensions:["exe"]}]});
    if(!selected.canceled){
     if(path.basename(selected.filePaths[0]).toLowerCase()!=="antigravity.exe")throw Error("请选择 Antigravity.exe");
     require("node:fs").writeFileSync(path.join(localIntegration,"host-path.txt"),selected.filePaths[0],"utf8");
     message="已保存宿主路径";
    }
   }
   await controller.update(settings.getAll());
  }catch(error){message=error.message;}
  return{...snapshot(),message};
 });
 ipcMain.on("dream:quit",e=>{if(trusted(e))app.quit();});
 if(!panel)app.on("second-instance",(_event,args)=>{if(args.includes("--quit")){app.quit();return;}if(args.includes("--enable")||args.includes("--disable")){settings.update({enabled:args.includes("--enable")});void controller.update(settings.getAll());}else{void controller.wake();}if(!args.includes("--background"))show();});
 app.whenReady().then(()=>{
  if(!panel&&!args.includes("--background"))show();
  controller.start(settings.getAll());
  if(!panel&&process.platform==="win32")hostGuard.start();
  if(!panel&&!args.includes("--background"))void library.refresh(true).then(sendState);
  else{const t=setTimeout(()=>void library.refresh(true).then(sendState),2500);t.unref?.();}
 });
 app.on("before-quit",e=>{if(quitting)return;e.preventDefault();quitting=true;fileActions?.close();hostGuard.stop();controller.stop().finally(()=>app.quit());});
 return {refresh:()=>controller.tick(),wake:()=>controller.wake(),setEnabled:async enabled=>{settings.update({enabled});await controller.update(settings.getAll());}};
}
module.exports={initializeDreamSkin};
const entry=process.argv.slice(1).find(arg=>arg&&!arg.startsWith("-"));
if(require.main===module||(entry&&path.resolve(entry).toLowerCase()===__filename.toLowerCase())){
 const dataDir=process.argv.find(a=>a.startsWith("--data-dir="))?.slice(11)||path.join(os.homedir(),".antigravity-dream-skin");
 app.setPath("userData",path.join(dataDir,"runtime"));app.setName("Gemini · Dream Skin");
 if(!app.requestSingleInstanceLock()||process.argv.includes("--quit"))app.quit();
 else initializeDreamSkin({dataDir});
}

const {app,desktopCapturer,BrowserWindow,screen,Tray,Menu,ipcMain,nativeImage,globalShortcut,shell,powerMonitor,dialog,net}=require("electron");
const path=require("node:path"),os=require("node:os");
const {SettingsManager}=require("../domain/settings.cjs"),{UsageLedger}=require("../domain/ledger.cjs"),{WidgetStateMachine}=require("../domain/state-machine.cjs"),{TranscriptAdapter}=require("../adapters/transcript-adapter.cjs"),{AudioManager}=require("../domain/audio-manager.cjs");
const {HostQuotaAdapter}=require("../adapters/host-quota.cjs");
const {ForegroundMonitor,hostPlacement,characterPlacement,snapToEdges,widgetWidth,widgetHeight,captureDesktopAnchor,desktopPlacement}=require("../domain/host-visibility.cjs");
const {isPointInteractive,isPointNearBounds}=require("../domain/hit-regions.cjs");
const {discover,Cdp}=require("../../../shared/host.cjs");
const {HostGuard}=require("../../../shared/host-guard.cjs");
const {askAntigravity,locateCli,purgeScreenCaptures,isScreenSession}=require("../domain/screen-model.cjs");
const {ScreenChat}=require("../domain/screen-chat.cjs");
const {checkRelease,downloadUpdate}=require("../domain/github-release.cjs");
const version=require("../../../package.json").version;
const dataDir=process.argv.find(a=>a.startsWith("--data-dir="))?.slice(11)||path.join(os.homedir(),".antigravity-cat-widget");
app.setPath("userData",path.join(dataDir,"runtime"));app.setName("喵言喵语桌宠");
// Transparent Chromium surfaces can stop presenting after GPU/desktop transitions.
app.disableHardwareAcceleration();
if(!app.requestSingleInstanceLock())app.quit();
else if(process.argv.includes("--quit"))app.quit();
else{
 let update=null,updateTimer,releaseCheck,manualReleaseCheck=false,manualUpdatePrompt=0;
 let desktopTopmostWorker,desktopTopmostWindow;
 const mousePassthrough=new WeakMap();
 function setWidgetPassthrough(window,ignored,force=false){
  if(!window||window.isDestroyed())return;
  if(!force&&mousePassthrough.get(window)===ignored)return;
  window.setIgnoreMouseEvents(ignored,{forward:true});
  mousePassthrough.set(window,ignored);
 }
 function syncDesktopTopmost(){
  const wanted=!quitting&&process.platform==="win32"&&!settings.get("hostWindowOnly")&&settings.get("alwaysOnTop")&&win&&!win.isDestroyed();
  if(desktopTopmostWorker&&(!wanted||desktopTopmostWindow!==win)){
   desktopTopmostWorker.kill();
   desktopTopmostWorker=null;
   desktopTopmostWindow=null;
  }
  if(!wanted||desktopTopmostWorker)return;
  const handle=win.getNativeWindowHandle().readBigUInt64LE().toString();
  const child=require("node:child_process").spawn(path.join(__dirname,"../native/ForegroundHost.exe"),[String(process.pid),handle,"--desktop-topmost"],{windowsHide:true,stdio:["pipe","ignore","ignore"]});
  desktopTopmostWorker=child;
  desktopTopmostWindow=win;
  const ended=()=>{if(desktopTopmostWorker===child){desktopTopmostWorker=null;desktopTopmostWindow=null;}};
  child.once("error",ended);child.once("exit",ended);
 }
 let quitting=false,recoveryTimer,visualTimer,visualChecking=false,blankFrames=0,visualCheckInterval=15000,lastVisualCheck=0,uptimeCheckTimer,hostGuard;
 const recoveryLog=reason=>{try{require("node:fs").appendFileSync(path.join(dataDir,"recovery.log"),new Date().toISOString()+" "+reason+"\n");}catch{}};
 let panelTab,hostHideTimer,screenshotCleanupTimer,memoryCleanupTimer,lastAutoQuotaPopupAt=-Infinity,pendingQuotaPopup=null;
 let win,tray,panel,drag=null,hitRegions=null,cursorWasInside=false,hitPollTimer=null,source={online:false,source:"正在读取本机日志",files:0},saveTimer,displayScale=null,hostArea=null,hostLayout=null,dragTimer=null,facing="right",dockSide="",cornerDock="",artShift=0,hostWasOnline=false,offlineTimer;
 const {initializeDreamSkin}=require("../../../Antigravity-Dream-Skin/src/main/index.cjs");
 const dream=initializeDreamSkin({panel:()=>panelTab==="skin"?panel:null,assistantStickers:()=>settings.get("assistantStickers"),dataDir:process.argv.some(arg=>arg.startsWith("--data-dir="))?path.join(dataDir,"skin"):undefined});
 const foreground=new ForegroundMonitor(),quotaAdapter=new HostQuotaAdapter({persistent:true});
 const dialogue=require("../../assets/dialogue/zh-CN.json");
 const running=new Set();
 const settings=new SettingsManager(path.join(dataDir,"settings.json")),ledger=new UsageLedger({storagePath:path.join(dataDir,"usage-v2.json"),deferLoad:true}),sm=new WidgetStateMachine("offline"),adapter=new TranscriptAdapter(),audio=new AudioManager();
 let screenConnection="",screenTesting=false;
 const startedAt=Date.now();
 let consecutiveErrors=0,lastStepEvent=null,lastStepAt=0;
 const screenChat=new ScreenChat({
  dataDir:path.join(dataDir,"screen-dialogue"),
  isAvailable:()=>!!win?.isVisible()&&!win.isMinimized(),
  onUpdate:()=>publish(),
  quota:()=>[quotaAdapter.snapshot.fiveHour,quotaAdapter.snapshot.weekly],
  getContext:()=>{
   const now=new Date(),hour=now.getHours();
   const period=hour<5?"深夜":hour<9?"清晨":hour<12?"上午":hour<14?"中午":hour<18?"下午":hour<22?"晚上":"夜深了";
   const hhmm=String(hour).padStart(2,"0")+":"+String(now.getMinutes()).padStart(2,"0");
   return{localTime:hhmm+"（"+period+"）",hour,activeMinutes:Math.max(1,Math.round((Date.now()-startedAt)/60000)),todaySteps:ledger.getSnapshot().todaySteps,isRunning:running.size>0,consecutiveErrors,lastStepEvent,lastStepAgeSec:lastStepAt?Math.round((Date.now()-lastStepAt)/1000):null};
  },
  capture:async scope=>{
   const desktop=scope==="desktop";
   const hostId=foreground.state.hostId;
   const sources=await desktopCapturer.getSources({types:[desktop?"screen":"window"],thumbnailSize:desktop?{width:960,height:600}:{width:1024,height:640},fetchWindowIcons:false}).catch(()=>[]);
   const usable=sources.filter(item=>!item.thumbnail.isEmpty());
   const source=desktop
    ?usable.find(item=>item.display_id===String(screen.getPrimaryDisplay().id))||usable[0]
    :usable.find(item=>hostId&&item.id.split(":")[1]===String(hostId))
      ||usable.find(item=>/antigravity/i.test(item.name)&&!/星语|dream skin/i.test(item.name));
   let frame=source?.thumbnail,sourceId=source?.id;
   if(!frame&&!desktop){
    const host=await discover();
    if(!host)return null;
    const client=new Cdp(host.target.webSocketDebuggerUrl);
    try{
     const size=await client.evaluate("({width:innerWidth,height:innerHeight,visible:document.visibilityState==='visible'})");
     if(!size.visible||size.width<1||size.height<1)return null;
     const clip={x:0,y:0,width:size.width,height:size.height,scale:Math.min(1,1280/size.width,800/size.height)};
     const shot=await client.send("Page.captureScreenshot",{format:"jpeg",quality:81,clip,captureBeyondViewport:false});
     frame=nativeImage.createFromBuffer(Buffer.from(shot.data,"base64"));sourceId="host:"+host.target.id;
    }catch{return null;}finally{client.close();}
   }
   if(!frame||frame.isEmpty())return null;
   const signature=frame.resize({width:48,height:30,quality:"good"}).toBitmap();
   return {image:frame.toJPEG(desktop?64:70),signature,source:sourceId};
  }
 });
 const snapshot=()=>{ledger.quotaRemainingPercent=settings.get("manualQuota")===true?settings.get("manualPercent"):null;return{artShift,dockSide,cornerDock,manualUpdatePrompt,update:settings.get("ignoreGithubUpdates")&&!manualUpdatePrompt?null:update,screenChat:screenChat.state,screenConnection,quotaWindows:quotaAdapter.snapshot,facing,state:sm.currentState,persistentState:sm.persistentState,dialogue:dialogue.lines,dialogueReactions:dialogue.reactions,settings:settings.getAll(),displayScale:displayScale||settings.get("scale"),visibility:{supported:process.platform==="win32",foreground:foreground.state.kind,nativeAttached:foreground.state.attached===true,withinHost:!!hostArea},ledger:ledger.getSnapshot(),source,presets:audio.getPresetList()};};
 const send=(channel,data)=>{for(const w of [win,panel])if(w&&!w.isDestroyed())w.webContents.send(channel,data);};
 const publish=()=>send("widget:snapshot",snapshot());
 function syncQuotaState(){if(["idle","warning"].includes(sm.persistentState))sm.setPersistentState((settings.get("manualQuota")?[settings.get("manualPercent"),settings.get("manualWeeklyPercent")]:[quotaAdapter.snapshot.fiveHour,quotaAdapter.snapshot.weekly]).some(v=>typeof v==="number"&&v<=20)?"warning":"idle");}
 function bounds(size=settings.get("scale")){return{width:widgetWidth(size),height:widgetHeight(size)};}
 function desktopArea(){
  const x=settings.get("x"),y=settings.get("y");
  const point=Number.isFinite(x)&&Number.isFinite(y)?{x,y}:{x:screen.getPrimaryDisplay().workArea.x,y:screen.getPrimaryDisplay().workArea.y};
  return screen.getDisplayNearestPoint(point).workArea;
 }
 function safePosition(x,y,w,h){const area=screen.getDisplayNearestPoint({x:Number.isFinite(x)?x:screen.getPrimaryDisplay().workArea.x,y:Number.isFinite(y)?y:0}).workArea;return{x:Math.round(Number.isFinite(x)?Math.max(area.x,Math.min(area.x+area.width-w,x)):area.x+area.width-w-18),y:Math.round(Number.isFinite(y)?Math.max(area.y,Math.min(area.y+area.height-h,y)):area.y+area.height-h-18)};}
 function applyDesktopPlacement(save=false){
  const area=desktopArea(),placement=desktopPlacement(area,settings.getAll());
  artShift=placement.artShift;dockSide=placement.dockSide;facing=placement.facing;
  cornerDock=dockSide&&Math.abs(placement.bounds.y+placement.bounds.height-area.y-area.height)<=4?dockSide:"";
  if(win&&!win.isDestroyed()){
   const old=win.getBounds();
   if(Object.keys(placement.bounds).some(k=>Math.abs(old[k]-placement.bounds[k])>1))win.setBounds(placement.bounds);
  }
  if(save){
   const size=settings.get("scale");
   settings.update(captureDesktopAnchor(area,size,placement.visualX,placement.bounds.y,placement.bounds.height).patch);
  }
  return placement;
 }
 function cancelHostHide(){clearTimeout(hostHideTimer);hostHideTimer=null;}
 function syncVisibility(){
  if(!win||win.isDestroyed())return;
  if(!settings.get("hostWindowOnly")){
   cancelHostHide();hostArea=null;hostLayout=null;displayScale=settings.get("scale");
   applyDesktopPlacement(false);
   if(!win.isVisible())win.showInactive();
   return;
  }
  if(drag)return;
  const previousArea=hostArea;let state=foreground.state;
  if(state.bounds)state={...state,bounds:screen.screenToDipRect(null,state.bounds)};
  const placement=hostPlacement(state,settings.get("scale"),settings.get("hostOffsetX"),settings.get("hostOffsetY"),settings.get("hostDock"));

  if(!placement){
   if(!hostHideTimer&&win.isVisible()){
    const target=win;
    hostHideTimer=setTimeout(()=>{
     hostHideTimer=null;
     if(win!==target||target.isDestroyed()||drag||!settings.get("hostWindowOnly"))return;
     const current=foreground.state;
     const bounds=current.bounds&&screen.screenToDipRect(null,current.bounds);
     if(!hostPlacement({...current,bounds},settings.get("scale"))){
      hostArea=null;hostLayout=null;target.hide();publish();
     }
    },250);
   }
   return false;
  }
  cancelHostHide();

  // Host is available - show widget and update position
  hostArea=state.bounds;displayScale=placement.scale;artShift=placement.artShift;
  dockSide=Math.abs(placement.visualX-hostArea.x)<2?"left":Math.abs(placement.visualX+displayScale-hostArea.x-hostArea.width)<2?"right":"";
  cornerDock=dockSide&&Math.abs(placement.bounds.y+placement.bounds.height-hostArea.y-hostArea.height)<=4?dockSide:"";
  facing=placement.visualX+displayScale/2<hostArea.x+hostArea.width/2?"left":"right";
  const nextLayout=JSON.stringify([state.hostId,state.restoreGeneration,displayScale,hostArea.width,hostArea.height,settings.get("hostOffsetX"),settings.get("hostOffsetY"),settings.get("hostDock")]);
  const nativeTranslation=state.nativeFollowing&&previousArea&&hostLayout===nextLayout;
  hostLayout=nextLayout;
  // Native geometry can already be newer than this IPC report; never replay a translation.
  if(!nativeTranslation){const old=win.getBounds();if(Object.keys(placement.bounds).some(key=>Math.abs(old[key]-placement.bounds[key])>2))win.setBounds(placement.bounds);}

  if(!win.isVisible())win.showInactive();
  return !nativeTranslation;
 }
 function clearDragState(notifyRenderer=false){
  clearInterval(dragTimer);dragTimer=null;
  if(drag){drag=null;sm.handlePointerUp();}
  if(notifyRenderer&&win&&!win.isDestroyed())win.webContents.send("widget:pointer-reset");
 }
 function evaluateCursorHit(targetWindow=win){
  if(!targetWindow||targetWindow.isDestroyed()||targetWindow!==win||!targetWindow.isVisible())return false;
  if(settings.get("clickThrough")){setWidgetPassthrough(targetWindow,true);return false;}
  if(drag){setWidgetPassthrough(targetWindow,false);return true;}
  const point=screen.getCursorScreenPoint(),area=targetWindow.getContentBounds();
  const x=point.x-area.x,y=point.y-area.y;
  const inside=x>=0&&y>=0&&x<area.width&&y<area.height;
  const near=inside||isPointNearBounds(area,point,96);
  if(inside&&!cursorWasInside)mousePassthrough.delete(targetWindow);
  if(inside&&Array.isArray(hitRegions)){
   const regionInteractive=isPointInteractive(hitRegions,x,y);
   setWidgetPassthrough(targetWindow,!regionInteractive);
  }else if(!inside&&Array.isArray(hitRegions)){
   setWidgetPassthrough(targetWindow,true);
  }
  if((inside||cursorWasInside)&&!targetWindow.webContents.isLoading())targetWindow.webContents.send("widget:cursor-hit",{x,y});
  cursorWasInside=inside;
  return near;
 }
 function show(){
  if(!win||win.isDestroyed())createWindow();
  if(settings.get("hostWindowOnly"))foreground.start(win.getNativeWindowHandle());
  // The widget must enter the visible state exactly once. From then on the native
  // helper controls z-order without hiding or moving the surface off-screen.
  if(!settings.get("hostWindowOnly")&&!win.isVisible())win.showInactive();
  win.setAlwaysOnTop(!settings.get("hostWindowOnly")&&settings.get("alwaysOnTop"));
  syncVisibility();
  syncDesktopTopmost();
  mousePassthrough.delete(win);
  setWidgetPassthrough(win,settings.get("clickThrough"),true);
  evaluateCursorHit(win);
 }
 function apply(partial){
  const allowed=["scale","alwaysOnTop","reducedMotion","breathing","cornerPeek","sound","volume","soundSet","bubbleOn","turnCostOn","turnCostDurationMs","clickThrough","snap","bubblePage","manualQuota","manualPercent","manualWeeklyPercent","hostWindowOnly","easterEggs","assistantStickers","ignoreGithubUpdates","screenChat","screenChatTone","screenChatSeconds","screenCaptureScope","screenQuotaAdaptive","screenQuotaSlow","screenQuotaStop"];
  const oldScale=settings.get("scale"),oldHostOnly=settings.get("hostWindowOnly"),oldIgnoreUpdates=settings.get("ignoreGithubUpdates");
  if(!oldHostOnly&&partial?.hostWindowOnly===true&&win){const old=win.getBounds(),size=displayScale||settings.get("scale"),area=desktopArea(),visualX=old.x+(old.width-size)/2+artShift;settings.update(captureDesktopAnchor(area,size,visualX,old.y,old.height).patch);}
  const changes=Object.fromEntries(Object.entries(partial||{}).filter(([key])=>allowed.includes(key)));
  settings.update(changes);
  if("assistantStickers" in changes)void dream.refresh();
  screenChat.configure(settings.getAll());
  if(Object.keys(changes).every(key=>["bubblePage","bubbleOn","ignoreGithubUpdates"].includes(key))){
   if(oldIgnoreUpdates&&!settings.get("ignoreGithubUpdates"))void refreshRelease().catch(()=>{});
   publish();updateMenu();return snapshot();
  }
  syncQuotaState();
  syncDesktopTopmost();
  if(settings.get("hostWindowOnly"))foreground.start(win?.getNativeWindowHandle());else foreground.stop();
  if(changes.clickThrough===true)clearDragState(true);
  if(win){if(!settings.get("hostWindowOnly")&&(settings.get("scale")!==oldScale||oldHostOnly))applyDesktopPlacement(settings.get("scale")!==oldScale&&!oldHostOnly);win.setAlwaysOnTop(!settings.get("hostWindowOnly")&&settings.get("alwaysOnTop"));mousePassthrough.delete(win);setWidgetPassthrough(win,settings.get("clickThrough"),true);syncVisibility();if(partial?.cornerPeek===true&&!cornerDock)dock(facing==="left"?"left":"right");evaluateCursorHit(win);}
  audio.setEnabled(settings.get("sound"));audio.setVolume(settings.get("volume"));audio.setPreset(settings.get("soundSet"));publish();updateMenu();return snapshot();
 }
 function openSettings(tab="widget"){
  if(!panel||panel.isDestroyed()){
   panel=new BrowserWindow({width:1080,height:870,minWidth:820,minHeight:650,autoHideMenuBar:true,title:"Gemini 星语 · 壁纸与挂件",backgroundColor:"#f6f4fb",webPreferences:{preload:path.join(__dirname,"preload.cjs"),contextIsolation:true,nodeIntegration:false,sandbox:true}});
   panel.on("closed",()=>{panel=null;panelTab=null;});
   panel.webContents.setWindowOpenHandler(()=>({action:"deny"}));
   panel.webContents.on("will-navigate",event=>event.preventDefault());
  }
  if(panelTab!==tab){
   panelTab=tab;
   const page=tab==="skin"?"../../../Antigravity-Dream-Skin/src/renderer/index.html":"../renderer/settings.html";
   panel.loadFile(path.resolve(__dirname,page)).catch(()=>{});
  }
  panel.show();panel.focus();
 }
 function reset(){if(settings.get("hostWindowOnly")){settings.update({hostOffsetX:18,hostOffsetY:18,hostDock:""});syncVisibility();publish();return;}const dim=bounds(),size=settings.get("scale"),area=screen.getPrimaryDisplay().workArea;settings.update(captureDesktopAnchor(area,size,area.x+area.width-size-18,area.y+area.height-dim.height-18,dim.height).patch);applyDesktopPlacement(false);publish();show();}
 function recall(){show();if(settings.get("hostWindowOnly")&&!win.isVisible())openSettings();}
 const suiteLauncher=path.resolve(__dirname,"../../../tools/local-integration/AntigravitySuite.exe");
 function launchSuite(){
  const env={...process.env};
  delete env.ELECTRON_RUN_AS_NODE;
  require("node:child_process").execFile(suiteLauncher,{env,windowsHide:true},error=>{if(error)console.warn("无法启动 Antigravity 星语套件",error.message);});
 }
 function updateMenu(){
  if(!tray)return;
  tray.setContextMenu(Menu.buildFromTemplate([{label:"喵言喵语 · Gemini 桌宠",enabled:false},{label:"显示 / 唤回挂件",click:recall},{label:"启动或切回 Antigravity",visible:require("node:fs").existsSync(suiteLauncher),click:launchSuite},{label:"重启挂件",click:()=>{app.relaunch();app.quit();}},{label:"壁纸与挂件设置",click:()=>openSettings(panelTab||"skin")},{label:"关闭皮肤并恢复原样",click:()=>dream.setEnabled(false)},{type:"separator"},
  {label:"仅在 Antigravity 窗口内显示",type:"checkbox",checked:settings.get("hostWindowOnly"),click:()=>apply({hostWindowOnly:!settings.get("hostWindowOnly")})},
  {label:"画面陪伴互动",type:"checkbox",checked:settings.get("screenChat"),click:()=>apply({screenChat:!settings.get("screenChat")})},
  {label:"读屏换新话题",enabled:settings.get("screenChat"),click:()=>screenChat.resetSession("manual")},
  {label:update?"检查更新  🔴":"检查更新",enabled:!manualReleaseCheck,click:()=>void checkReleaseFromMenu()},
  {label:"显示气泡",type:"checkbox",checked:settings.get("bubbleOn"),click:()=>apply({bubbleOn:!settings.get("bubbleOn")})},
  {label:"启用呼吸动效",type:"checkbox",checked:settings.get("breathing"),click:()=>apply({breathing:!settings.get("breathing")})},
  {label:"底角吸附只露头部",type:"checkbox",checked:settings.get("cornerPeek"),click:()=>apply({cornerPeek:!settings.get("cornerPeek")})},
  {label:"桌面模式始终置顶",type:"checkbox",enabled:!settings.get("hostWindowOnly"),checked:!settings.get("hostWindowOnly")&&settings.get("alwaysOnTop"),click:()=>apply({alwaysOnTop:!settings.get("alwaysOnTop")})},
  {label:"鼠标穿透 · Ctrl+Alt+Shift+G 恢复",type:"checkbox",checked:settings.get("clickThrough"),click:()=>apply({clickThrough:!settings.get("clickThrough")})},
  {label:"停靠左下角",click:()=>dock("left")},{label:"停靠右下角",click:()=>dock("right")},{label:"重置位置",click:reset},{type:"separator"},{label:"退出喵言喵语",click:()=>app.quit()}]));
 }
 function createWindow(){
  const placement=applyDesktopPlacement(false);
  win=new BrowserWindow({...placement.bounds,frame:false,transparent:true,hasShadow:false,resizable:false,skipTaskbar:true,focusable:true,alwaysOnTop:!settings.get("hostWindowOnly")&&settings.get("alwaysOnTop"),show:false,
   webPreferences:{preload:path.join(__dirname,"preload.cjs"),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
  win.loadFile(path.join(__dirname,"../renderer/index.html"));win.once("ready-to-show",show);win.on("closed",()=>{foreground.stop();clearDragState(false);hitRegions=null;cursorWasInside=false;mousePassthrough.delete(pointerWindow);win=null;syncDesktopTopmost();if(!quitting)setTimeout(show,250);});
  const pointerWindow=win;
  let lastDragSyncAt=0;
  const scheduleCursorHit=()=>{
   clearTimeout(hitPollTimer);
   if(quitting||pointerWindow.isDestroyed()||pointerWindow!==win)return;
   if(drag&&!pointerWindow.webContents.isLoading()&&Date.now()-drag.lastActivityAt>250&&Date.now()-lastDragSyncAt>250){
    lastDragSyncAt=Date.now();
    pointerWindow.webContents.send("widget:sync-pointer");
   }
   const near=evaluateCursorHit(pointerWindow);
   const delay=drag?40:(near&&!settings.get("clickThrough")?4:16);
   hitPollTimer=setTimeout(scheduleCursorHit,delay);
   hitPollTimer.unref?.();
  };
  scheduleCursorHit();
  pointerWindow.once("closed",()=>clearTimeout(hitPollTimer));
  pointerWindow.on("focus",()=>{mousePassthrough.delete(pointerWindow);evaluateCursorHit(pointerWindow);});
  pointerWindow.on("blur",()=>{mousePassthrough.delete(pointerWindow);evaluateCursorHit(pointerWindow);});
  win.webContents.setWindowOpenHandler(()=>({action:"deny"}));win.webContents.on("will-navigate",e=>e.preventDefault());
  win.webContents.on("render-process-gone",()=>{clearDragState(false);hitRegions=null;cursorWasInside=false;if(!quitting&&win&&!win.isDestroyed())win.destroy();});
  win.webContents.on("did-finish-load",()=>{blankFrames=0;clearDragState(false);hitRegions=null;mousePassthrough.delete(pointerWindow);publish();evaluateCursorHit(pointerWindow);});
  let unresponsiveTimer;
  win.on("unresponsive",()=>{const stuck=win;clearTimeout(unresponsiveTimer);unresponsiveTimer=setTimeout(()=>{if(!quitting&&win===stuck&&!stuck.isDestroyed())stuck.destroy();},10000);});
  win.on("responsive",()=>clearTimeout(unresponsiveTimer));win.on("closed",()=>clearTimeout(unresponsiveTimer));
 }
 function trusted(e){return[win,panel].some(w=>w&&!w.isDestroyed()&&e.sender===w.webContents);}
 ipcMain.handle("widget:get",e=>trusted(e)?snapshot():null);
 ipcMain.handle("widget:settings",(e,v)=>trusted(e)?apply(v):null);
 ipcMain.handle("widget:screen-reply",async(e,text)=>{
  if(!trusted(e)||typeof text!=="string")return{ok:false,error:"无效的回复内容"};
  const clean=text.trim().slice(0,160);
  if(!clean)return{ok:false,error:"先写一句话吧"};
  const ok=await screenChat.run(clean);
  return{ok,error:ok?"":(screenChat.state.error||"暂时没能接上这句话")};
 });
 ipcMain.on("widget:command",(e,command)=>{
  if(!trusted(e))return;
  if(command==="screen-toggle"){apply({screenChat:!settings.get("screenChat")});return;}
  if(command==="screen-login"&&e.sender===panel?.webContents){
   const cli=locateCli();
   if(cli)void shell.openPath(cli).then(error=>{screenConnection=error||"已打开官方 CLI。完成 Google 登录后，点击「测试模型连接」。";publish();});
   else{screenConnection="请先安装官方 Antigravity CLI";publish();void shell.openExternal("https://antigravity.google/download");}
   return;
  }
  if(command==="screen-test"&&e.sender===panel?.webContents){void testScreenConnection();return;}
  if(command==="screen-dismiss"){screenChat.dismiss();return;}
  if(command==="screen-now"){void screenChat.run("",{reason:"manual",forceFresh:true});return;}
  if(command==="screen-new-session"){screenChat.resetSession("manual");return;}
  if(command==="screen-clear-memory"&&e.sender===panel?.webContents){void screenChat.clearMemory();return;}
  if(command==="settings")openSettings();
  else if(command==="tab-widget"&&e.sender===panel?.webContents)openSettings("widget");
  else if(command==="tab-skin"&&e.sender===panel?.webContents)openSettings("skin");
  else if(command==="menu")tray?.popUpContextMenu();
  else if(command==="quit")app.quit();
  else if(command==="reset")reset();
  else if(command==="dock-left")dock("left");else if(command==="dock-right")dock("right");
  else if(command==="show-bubble")apply({bubbleOn:true});
  else if(command==="preview-reaction")send("widget:reaction",{});
  else if(command==="github-release")startUpdate();
  else if(command==="dismiss-update"&&manualUpdatePrompt){manualUpdatePrompt=0;publish();}
  else if(command==="quota-refresh")quotaAdapter.openNativeQuota().catch(()=>{});
  else if(command==="refresh"){adapter.scan();quotaAdapter.tick();publish();}
 });
 function startUpdate(){
  if(!update||update.busy)return;
   const release=update;
   update={...release,busy:true,message:"正在下载并校验更新…"};publish();
   void downloadUpdate(release,path.join(dataDir,"updates")).then(async file=>{
    const installRoot=path.dirname(process.execPath);
    if(app.isPackaged&&require("node:fs").existsSync(path.join(installRoot,".starsuite-install"))){
     const child=require("node:child_process").spawn(file,["--update-existing",installRoot],{detached:true,stdio:"ignore",windowsHide:true});
     await new Promise((resolve,reject)=>{child.once("spawn",resolve);child.once("error",reject);});
     child.unref();
    }else{
     const error=await shell.openPath(file);
     if(error)throw Error(error);
    }
    update={...release,message:"安装器已打开"};
   }).catch(error=>{update={...release,message:"更新失败 · "+error.message};}).finally(publish);
  }
 async function testScreenConnection(){
  if(screenTesting)return;
  screenTesting=true;screenConnection="正在测试 Gemini 4 Hydrogen…";publish();
  try{
   const width=80,height=48,bitmap=Buffer.alloc(width*height*4);
   for(let i=0;i<bitmap.length;i+=4){bitmap[i]=60;bitmap[i+1]=205;bitmap[i+2]=65;bitmap[i+3]=255;}
   const image=nativeImage.createFromBitmap(bitmap,{width,height}).toJPEG(80);
   const reply=await askAntigravity({image,text:"这是合成测试图。只回答画面里的主颜色，不调用工具。"});
   if(!/绿|green/i.test(reply))throw Error("已响应，但未通过图片识别测试");
   screenConnection="Gemini 4 Hydrogen 已连接，图片识别通过";
  }catch(error){screenConnection=String(error.message).slice(0,160);}
  finally{screenTesting=false;publish();}
 }
 function dragMove(point){
  if(!drag||!win)return;const p=point||drag.last,dx=p.x-drag.point.x,dy=p.y-drag.point.y;
  drag.last=p;if(!drag.moved&&Math.hypot(dx,dy)<=8)return;
  if(!drag.moved){drag.moved=true;sm.handleDragStart();}
  const a=hostArea||screen.getDisplayNearestPoint(p).workArea,size=displayScale||settings.get("scale");
  const placement=characterPlacement(a,size,drag.bounds,drag.visualX+dx,drag.bounds.y+dy);
  win.setBounds(placement.bounds);artShift=placement.artShift;dockSide="";cornerDock="";
  facing=placement.visualX+size/2<a.x+a.width/2?"left":"right";publish();
 }
 function dock(side){
  if(!win)return;if(settings.get("hostWindowOnly"))syncVisibility();
  const size=displayScale||settings.get("scale"),b={...win.getBounds(),...bounds(size)},a=hostArea||screen.getDisplayMatching(b).workArea;
  const placement=characterPlacement(a,size,b,side==="left"?a.x:a.x+a.width-size,a.y+a.height-b.height);
  win.setBounds(placement.bounds);artShift=placement.artShift;dockSide=side;cornerDock=side;facing=side;
  if(hostArea)settings.update({hostOffsetX:side==="left"?a.width-size:0,hostOffsetY:0,hostDock:side});else settings.update(captureDesktopAnchor(a,size,placement.visualX,placement.bounds.y,b.height).patch);publish();
 }
 ipcMain.handle("widget:pointer",(e,payload)=>{
  const action=typeof payload==="string"?payload:payload?.action,raw=payload?.point,point=raw&&Number.isFinite(raw.x)&&Number.isFinite(raw.y)&&Math.abs(raw.x)<100000&&Math.abs(raw.y)<100000?{x:raw.x,y:raw.y}:null;
  if(!trusted(e)||!win)return{moved:false};
  if(action==="down"){clearInterval(dragTimer);setWidgetPassthrough(win,false);const start=point||screen.getCursorScreenPoint();const now=Date.now();drag={point:start,last:start,downAt:now,lastActivityAt:now,bounds:{...win.getBounds(),...bounds(displayScale||settings.get("scale"))},visualX:win.getBounds().x+(bounds(displayScale||settings.get("scale")).width-(displayScale||settings.get("scale")))/2+artShift,moved:false};sm.handlePointerDown();}
  else if(action==="move"&&point){if(drag)drag.lastActivityAt=Date.now();dragMove(point);}
  else if(action==="up"||action==="cancel"){
   clearInterval(dragTimer);dragTimer=null;if(!drag){mousePassthrough.delete(win);evaluateCursorHit(win);return{moved:false};}dragMove();const moved=drag.moved;drag=null;
   if(moved){const size=displayScale||settings.get("scale"),old={...win.getBounds(),...bounds(size)},area=hostArea||screen.getDisplayMatching(old).workArea;
    let visualX=old.x+(old.width-size)/2+artShift,y=old.y;
    if(settings.get("snap"))({visualX,y}=snapToEdges(area,size,old.height,visualX,y));
    const placement=characterPlacement(area,size,old,visualX,y);win.setBounds(placement.bounds);artShift=placement.artShift;
    dockSide=Math.abs(visualX-area.x)<2?"left":Math.abs(visualX+size-area.x-area.width)<2?"right":"";
    cornerDock=dockSide&&Math.abs(placement.bounds.y+placement.bounds.height-area.y-area.height)<=4?dockSide:"";
    facing=visualX+size/2<area.x+area.width/2?"left":"right";
    if(hostArea)settings.update({hostDock:dockSide,hostOffsetX:Math.max(0,hostArea.x+hostArea.width-placement.visualX-size),hostOffsetY:Math.max(0,hostArea.y+hostArea.height-placement.bounds.y-old.height)});else settings.update(captureDesktopAnchor(area,size,placement.visualX,placement.bounds.y,old.height).patch);
   }sm.handlePointerUp();mousePassthrough.delete(win);evaluateCursorHit(win);return{moved};
  }else if(action==="pet")sm.handlePetting();
  return{moved:!!drag?.moved};
 });
 ipcMain.on("widget:hit-regions",(e,regions)=>{
  if(!win||e.sender!==win.webContents||!Array.isArray(regions))return;
  hitRegions=regions.filter(r=>r&&Number.isFinite(r.x)&&Number.isFinite(r.y)&&Number.isFinite(r.width)&&Number.isFinite(r.height)).slice(0,16);
  evaluateCursorHit(win);
 });
 ipcMain.on("widget:hit",(e,interactive)=>{
  if(!win||e.sender!==win.webContents)return;
  if(settings.get("clickThrough")){setWidgetPassthrough(win,true);return;}
  if(drag){setWidgetPassthrough(win,false);return;}
  if(interactive!==true&&Array.isArray(hitRegions)){
   const point=screen.getCursorScreenPoint(),area=win.getContentBounds();
   if(isPointInteractive(hitRegions,point.x-area.x,point.y-area.y))return;
  }
  setWidgetPassthrough(win,interactive!==true);
 });
 ipcMain.handle("widget:audio",(e,type)=>trusted(e)&&["press","release"].includes(type)?audio.getAudioFile(type):null);
 quotaAdapter.on("refreshing",publish);
 quotaAdapter.on("change",()=>{
  syncQuotaState();
  if(pendingQuotaPopup){
   const pending=pendingQuotaPopup;pendingQuotaPopup=null;clearTimeout(pending.timer);
   const dropped=(typeof pending.prevFive==="number"&&typeof quotaAdapter.snapshot.fiveHour==="number"&&quotaAdapter.snapshot.fiveHour<pending.prevFive-0.01)||(typeof pending.prevWeek==="number"&&typeof quotaAdapter.snapshot.weekly==="number"&&quotaAdapter.snapshot.weekly<pending.prevWeek-0.01);
   if(!quitting&&settings.get("bubbleOn")&&win&&!win.isDestroyed()&&win.isVisible()&&(dropped||pending.consumed)&&Date.now()-lastAutoQuotaPopupAt>=120000){
    lastAutoQuotaPopupAt=Date.now();
    send("widget:quota-popup",{reason:dropped?"quota-dropped":"step-consumed"});
   }
  }
  publish();
 });
 sm.subscribe(publish);
 foreground.on("change",()=>{if(syncVisibility()!==false)publish();});
 adapter.on("turnDone",step=>{
  const hadRunning=running.has(step.sessionId+":"+step.step_index);
  const recorded=ledger.recordStep(step);
  running.delete(step.sessionId+":"+step.step_index);
  const isScreen=isScreenSession(step.sessionId);
  if(!step.historical){
   consecutiveErrors=0;lastStepEvent="done";lastStepAt=Date.now();
   sm.setPersistentState(running.size?"thinking":"idle");syncQuotaState();
   if(running.size===0)screenChat.notifyActivity("step-settled");
   const consumed=!isScreen&&!recorded?.updated&&(hadRunning||(recorded?.tokens?.total??0)>0||(recorded?.tokens?.output??0)>0||(recorded?.tokens?.input??0)>0);
   if(consumed&&settings.get("bubbleOn")&&!settings.get("manualQuota")&&win&&!win.isDestroyed()&&win.isVisible()&&Date.now()-lastAutoQuotaPopupAt>=120000&&!pendingQuotaPopup){
    const prevFive=quotaAdapter.snapshot.fiveHour,prevWeek=quotaAdapter.snapshot.weekly;
    const timer=setTimeout(()=>{
     if(!pendingQuotaPopup)return;
     pendingQuotaPopup=null;
     if(!quitting&&settings.get("bubbleOn")&&win&&!win.isDestroyed()&&win.isVisible()&&Date.now()-lastAutoQuotaPopupAt>=120000){
      lastAutoQuotaPopupAt=Date.now();
      send("widget:quota-popup",{reason:"step-consumed"});
     }
    },1800);
    timer.unref?.();
    pendingQuotaPopup={prevFive,prevWeek,consumed:true,timer};
   }
   if(!recorded?.updated)setTimeout(()=>{if(!quitting)void quotaAdapter.openNativeQuota().catch(()=>{});},350).unref?.();
  }
  if(recorded){clearTimeout(saveTimer);saveTimer=setTimeout(()=>ledger.save(),1000);if(!step.historical&&!recorded.updated){sm.handleTurnSuccess();send("widget:step",{...recorded,silent:isScreen});}}
 });
 adapter.on("turnRunning",s=>{if(!s.historical){lastStepEvent="running";lastStepAt=Date.now();running.add(s.sessionId+":"+s.stepIndex);sm.setPersistentState("thinking");}});
 adapter.on("turnError",s=>{running.delete(s.sessionId+":"+s.stepIndex);if(!s.historical){consecutiveErrors++;lastStepEvent="error";lastStepAt=Date.now();sm.setPersistentState("error");if(consecutiveErrors>=2)screenChat.notifyActivity("error-streak");}});
 adapter.on("status",status=>{source=status;if(!status.online)sm.setPersistentState("offline");else if(sm.persistentState==="offline")sm.setPersistentState(running.size?"thinking":"idle");syncQuotaState();publish();});
 app.on("second-instance",(_event,args)=>{
  if(args.includes("--quit")){app.quit();return;}
  void dream.wake();
  if(args.includes("--enable")||args.includes("--disable"))void dream.setEnabled(args.includes("--enable"));
  if(args.includes("--wallpaper-settings"))openSettings("skin");
  else if(!args.includes("--background"))recall();
 });
 async function refreshRelease(){
  if(quitting||update?.busy)return update;
  if(!releaseCheck)releaseCheck=(async()=>{
   const next=await checkRelease(version).catch(()=>checkRelease(version,net.fetch));
   if(!quitting&&!update?.busy&&next?.version!==update?.version){update=next;publish();updateMenu();}
   return update;
  })().finally(()=>{releaseCheck=null;});
  return releaseCheck;
 }
 async function checkReleaseFromMenu(){
  if(manualReleaseCheck)return;
  manualReleaseCheck=true;updateMenu();
  try{
   const next=await refreshRelease();
   if(quitting)return;
   if(next){
    show();
    if(win?.isVisible()){
     manualUpdatePrompt++;
     publish();
     return;
    }
   }
   const {response}=await dialog.showMessageBox({
    type:"info",title:"星语套件 · 检查更新",
    message:next?"发现新版本 v"+next.version:"当前已是最新版本",
    detail:["当前版本 v"+version,...(next?.changes||[]).map(line=>"• "+line)].join("\n"),
    buttons:next?["立即更新","关闭"]:["确定"],
    cancelId:next?1:0
   });
   if(next&&response===0)startUpdate();
  }catch(error){
   console.warn("GitHub 更新检查失败",error.cause?.code||error.message);
   if(!quitting){
    const {response}=await dialog.showMessageBox({type:"warning",title:"星语套件 · 检查更新",message:"暂时无法检查更新。",buttons:["打开发布页","关闭"],cancelId:1});
    if(response===0)await shell.openExternal("https://github.com/Monokumakuki/Antigravity-Star-Suite/releases/latest");
   }
  }finally{manualReleaseCheck=false;if(!quitting)updateMenu();}
 }
 app.whenReady().then(()=>{
  createWindow();screenChat.configure(settings.getAll());if(process.argv.includes("--wallpaper-settings"))openSettings("skin");tray=new Tray(nativeImage.createFromPath(path.join(__dirname,"../../assets/character-packs/gemini-star-v1/frames/idle.png")).resize({width:24,height:24}));
  tray.setToolTip("喵言喵语 · Antigravity");tray.on("double-click",()=>openSettings());updateMenu();
  globalShortcut.register("CommandOrControl+Alt+G",recall);globalShortcut.register("CommandOrControl+Alt+Shift+G",()=>{apply({clickThrough:false});recall();});
  if(settings.get("hostWindowOnly"))foreground.start(win?.getNativeWindowHandle());
  audio.setEnabled(settings.get("sound"));audio.setVolume(settings.get("volume"));audio.setPreset(settings.get("soundSet"));
  const checkInBackground=()=>void refreshRelease().catch(()=>{});
  const releaseDelay=setTimeout(()=>{checkInBackground();updateTimer=setInterval(checkInBackground,6*60*60*1000);updateTimer.unref?.();},60000);releaseDelay.unref?.();
  setTimeout(()=>{
   if(!process.argv.some(arg=>arg.startsWith("--data-dir=")))void require("../domain/install-host-addons.cjs").installHostAddons().catch(error=>console.warn("Antigravity 扩展安装失败：",error.message));
   void purgeScreenCaptures();screenshotCleanupTimer=setInterval(purgeScreenCaptures,10*60*1000);
   const runMemoryCleanup=()=>void screenChat.cleanupOldCache().then(res=>{if(res&&!res.skipped){try{void win?.webContents?.session?.clearCache?.();}catch{}}}).catch(()=>{});
   setTimeout(()=>{if(!quitting)runMemoryCleanup();},1500).unref?.();
   memoryCleanupTimer=setInterval(runMemoryCleanup,60*60*1000);memoryCleanupTimer.unref?.();
   void screenChat.refreshMemoryStats();
   // Host updates can reset the launch entry and drop the debug connection; keep it repaired.
   if(process.platform==="win32")hostGuard=new HostGuard({onEvent:status=>{if(status.state==="connected"||status.state==="connecting")void dream.wake(12000);if(status.state!=="connected")recoveryLog("host-connection "+status.state+" "+status.message);}}).start();
   quotaAdapter.start();
   void ledger.load().then(()=>{adapter.start({async:true});});
  },100);
  recoveryTimer=setInterval(()=>{if(!win||win.isDestroyed()){show();return;}if(settings.get("hostWindowOnly"))foreground.start(win.getNativeWindowHandle());
   syncDesktopTopmost();
  },500);
  // Adaptive visual check interval based on uptime
  uptimeCheckTimer=setInterval(()=>{
   const uptime=process.uptime();
   if(uptime>7200)visualCheckInterval=120000;
   else if(uptime>3600)visualCheckInterval=60000;
  },300000); // Check every 5 minutes
  visualTimer=setInterval(async()=>{
   if(visualChecking||drag||!win||win.isDestroyed()||!win.isVisible()||(settings.get("hostWindowOnly")&&!hostArea))return;
   if(Date.now()-lastVisualCheck<visualCheckInterval)return;
   lastVisualCheck=Date.now();
   visualChecking=true;const checked=win;
   try{
    const healthy=await Promise.race([checked.webContents.executeJavaScript(`(()=>{const face=document.querySelector('.agy-face');if(!face)return false;const r=face.getBoundingClientRect();if(r.width<20||r.height<20)return false;let node=face;while(node){const s=getComputedStyle(node);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0)return false;node=node.parentElement;}return [...face.querySelectorAll('img')].some(img=>img.complete&&img.naturalWidth>0&&Number(getComputedStyle(img).opacity)>0);})()`),new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error("renderer-check-timeout")),4000);timer.unref();})]);
    if(!healthy){recoveryLog("invalid-character-layout-recreate");checked.destroy();return;}
    const frame=await Promise.race([checked.webContents.capturePage(),new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error("capture-timeout")),4000);timer.unref();})]);
    const pixels=frame.toBitmap();let opaque=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>32)opaque++;
    blankFrames=opaque<500?blankFrames+1:0;
    if(blankFrames>=2&&win===checked&&!checked.isDestroyed()){recoveryLog("blank-surface-recreate opaque="+opaque);checked.destroy();}
   }catch(error){if(win===checked&&!checked.isDestroyed()){recoveryLog("surface-check-recreate "+error.message);checked.destroy();}}
   finally{visualChecking=false;}
  },15000);
  const resume=()=>{clearDragState(true);hostLayout=null;foreground.stop();show();publish();
   if(win&&!win.isDestroyed()){
     win.webContents.send('widget:force-repaint');
     win.webContents.invalidate();
   }
  };
  powerMonitor.on("resume",resume);powerMonitor.on("unlock-screen",resume);
  const syncDisplay=()=>{if(settings.get("hostWindowOnly")){syncVisibility();publish();}else if(!drag){applyDesktopPlacement(false);publish();}mousePassthrough.delete(win);evaluateCursorHit(win);};
  screen.on("display-added",syncDisplay);
  screen.on("display-removed",syncDisplay);
  screen.on("display-metrics-changed",syncDisplay);
 });
 app.on("before-quit",event=>{if(event.defaultPrevented)return;quitting=true;clearTimeout(hitPollTimer);syncDesktopTopmost();cancelHostHide();clearTimeout(pendingQuotaPopup?.timer);pendingQuotaPopup=null;clearInterval(screenshotCleanupTimer);clearInterval(memoryCleanupTimer);screenChat.stop();clearInterval(updateTimer);clearInterval(visualTimer);clearInterval(uptimeCheckTimer);clearInterval(recoveryTimer);clearInterval(dragTimer);hostGuard?.stop();foreground.stop();adapter.stop();quotaAdapter.stop();sm.destroy();clearTimeout(saveTimer);ledger.save();globalShortcut.unregisterAll();tray?.destroy();});
 app.on("window-all-closed",()=>{if(!tray)app.quit();});
}



(async()=>{
 const api=window.dreamApi,$=id=>document.getElementById(id);
 let windowVisible,onVisibilityChange;
 api.onPreviewVisibility(visible=>{windowVisible=visible;onVisibilityChange?.();});
 let data=await api.get(),libraryKey="",timer,panTimer,drag=null,draft=null;
 windowVisible??=data.previewWindowVisible;
 if(window.widgetApi){$("suite-nav").hidden=false;$("tab-widget").onclick=()=>window.widgetApi.command("tab-widget");}
 const original={...data.settings};
 const past=[],future=[];
 let pending=Promise.resolve(),editGroup=null;
 function refreshHistory(){
  $("undo-step").disabled=!past.length;
  $("redo-step").disabled=!future.length;
 }
 function record(before,partial){
  if(JSON.stringify(before)===JSON.stringify(data.settings))return;
  const key=Object.keys(partial).sort().join(","),now=performance.now();
  if(!editGroup||editGroup.key!==key||now-editGroup.at>400){past.push(before);if(past.length>40)past.shift();}
  editGroup={key,at:now};future.length=0;refreshHistory();
 }
 function travel(from,to){
  pending=pending.then(async()=>{
   if(!from.length)return;
   const current=data.settings,target=from.at(-1);
   try{data=await api.save(target);from.pop();to.push(current);editGroup=null;renderAsset();render();refreshHistory();}
   catch(error){$("wall-result").textContent=error.message;}
  });
 }
 $("undo-step").onclick=()=>travel(past,future);
 $("redo-step").onclick=()=>travel(future,past);
 window.addEventListener("keydown",event=>{
  if(!event.ctrlKey||event.altKey||event.target.matches("input, textarea, select"))return;
  const key=event.key.toLowerCase();
  if(key==="z"||key==="y"){event.preventDefault();if(key==="y"||event.shiftKey)travel(future,past);else travel(past,future);}
 });
 const previewImage=$("wallpaper"),previewVideo=$("wallpaper-video"),previewFrame=$("wallpaper-html");
 const stage=$("stage");
 let zoomDraft=null,savingZoom=false;
 const motionToggle=$("motion-preview");
 const motionPreference=matchMedia("(prefers-reduced-motion: reduce)");
 let previewVisible=false,unloadPreviewTimer,playhead=null,requestedMotion=null;
 const motionSource=()=>data.wallpaperError?null:(data.preview?.video||data.preview?.html||null);
 const previewIsActive=()=>windowVisible&&previewVisible&&!document.hidden&&document.hasFocus()&&!!requestedMotion;
 function paintPreview(){
  previewFrame.hidden=!previewFrame.hasAttribute("src");
  previewVideo.hidden=!previewVideo.hasAttribute("src")||previewVideo.readyState<HTMLMediaElement.HAVE_CURRENT_DATA;
  const still=data.wallpaperError||!previewVideo.hidden||!previewFrame.hidden?null:data.preview?.src;
  previewImage.hidden=!still;
  if(still&&previewImage.getAttribute("src")!==still)previewImage.src=still;
  if(!still&&previewImage.hasAttribute("src"))previewImage.removeAttribute("src");
  renderPosition();
 }
 function unloadVideo(){
  const src=previewVideo.getAttribute("src");
  if(!src)return;
  if(previewVideo.readyState>=HTMLMediaElement.HAVE_METADATA)playhead={src,time:previewVideo.currentTime};
  previewVideo.pause();
  previewVideo.removeAttribute("src");
  previewVideo.load();
 }
 function notifyPreviewFrame(visible){
  if(previewFrame.hasAttribute("src"))previewFrame.contentWindow?.postMessage({type:"star-wallpaper-visible",visible},"*");
 }
 function syncPreview(){
  const source=motionSource(),preview=data.wallpaperError?null:data.preview;
  if(requestedMotion!==source)requestedMotion=null;
  const active=previewIsActive();
  motionToggle.hidden=!source;
  motionToggle.setAttribute("aria-pressed",String(!!requestedMotion));
  motionToggle.textContent=requestedMotion?"关闭动态预览":"播放动态预览";
  if(previewVideo.hasAttribute("src")&&(!requestedMotion||previewVideo.getAttribute("src")!==preview?.video))unloadVideo();
  if(playhead&&playhead.src!==preview?.video)playhead=null;
  if(previewFrame.hasAttribute("src")&&(!requestedMotion||previewFrame.getAttribute("src")!==preview?.html))previewFrame.removeAttribute("src");
  if(active){
   clearTimeout(unloadPreviewTimer);unloadPreviewTimer=undefined;
   if(preview?.video&&!previewVideo.hasAttribute("src"))previewVideo.src=preview.video;
   if(preview?.html&&!previewFrame.hasAttribute("src"))previewFrame.src=preview.html;
   if(motionPreference.matches)previewVideo.pause();
   else if(previewVideo.hasAttribute("src")&&previewVideo.paused)void previewVideo.play().catch(()=>{});
  }else{
   previewVideo.pause();
   if(unloadPreviewTimer===undefined&&(previewVideo.hasAttribute("src")||previewFrame.hasAttribute("src"))){
    unloadPreviewTimer=setTimeout(()=>{
     unloadPreviewTimer=undefined;
     unloadVideo();
     previewFrame.removeAttribute("src");
     paintPreview();
    },1500);
   }
  }
  notifyPreviewFrame(active);
  paintPreview();
 }
 previewVideo.addEventListener("loadedmetadata",()=>{
  if(playhead?.src===previewVideo.getAttribute("src"))previewVideo.currentTime=playhead.time;
  playhead=null;
 });
 previewVideo.addEventListener("loadeddata",paintPreview);
 previewFrame.addEventListener("load",()=>notifyPreviewFrame(previewIsActive()));
 motionToggle.onclick=()=>{requestedMotion=requestedMotion?null:motionSource();syncPreview();};
 onVisibilityChange=syncPreview;
 new IntersectionObserver(([entry])=>{previewVisible=entry.isIntersecting;syncPreview();}).observe(stage);
 for(const event of ["focus","blur"])window.addEventListener(event,syncPreview);
 document.addEventListener("visibilitychange",syncPreview);
 motionPreference.addEventListener("change",syncPreview);
 function renderAsset(){
  syncPreview();
  const error=data.wallpaperError;
  $("enabled").disabled=!!error&&!data.settings.enabled;
  $("asset-status").textContent=error||"轻一点，工作更舒服。";
 }
 const extraSliders=["edgeInset","wallpaperBlur","glassBlur","cardOpacity","sidebarOpacity"];
 const optionToggles=["sidebarTransparent","weOnlyWhenRunning"];
 function renderLibrary(s){
  $("we-status").textContent=!data.we.installed?"未检测到安装":data.we.running?"运行中":"已安装 · 未运行";
  const key=JSON.stringify([data.items,s.wallpaperId,s.fallbackWall]);
  if(libraryKey===key)return;
  libraryKey=key;
  for(const [source,id] of [["local","local-grid"],["we","we-grid"]]){
   $(id).replaceChildren(...data.items.filter(item=>item.source===source).sort((a,b)=>Number(b.favorite)-Number(a.favorite)).map(item=>{
    const button=document.createElement("button");button.type="button";button.className="wall-item";button.title=item.label;
    button.setAttribute("aria-pressed",String(item.id===s.wallpaperId));
    if(item.thumb){const thumb=new Image();thumb.alt="";thumb.loading="lazy";thumb.decoding="async";thumb.src=item.thumb;button.append(thumb);}
    else {const placeholder=document.createElement("span");placeholder.className="wall-placeholder";button.append(placeholder);}
    const label=document.createElement("span");label.textContent=(item.favorite?"★ ":"")+item.label;button.append(label);
    button.onclick=()=>action("select",item.id);return button;
   }));
  }
  $("fallbackWall").replaceChildren(...data.items.filter(item=>item.source==="local").map(item=>new Option(item.label,item.id)));
  $("fallbackWall").value=s.fallbackWall;
  $("remove").disabled=!s.wallpaperId.startsWith("local:");
  $("favorite").textContent=s.favorites.includes(s.wallpaperId)?"★ 取消收藏":"☆ 收藏当前";
 }
 function render(){
  const s={...positionSettings(),...(opacityDraft===null?{}:{opacity:opacityDraft})};
  $("toggle-fit").textContent=s.fit==="contain"?"填满裁切":"完整显示";
  renderLibrary(s);
  for(const key of extraSliders)if(document.activeElement!==$(key))$(key).value=s[key];
  for(const key of optionToggles)$(key).checked=s[key];
  $("sidebarOpacity").disabled=s.sidebarTransparent;
  stage.dataset.outputStyle=s.outputMode;stage.dataset.composerStyle=s.composerStyle;
  for(const [key,value] of Object.entries({"--preview-card-alpha":s.cardOpacity/100,"--preview-glass-blur":s.glassBlur+"px"}))stage.style.setProperty(key,value);
  for(const el of [previewImage,previewVideo]){el.style.filter=s.wallpaperBlur?"blur("+s.wallpaperBlur+"px)":"";el.style.opacity=s.opacity/100;}
  document.querySelectorAll("[data-composer-style]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.composerStyle===s.composerStyle)));
document.querySelectorAll("[data-output-mode]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.outputMode===s.outputMode)));for(const key of ["positionX","positionY"])if(document.activeElement!==$(key))$(key).value=s[key];$("zoom").value=s.zoom*100;$("zoom-value").textContent=Math.round(s.zoom*100)+"%";renderPosition(s);$("opacity").value=s.opacity;$("opacity-value").textContent=s.opacity+"%";$("wallpaper").style.opacity=s.opacity/100;$("enabled").checked=s.enabled;if(document.activeElement!==$("scrim"))$("scrim").value=s.scrim;$("scrim-value").textContent=s.scrim+"%";$("shade").style.opacity=s.scrim/100;$("wallpaper").style.objectFit=s.fit==="contain"?"contain":"cover";document.querySelectorAll("[data-fit]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.fit===s.fit)));$("fit-note").textContent=s.fit==="adaptive"?"随窗口铺满，不留上下空带；原图不拉伸，边缘适度裁切。":s.fit==="contain"?"完整保留设定集，不拉伸。":"填满视区，边缘内容可能被裁切。";$("status").textContent=data.status.message;$("connection-title").textContent=data.status.applied?"皮肤已应用":data.status.connected?"宿主已连接":"等待宿主";$("dot").classList.toggle("active",data.status.connected);}
 function save(partial,message="已保存",history=true){pending=pending.then(async()=>{try{const before=data.settings;data=await api.save(partial);if(history)record(before,partial);renderAsset();$("saved").textContent=message;render();}catch(e){$("saved").textContent=e.message;}});return pending;}
 function action(name,value){
  pending=pending.then(async()=>{
   try{const before=data.settings;data=await api.wall(name,value);if(["select","next","favorite"].includes(name))record(before,{[name]:value});$("wall-result").textContent=data.message||"";renderAsset();render();}
   catch(error){$("wall-result").textContent=error.message;}
  });
 }
 for(const name of ["next","favorite","import","remove","host","restart","desktop","host-select","shortcuts","restore-shortcuts"])$(name).onclick=()=>action(name);
 for(const name of extraSliders)$(name).onchange=()=>save({[name]:Number($(name).value)});
 for(const name of optionToggles)$(name).onchange=()=>save({[name]:$(name).checked});
 $("fallbackWall").onchange=()=>save({fallbackWall:$("fallbackWall").value});
 $("preview-tone").onclick=()=>{
  const button=$("preview-tone"),dark=button.getAttribute("aria-pressed")!=="true";
  button.setAttribute("aria-pressed",String(dark));button.textContent=dark?"浅色宿主":"深色宿主";$("stage").dataset.tone=dark?"dark":"light";
 };
 document.querySelectorAll("[data-composer-style]").forEach(b=>b.onclick=()=>save({composerStyle:b.dataset.composerStyle}));
 $("undo").onclick=()=>{clearTimeout(timer);clearTimeout(panTimer);panTimer=null;draft=null;zoomDraft=null;save(original,"已恢复到打开面板时");};
 $("defaults").onclick=()=>{clearTimeout(timer);clearTimeout(panTimer);panTimer=null;draft=null;zoomDraft=null;save(data.defaults,"已恢复默认，皮肤已关闭");};
 let opacityDraft=null,opacityFrame=0;
 $("opacity").oninput=()=>{
  opacityDraft=Number($("opacity").value);
  $("opacity-value").textContent=opacityDraft+"%";
  for(const id of ["wallpaper","wallpaper-video"])$(id).style.opacity=opacityDraft/100;
  if(!opacityFrame)opacityFrame=requestAnimationFrame(()=>{opacityFrame=0;if(opacityDraft!==null)api.previewOpacity(opacityDraft);});
 };
 $("opacity").onchange=()=>{
  if(opacityFrame)cancelAnimationFrame(opacityFrame);
  opacityFrame=0;
  const opacity=Number($("opacity").value);
  api.previewOpacity(opacity);
  save({opacity}).then(()=>{if(opacityDraft===opacity)opacityDraft=null;});
 };
 document.querySelectorAll("[data-output-mode]").forEach(b=>b.onclick=()=>save({outputMode:b.dataset.outputMode}));
 $("enabled").onchange=()=>save({enabled:$("enabled").checked});
 document.querySelectorAll("[data-fit]").forEach(b=>b.onclick=()=>save({fit:b.dataset.fit}));
 $("scrim").oninput=()=>{const scrim=Number($("scrim").value);$("scrim-value").textContent=scrim+"%";$("shade").style.opacity=scrim/100;clearTimeout(timer);timer=setTimeout(()=>save({scrim}),200);};
 $("scrim").onchange=()=>{clearTimeout(timer);save({scrim:Number($("scrim").value)});};
 $("restore").onclick=()=>{clearTimeout(timer);save({enabled:false});};
 $("refresh").onclick=async()=>{data=await api.refresh();renderAsset();render();};
 document.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{$("stage").dataset.mode=b.dataset.mode;document.querySelectorAll("[data-mode]").forEach(e=>e.setAttribute("aria-pressed",String(e===b)));});
 function positionSettings(){
  return{...data.settings,...draft,zoom:zoomDraft??data.settings.zoom};
 }
 function renderPosition(s=positionSettings()){
  if(previewImage.hidden&&previewVideo.hidden)return null;
  const videoVisible=!previewVideo.hidden;
  const media=videoVisible?previewVideo:previewImage;
  const sourceWidth=videoVisible?previewVideo.videoWidth:previewImage.naturalWidth;
  const sourceHeight=videoVisible?previewVideo.videoHeight:previewImage.naturalHeight;
  if(!sourceWidth||!sourceHeight)return null;
  const width=Math.max(1,stage.clientWidth-2*s.edgeInset);
  const height=Math.max(1,stage.clientHeight-2*s.edgeInset);
  const fit=s.fit==="contain"?Math.min(width/sourceWidth,height/sourceHeight):Math.max(width/sourceWidth,height/sourceHeight);
  const mediaWidth=sourceWidth*fit*s.zoom,mediaHeight=sourceHeight*fit*s.zoom;
  const extraX=mediaWidth-stage.clientWidth,extraY=mediaHeight-stage.clientHeight;
  Object.assign(media.style,{
   width:mediaWidth+"px",height:mediaHeight+"px",
   left:-extraX*s.positionX/100+"px",top:-extraY*s.positionY/100+"px"
  });
  return {extraX,extraY};
 }
 async function saveZoom(){
  savingZoom=true;
  while(zoomDraft!==null){
   const zoom=zoomDraft;
   await save({zoom});
   if(zoomDraft===zoom)zoomDraft=null;
  }
  savingZoom=false;
  render();
 }
 function setZoom(value){
  const zoom=Math.max(.6,Math.min(2.2,Math.round(value*100)/100));
  if(zoom===(zoomDraft??data.settings.zoom))return;
  zoomDraft=zoom;
  render();
  if(!savingZoom)void saveZoom();
 }
 for(const key of ["positionX","positionY"])$(key).oninput=()=>save({[key]:Number($(key).value)});
 $("zoom").oninput=()=>setZoom(Number($("zoom").value)/100);
 $("toggle-fit").onclick=()=>save({fit:data.settings.fit==="contain"?"cover":"contain"});
 $("reset-preview").onclick=()=>$("center").click();
 $("center").onclick=()=>{clearTimeout(panTimer);panTimer=null;draft=null;zoomDraft=null;save({positionX:50,positionY:50,zoom:1});};
 stage.addEventListener("wheel",event=>{event.preventDefault();setZoom((zoomDraft??data.settings.zoom)-Math.sign(event.deltaY)*.05);},{passive:false});
 stage.addEventListener("pointerdown",e=>{
  if(e.button!==0)return;
  const overflow=renderPosition();
  if(!overflow)return;
  e.preventDefault();clearTimeout(panTimer);panTimer=null;
  draft={positionX:data.settings.positionX,positionY:data.settings.positionY};
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,...draft,...overflow,before:data.settings};
  stage.setPointerCapture(e.pointerId);stage.dataset.dragging="true";
 });
 stage.addEventListener("pointermove",e=>{if(!drag)return;draft={positionX:Math.max(0,Math.min(100,drag.positionX-(Math.abs(drag.extraX)>1?(e.clientX-drag.x)/drag.extraX*100:0))),positionY:Math.max(0,Math.min(100,drag.positionY-(Math.abs(drag.extraY)>1?(e.clientY-drag.y)/drag.extraY*100:0)))};render();if(!panTimer)panTimer=setTimeout(()=>{panTimer=null;if(draft)save({...draft},"已保存",false);},48);});
 function finishPan(){if(!drag)return;const before=drag.before;drag=null;stage.dataset.dragging="false";clearTimeout(panTimer);panTimer=null;const final={...draft};save(final,"已保存",false).then(()=>{editGroup=null;record(before,final);draft=null;render();});}
 stage.addEventListener("pointerup",finishPan);stage.addEventListener("pointercancel",finishPan);stage.addEventListener("lostpointercapture",finishPan);
 previewImage.addEventListener("load",()=>renderPosition());new ResizeObserver(()=>renderPosition()).observe(stage);
 api.subscribe(next=>{data=next;renderAsset();render();});renderAsset();render();
})();

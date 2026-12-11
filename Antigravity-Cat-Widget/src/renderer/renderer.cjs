(async()=>{
 const api=window.widgetApi,$=id=>document.getElementById(id),mascot=$("mascot");
 const characterFrames=mascot.querySelectorAll(".agy-face img[srcset]");
 let characterWidth;
 let lastStepNotice=-Infinity;
 let snapshot,selected="quota",closed=true,temporary=null,timeout,pointer=null,gesture=0,petAt=0,hoverCount=0,hoverTime=0,hit=null;
 const clickSounds=new Map();
 let dismissedVersion,lastUpdatePrompt=0,screenTurn,screenTimer,suppressedScreenTurn,manualBubble=false,manualScan=false,scanFeedbackTimer;
 let personality,talkState,talkLine,eggTimer,cueTimer,blinkTimer,blinkFrameTimer,autoHide,hideAnimation,lastBubbleOpen=null;
 const quotaTweens=new Map();
 function formatCountdown(targetMs,nowMs=Date.now()){
  if(!Number.isFinite(targetMs))return null;
  const diff=targetMs-nowMs;
  if(diff<=0)return "即将重置";
  const totalMin=Math.ceil(diff/60000);
  if(totalMin>=1440){const d=Math.floor(totalMin/1440),h=Math.floor((totalMin%1440)/60);return d+"天"+(h>0?h+"时":"");}
  if(totalMin>=60){const h=Math.floor(totalMin/60),m=totalMin%60;return h+"时"+(m>0?m+"分":"");}
  return totalMin+"分";
 }
 function spawnQuotaParticles(container,dir,from,nextValue,compact=false){
  if(!container||container.getClientRects().length===0)return;
  const minP=Math.min(from,nextValue),maxP=Math.max(from,nextValue),span=Math.max(compact?8:10,maxP-minP);
  const zoneStart=Math.max(0,Math.min(100-span,minP));
  const cutEdge=Math.max(2,Math.min(98,nextValue));
  const count=dir==="down"?(compact?2:4):(compact?10:16)+Math.min(6,Math.round(Math.abs(nextValue-from)/12));
  const frag=document.createDocumentFragment();
  if(dir==="down"){
   const flash=document.createElement("span");
   flash.className="agy-p agy-p--flash";
   flash.style.left=cutEdge+"%";
   frag.append(flash);
   setTimeout(()=>flash.remove(),400);
  }
  const diff=Math.abs(nextValue-from);
  if(diff>=0.2){
   const badge=document.createElement("span");
   badge.className="agy-p agy-p--delta agy-p--"+dir;
   const textVal=Number(diff.toFixed(1));
   badge.textContent=(dir==="up"?"+":"-")+textVal+"%";
   const focusPos=dir==="up"?(from+nextValue)/2:cutEdge;
   badge.style.left=(compact?Math.max(30,Math.min(68,focusPos)):Math.max(42,Math.min(55,focusPos))).toFixed(1)+"%";
   frag.append(badge);
   setTimeout(()=>badge.remove(),dir==="down"?1580:1180);
  }
  for(let i=0;i<count;i++){
   const p=document.createElement("span");
   const t=count>1?i/(count-1):0.5;
   const x=dir==="down"
    ?Math.max(1,Math.min(99,i<6?cutEdge+(Math.random()-.5)*6:zoneStart+span*t+(Math.random()-.5)*4))
    :Math.max(1,Math.min(99,zoneStart+span*Math.random()));
   const delay=dir==="down"?110+i*55:Math.round(Math.random()*320);
   const dur=dir==="down"?630+i*40:Math.round((compact?780:980)+Math.random()*340);
   p.style.left=x.toFixed(2)+"%";
   p.style.top=(20+Math.random()*60).toFixed(1)+"%";
   p.style.setProperty("--delay",delay+"ms");
   p.style.setProperty("--dur",dur+"ms");
   if(dir==="down"){
    const kind=i%4===0?"glint":i%3===0?"shard":i%5===0?"spark":"ember";
    p.className="agy-p agy-p--drop agy-p--"+kind;
    if(kind==="glint")p.textContent="✦";
    const dx=(Math.random()-.5)*(compact?8:14);
    const pop=-(compact?2:4);
    const dy=(compact?7:12)+Math.random()*4;
    const size=(compact?2:3)+Math.random()*1.7;
    p.style.setProperty("--dx",dx.toFixed(1)+"px");
    p.style.setProperty("--pop",pop.toFixed(1)+"px");
    p.style.setProperty("--dy",dy.toFixed(1)+"px");
    p.style.setProperty("--rot",((Math.random()-.5)*220).toFixed(0)+"deg");
    p.style.setProperty("--size",size.toFixed(1)+"px");
   }else{
    const kind=i%3===0?"cross":i%4===0?"star":"orb";
    p.className="agy-p agy-p--heal agy-p--"+kind;
    if(kind==="cross")p.textContent="+";
    else if(kind==="star")p.textContent="✦";
    const dx=(Math.random()-.5)*(compact?16:26);
    const dy=-((compact?12:16)+Math.random()*(compact?9:14));
    const size=(compact?3.2:4.2)+Math.random()*(compact?2.2:3.2);
    p.style.setProperty("--dx",dx.toFixed(1)+"px");
    p.style.setProperty("--dy",dy.toFixed(1)+"px");
    p.style.setProperty("--size",size.toFixed(1)+"px");
   }
   frag.append(p);
   setTimeout(()=>p.remove(),delay+dur+80);
  }
  container.append(frag);
 }
 function animateQuotaSlot(key,nextValue,known,{onFrame,track,label,meter,bar,particles,compact}){
  const slot=quotaTweens.get(key)||{shown:null,target:null,raf:0,deltaTimer:0};
  quotaTweens.set(key,slot);
  const reduced=Boolean(snapshot?.settings?.reducedMotion||matchMedia("(prefers-reduced-motion: reduce)").matches);
  const hostEl=track||bar;
  const item=meter?.closest(".screen-quota-item");
  const clearDelta=()=>{
   for(const el of [hostEl,label,item])if(el)delete el.dataset.delta;
   particles?.replaceChildren();
  };
  if(!known){
   cancelAnimationFrame(slot.raf);clearTimeout(slot.deltaTimer);slot.raf=0;slot.shown=null;slot.target=null;
   clearDelta();onFrame(null);return;
  }
  const prevTarget=slot.target;
  if(prevTarget===nextValue){
   if(!slot.raf)onFrame(nextValue);
   return;
  }
  const from=typeof slot.shown==="number"?slot.shown:(typeof prevTarget==="number"?prevTarget:nextValue);
  slot.target=nextValue;
  if(reduced||typeof prevTarget!=="number"||Math.abs(nextValue-prevTarget)<0.05){
   cancelAnimationFrame(slot.raf);clearTimeout(slot.deltaTimer);slot.raf=0;slot.shown=nextValue;
   clearDelta();onFrame(nextValue);return;
  }
  // The interpolated value may still be moving in the previous direction.
  const dir=nextValue>prevTarget?"up":"down";
  const deltaWidth=Math.abs(nextValue-prevTarget);
  const deltaLeft=Math.min(prevTarget,nextValue);
  const restart=Boolean(hostEl?.dataset?.delta);
  clearDelta();
  if(restart&&hostEl)void hostEl.offsetWidth;
  if(hostEl){
   hostEl.style.setProperty("--delta-left",deltaLeft.toFixed(2)+"%");
   hostEl.style.setProperty("--delta-width",deltaWidth.toFixed(2)+"%");
   hostEl.dataset.delta=dir;
  }
  if(label)label.dataset.delta=dir;
  if(item)item.dataset.delta=dir;
  spawnQuotaParticles(particles,dir,prevTarget,nextValue,compact);
  clearTimeout(slot.deltaTimer);
  slot.deltaTimer=setTimeout(clearDelta,dir==="down"?1640:1480);
  cancelAnimationFrame(slot.raf);
  const start=performance.now(),duration=dir==="down"?(compact?760:960):520;
  const animationFrom=(dir==="up"&&from>nextValue)||(dir==="down"&&from<nextValue)?prevTarget:from;
  const step=now=>{
   const t=Math.min(1,(now-start)/duration);
   const ease=dir==="down"?t*t*(3-2*t):1-(1-t)**3;
   const val=animationFrom+(nextValue-animationFrom)*ease;
   slot.shown=val;
   onFrame(val);
   if(t<1)slot.raf=requestAnimationFrame(step);
   else{slot.raf=0;slot.shown=nextValue;onFrame(nextValue);}
  };
  slot.raf=requestAnimationFrame(step);
 }
 function armBubble(){
  clearTimeout(autoHide);
  if(closed)return;
  autoHide=setTimeout(()=>{
   if($("bubble").matches(":hover")||($("bubble").contains(document.activeElement)&&document.activeElement.matches(":focus-visible"))){armBubble();return;}
   closed=true;render();
  },6500);
 }
 function bubbleVisibility(open){
  if(lastBubbleOpen===open)return;
  const bubble=$("bubble"),dots=$("quota-thought-dots");
  const instant=snapshot?.settings.reducedMotion||matchMedia("(prefers-reduced-motion: reduce)").matches;
  lastBubbleOpen=open;clearTimeout(hideAnimation);
  bubble.inert=!open;bubble.setAttribute("aria-hidden",String(!open));
  if(open){
   bubble.hidden=false;
   void bubble.offsetWidth;
   dots.dataset.open="true";bubble.dataset.open="true";
  }else{
   bubble.dataset.open="false";dots.dataset.open="false";
   hideAnimation=setTimeout(()=>{if(!lastBubbleOpen)bubble.hidden=true;syncHitRegions();},instant?0:320);
  }
  syncHitRegions();
 }
 function stopReaction(){clearTimeout(eggTimer);if(mascot.dataset.expression){delete mascot.dataset.expression;talkState=null;}}
 function stopBlink(){clearTimeout(blinkTimer);clearTimeout(blinkFrameTimer);delete mascot.dataset.blink;}
 const compact=v=>Number.isFinite(v)?new Intl.NumberFormat("zh-CN",{notation:"compact",maximumFractionDigits:1}).format(v):"—";
 const pages=["quota","talk","today","latest","cache"],format=v=>typeof v==="number"?v.toLocaleString():"—";
 function stopSound(){gesture++;for(const item of clickSounds.values())item.audio?.pause();clickSounds.clear();}
 async function play(kind){
  if(!snapshot?.settings.sound||snapshot.settings.volume===0)return;
  const token=gesture;
  let item=clickSounds.get(kind);
  if(!item){
   item={last:-Infinity,payload:api.audio(kind)};
   clickSounds.set(kind,item);
  }
  const now=performance.now();
  if(now-item.last<95)return;
  item.last=now;
  const payload=await item.payload.catch(()=>null);
  if(token!==gesture||item.last!==now||!snapshot.settings.sound)return;
  if(!payload){clickSounds.delete(kind);return;}
  if(!item.audio){item.audio=new Audio(payload.url);item.audio.preload="auto";}
  if(!item.audio.paused&&item.audio.currentTime<.12)return;
  item.audio.currentTime=0;
  item.audio.volume=payload.effectiveVolume;
  void item.audio.play().catch(()=>{});
 }
 $("screen-toggle").onclick=()=>api.command("screen-toggle");
 function armScreenTimer(delayMs=22000){
  clearTimeout(screenTimer);
  if(!snapshot?.screenChat?.turn)return;
  screenTimer=setTimeout(()=>{
   const sb=$("screen-bubble");
   const busy=snapshot?.screenChat?.status==="working"||sb.matches(":hover")||(sb.contains(document.activeElement)&&document.activeElement.matches(":focus-visible"));
   if(busy){armScreenTimer(4500);return;}
   api.command("screen-dismiss");
  },delayMs);
 }
 async function submitScreenReply(raw){
  const text=String(raw||"").trim();
  if(!text||snapshot?.screenChat?.status==="working")return;
  clearTimeout(screenTimer);
  const res=await api.screenReply(text);
  if(!res?.ok)armScreenTimer(12000);
 }
 $("screen-quick-replies").addEventListener("click",e=>{const b=e.target.closest("button[data-reply]");if(b)void submitScreenReply(b.dataset.reply);});
 for(const evt of ["pointerenter","focusin"])$("screen-bubble").addEventListener(evt,()=>armScreenTimer());
 for(const evt of ["pointerleave","focusout"])$("screen-bubble").addEventListener(evt,()=>requestAnimationFrame(()=>armScreenTimer()));
 $("screen-now-widget").onclick=()=>{
  manualBubble=false;manualScan=true;clearTimeout(scanFeedbackTimer);
  $("screen-now-widget").animate([{background:"#ac88ed",color:"#fff"},{background:"#e3d4fb",color:"#664390"}],{duration:500});
  $("screen-now-widget").dataset.scanning="true";
  showScanFeedback("等一下，本喵瞄一眼…");
  api.command("screen-now");
 };
 function showScanFeedback(text){
  if(screenCue)stopCue();
  const bubble=$("screen-bubble");
  bubble.dataset.feedback="true";bubble.hidden=false;$("screen-line").textContent=text;
  bubbleVisibility(false);$("bubble").hidden=true;
 }
 function renderScreen(){
  const state=snapshot.screenChat,turn=state?.turn;
  const toggle=$("screen-toggle"),enabled=snapshot.settings.screenChat;
  $("screen-now-widget").disabled=!enabled||state?.status==="working";
  $("screen-now-widget").dataset.scanning=String(manualScan&&state?.status==="working");
  toggle.setAttribute("aria-pressed",String(enabled));
  toggle.title=enabled?"关闭画面陪伴互动":"开启画面陪伴互动";
  toggle.setAttribute("aria-label",toggle.title);
  if(closed)manualBubble=false;
  if(manualScan&&!manualBubble&&(!turn||state.status==="working")){
   const feedback={working:"等一下，本喵瞄一眼…",quiet:"本喵没找到值得接话的细节","frame-changed":"画面换了，本喵先不打岔",unchanged:"画面变化不大",error:state.error||"读屏失败",missing:"没有找到 Antigravity CLI","no-screen":"本喵没看到 Antigravity 窗口，打开它再试试","quota-paused":"额度太低，读屏已暂停",off:"自动读屏已关闭"}[state?.status]||"等一下，本喵瞄一眼…";
   showScanFeedback(feedback);
   if(state?.status!=="working"&&feedback!=="等一下，本喵瞄一眼…"&&!scanFeedbackTimer)scanFeedbackTimer=setTimeout(()=>{scanFeedbackTimer=null;manualScan=false;render();},4500);
   return true;
  }
  if(turn&&state.status==="ready"){manualScan=false;clearTimeout(scanFeedbackTimer);scanFeedbackTimer=null;}
  delete $("screen-bubble").dataset.feedback;
  if(turn&&(pointer||(manualBubble&&snapshot.settings.bubbleOn))){
   if(screenCue)stopCue();
   if(suppressedScreenTurn!==turn.id){
    suppressedScreenTurn=turn.id;
    api.command("screen-dismiss");
   }
   $("screen-bubble").hidden=true;
   clearTimeout(screenTimer);
   return false;
  }
  $("screen-bubble").hidden=!turn;
  if(!turn){clearTimeout(screenTimer);if(screenTurn&&screenCue)stopCue();screenTurn=null;$("screen-reply-note").hidden=true;return false;}
  const {settings,quotaWindows}=snapshot;
  for(const [id,value] of [["five",settings.manualQuota?settings.manualPercent:quotaWindows?.fiveHour],["week",settings.manualQuota?settings.manualWeeklyPercent:quotaWindows?.weekly]]){
   const meter=$("screen-quota-"+id),bar=$("screen-quota-"+id+"-bar"),particles=$("screen-quota-"+id+"-particles"),label=$("screen-quota-"+id+"-label"),known=Number.isFinite(value);
   meter.toggleAttribute("data-unknown",!known);
   meter.setAttribute("aria-valuetext",known?Math.round(value)+"%"+(settings.manualQuota?"，手动记录":quotaWindows?.cached||quotaWindows?.stale?"，缓存":""):"未知");
   animateQuotaSlot("screen:"+id,known?value:null,known,{meter,bar,particles,label,compact:true,onFrame:v=>{
    meter.value=v===null?0:v;
    label.textContent=v===null?"—":Math.round(v)+"%";
   }});
  }
  const line=$("screen-line");
  line.textContent=turn.text;
  const length=Array.from(turn.text).length;
  line.style.fontSize=(length<=18?19:length<=30?17:15.5)+"px";
  const working=state?.status==="working";
  const note=$("screen-reply-note");
  const noteText=working?"正在想怎么接你这句话…":state?.error||(turn.freshSession?"已为你换新话题，省点力气继续喵~":"");
  note.hidden=!noteText;note.textContent=noteText;
  $("screen-quick-replies").querySelectorAll("button").forEach(b=>b.disabled=working);
  if(turn.id!==screenTurn){
   screenTurn=turn.id;
   const replies=Array.isArray(turn.quickReplies)?turn.quickReplies.slice(0,2):[];
   $("screen-quick-replies").replaceChildren(...replies.map(label=>{const b=document.createElement("button");b.type="button";b.dataset.reply=label;b.textContent=label;return b;}));
   
   if(screenCue)stopCue();
   if(turn.cue&&["idle","offline","pressed","release"].includes(snapshot.state)&&!pointer)applyStickerCue(turn.cue,0);
   armScreenTimer();
  }
  return true;
 }

 function render(){
  if(!snapshot)return;const s=snapshot.settings,l=snapshot.ledger;
  const size=snapshot.displayScale||s.scale;mascot.style.setProperty("--agy-width",size+"px");mascot.style.setProperty("--bubble-scale",size/220);mascot.style.setProperty("--agy-shift",(snapshot.artShift||0)+"px");mascot.dataset.state=snapshot.state;mascot.dataset.dock=snapshot.dockSide||"";mascot.dataset.cornerDock=snapshot.cornerDock||"";mascot.dataset.cornerPeek=String(Boolean(s.cornerPeek));mascot.dataset.breathing=String(s.breathing!==false);mascot.dataset.facing=snapshot.facing||"left";mascot.dataset.reducedMotion=String(s.reducedMotion);
  if(characterWidth!==size){
   characterWidth=size;
   for(const image of characterFrames)image.sizes=size+"px";
  }
  const update=snapshot.update;
  if(snapshot.manualUpdatePrompt&&snapshot.manualUpdatePrompt!==lastUpdatePrompt)dismissedVersion=null;
  lastUpdatePrompt=snapshot.manualUpdatePrompt||0;
  $("update-note").hidden=!update||(!lastUpdatePrompt&&s.ignoreGithubUpdates)||dismissedVersion===update.version;
  if(update){
   const heading="GitHub 新版本 v"+update.version;
   const changes=(update.changes||[]).map(line=>"• "+line);
   $("update-version").textContent=[heading,...changes,update.message].filter(Boolean).join("\n");
   $("update-open").disabled=!!update.busy;
   $("update-open").textContent=update.busy?"正在更新…":"立即更新";
  }
  const screenOpen=renderScreen();bubbleVisibility(!closed&&s.bubbleOn&&$("update-note").hidden&&!screenOpen);if(screenOpen)$("bubble").hidden=true;for(const id of ["quota","value","detail","history","cache-panel"])$(id).hidden=true;
  $("value").removeAttribute("title");$("title").textContent="Gemini Models";$("meta").textContent="";$("page").textContent=(pages.indexOf(selected)+1)+" / "+pages.length;
  $("bubble").dataset.page=temporary?"notice":selected;
  $("value").classList.toggle("agy-phrase",!temporary&&selected==="talk");
  const quota=snapshot.quotaWindows;
  $("refresh-quota").disabled=s.manualQuota;
  $("refresh-quota").setAttribute("aria-busy",String(quota?.status==="querying"));
  if(temporary){$("title").textContent=temporary.title;$("value").hidden=false;$("value").textContent=temporary.body;$("detail").hidden=!temporary.detail;$("detail").textContent=temporary.detail||"";$("meta").textContent=temporary.meta||"";return;}
  const tokens=l.latest?.tokens;
  const context=tokens?.input!=null&&tokens?.cache!=null?tokens.input+tokens.cache:null;
  const limit=/gemini|orchestrator/i.test(l.latest?.model||"")?1048576:null;
  const load=context!==null&&limit?Math.min(100,100*context/limit):null;
  if(selected==="quota"){
   $("quota").hidden=false;
   for(const [suffix,value] of [["",s.manualQuota?s.manualPercent:snapshot.quotaWindows?.fiveHour],["-week",s.manualQuota?s.manualWeeklyPercent:snapshot.quotaWindows?.weekly],["-context",load]]){
    const known=typeof value==="number";
    const track=$("track"+suffix),fill=$("fill"+suffix),percent=$("percent"+suffix),particles=$("particles"+suffix);
    if(suffix!=="-context"){
     animateQuotaSlot("bubble"+suffix,known?value:null,known,{track,particles,label:percent,onFrame:v=>{
      percent.textContent=v===null?"—":Math.round(v)+"%";
      fill.style.width=v===null?"100%":v+"%";
     }});
    }else{
     percent.textContent=known?Math.round(value)+"%":"—";
     fill.style.width=known?value+"%":"100%";
    }
    track.dataset.known=String(known);
    track.dataset.level=!known?"unknown":value<=10?"critical":value<=30?"low":"normal";
    percent.dataset.level=track.dataset.level;
    if(known)track.setAttribute("aria-valuenow",value);else track.removeAttribute("aria-valuenow");
   }
   const known=[quota?.fiveHour,quota?.weekly].some(v=>typeof v==="number");
   const at=quota?.fetchedAt??quota?.observedAt;
   const status=quota?.status==="querying"?"正在刷新…":known?(quota?.stale?"缓存 · 待更新":quota?.cached?"缓存":"剩余额度"):"暂未读取额度";
   const time=known&&at?new Date(at).toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit"}):"";
   $("caption").textContent=s.manualQuota?"手动记录 · 剩余":time?status+" · "+(quota.fetchedAt?"宿主更新 ":"本机读取 ")+time:status;
   const nowMs=Date.now(),fiveReset=!s.manualQuota?formatCountdown(quota?.fiveHourResetAt,nowMs):null,weekReset=!s.manualQuota?formatCountdown(quota?.weeklyResetAt,nowMs):null;
   const resetParts=[fiveReset?"5h重置 "+fiveReset:null,weekReset?"周 "+weekReset:null].filter(Boolean);
   const resetRow=$("quota-reset");
   resetRow.hidden=resetParts.length===0;
   resetRow.textContent=resetParts.join(" · ");
   $("meta").textContent="";
  }else if(selected==="cache"){
   $("title").textContent="缓存与上下文";
   $("cache-panel").hidden=false;
   $("cache-ratio").textContent="缓存命中 "+(context>0?Math.round(tokens.cache/context*100)+"%":"—");
   $("cache-context").textContent="上下文 "+compact(context)+(limit&&context!==null?" / "+compact(limit)+"（估）":"");
   const parts=[["input","新输入"],["cache","缓存读取"],["output","输出"]];
   const scale=context!==null&&limit?limit:null;
   const track=$("cache-track");
   track.setAttribute("aria-label","Token 分布 · "+(scale?"按估算容量":"容量未知"));
   track.replaceChildren(...parts.map(([id,label])=>{
    const segment=document.createElement("span");
    segment.dataset.kind=id;
    segment.style.width=(scale?Math.min(100,100*(tokens?.[id]??0)/scale):0)+"%";
    segment.title=label+" "+compact(tokens?.[id]);
    return segment;
   }));
   for(const [id] of parts)$("cache-"+id).textContent=compact(tokens?.[id]);
  }else if(selected==="today"){
   $("title").textContent="今日用量 · 本机";$("value").hidden=false;$("value").textContent=compact(l.todayTokens.total);$("value").title=format(l.todayTokens.total);$("detail").hidden=false;
   $("detail").textContent="输入 "+compact(l.todayTokens.prompt)+" · 缓存 "+compact(l.todayTokens.cache)+" · 输出 "+compact(l.todayTokens.output);
   $("meta").textContent=l.todaySteps+" 个模型步骤 · "+(l.partial?"部分字段缺失":snapshot.source.coverage||"只读日志");
  }else if(selected==="latest"){
   const r=l.latest,context=r?.tokens.total;
   const estimatedLimit=/gemini|orchestrator/i.test(r?.model||"")?1048576:null;
   $("title").textContent="近 15 天用量";
   $("history").hidden=false;
   const chart=$("token-chart"),signature=JSON.stringify(l.activity);
   if(chart.dataset.signature!==signature){chart.innerHTML=window.renderDailyTokenChart(l.activity);chart.dataset.signature=signature;}
   $("token-context").textContent="最近步骤上下文 · "+compact(context)+(estimatedLimit&&context!==null?" / "+compact(estimatedLimit)+"（估）":"");
  }else{$("title").textContent="喵言喵语";$("value").hidden=false;if(!talkLine||(!mascot.dataset.expression&&talkState!==(snapshot.persistentState||snapshot.state)))nextLine();$("value").textContent=talkLine;$("value").style.setProperty("--talk-font",(talkLine.length>27?16:talkLine.length>19?18:22)+"px");$("meta").textContent="点气泡换句 · 点挂件看额度";}syncHitRegions();requestAnimationFrame(()=>syncHitRegions());
 }
 function message(title,body,detail="",ms=4500,meta=""){clearTimeout(timeout);temporary={title,body,detail,meta};closed=false;render();if(ms>0)timeout=setTimeout(()=>{temporary=null;render();},ms);}
 function select(delta){clearTimeout(timeout);temporary=null;closed=false;armBubble();selected=pages[(pages.indexOf(selected)+delta+pages.length)%pages.length];if(selected==="talk")chooseTalk();else stopCue();api.save({bubblePage:selected});render();}
 $("prev").onclick=event=>{if(event.detail)event.currentTarget.blur();select(-1);};$("next").onclick=event=>{if(event.detail)event.currentTarget.blur();select(1);};$("toggle").onclick=()=>{closed=!closed;manualBubble=!closed;if(!snapshot.settings.bubbleOn)api.save({bubbleOn:true});armBubble();render();};$("settings").onclick=()=>api.command("settings");
 window.addEventListener("contextmenu",e=>{e.preventDefault();api.command("menu");});
 const bubble=$("bubble");
 bubble.addEventListener("pointerenter",armBubble);
 bubble.addEventListener("pointerleave",()=>requestAnimationFrame(armBubble));
 bubble.addEventListener("focusin",armBubble);
 bubble.addEventListener("focusout",()=>requestAnimationFrame(armBubble));
 bubble.addEventListener("click",event=>{
  if(closed||event.target.closest("button,nav,#bubble-mini"))return;
  if(temporary){
   clearTimeout(timeout);temporary=null;selected="talk";chooseTalk();armBubble();render();
   api.save({bubblePage:selected});return;
  }
  if(selected==="quota")select(1);
  else if(selected==="talk"){armBubble();chooseTalk();render();}
 });
 const mini=$("bubble-mini");
 mini.onclick=()=>{
  clearTimeout(timeout);temporary=null;selected="cache";manualBubble=true;closed=false;
  if(!snapshot.settings.reducedMotion){
   mini.getAnimations().forEach(animation=>animation.cancel());
   mini.animate([{rotate:"0deg"},{rotate:"-10deg"},{rotate:"9deg"},{rotate:"0deg"}],{duration:390});
   for(const spread of [-.18,0,.18])effect("♥",spread,mini);
  }
  render();armBubble();api.save({bubblePage:"cache"});
 };
 mini.onkeydown=event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();mini.click();}};
 function spinRefresh(){
  if(snapshot.settings.reducedMotion||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const icon=$("refresh-quota").firstElementChild;
  icon.getAnimations().forEach(animation=>animation.cancel());
  icon.animate([{transform:"rotate(0deg)"},{transform:"rotate(360deg)"}],{duration:430,easing:"ease-out"});
 }
 $("refresh-quota").onclick=()=>{spinRefresh();showQuota();};
 function dismissUpdate(){dismissedVersion=snapshot.update?.version;api.command("dismiss-update");render();}
 $("update-open").onclick=()=>api.command("github-release");
 $("update-later").onclick=dismissUpdate;
 $("update-never").onclick=()=>{api.save({ignoreGithubUpdates:true});dismissUpdate();};
 const motion=$("motion");
 let spring;
 function animatePress(pressed){motion.dataset.pressed=String(pressed);}
 let screenCue=false,cueExitTimer,cueRevision=0;
 function stopCue(immediate=false){
  clearTimeout(cueTimer);
  screenCue=false;
  if(!immediate&&mascot.dataset.cueLeaving)return;
  clearTimeout(cueExitTimer);
  ++cueRevision;
  delete mascot.dataset.cueSettling;
  const clear=()=>{
   delete mascot.dataset.cue;delete mascot.dataset.cueLeaving;delete mascot.dataset.stickerReady;
   const sticker=$("line-sticker");
   sticker.style.opacity="";
   sticker.removeAttribute("src");
  };
  if(immediate||!mascot.dataset.cue||snapshot?.settings.reducedMotion||matchMedia("(prefers-reduced-motion: reduce)").matches){clear();return;}
  mascot.dataset.cueLeaving="true";
  cueExitTimer=setTimeout(()=>{
   clear();
   mascot.dataset.cueSettling="true";
   cueExitTimer=setTimeout(()=>delete mascot.dataset.cueSettling,145);
  },75);
 }
 function applyStickerCue(cue,durationMs=2700){
  stopReaction();
  stopBlink();
  stopCue(true);
  if(!cue||!snapshot?.settings.easterEggs)return;
  const revision=cueRevision;
  if(cue.startsWith("sticker-")){
   const image=$("line-sticker");
   image.src="../../assets/ui/sticker-reactions/"+cue.slice(8)+".webp";
   image.decode().then(()=>{
    if(revision!==cueRevision||mascot.dataset.cue!==cue)return;
    mascot.dataset.stickerReady="true";
    image.style.opacity="1";
    if(screenCue&&!snapshot.settings.reducedMotion&&!matchMedia("(prefers-reduced-motion: reduce)").matches&&
      !getComputedStyle(image).getPropertyValue("--sticker-duration").trim()){
     image.animate([{translate:"0 0"},{translate:"0 -7px",offset:.42},{translate:"0 0"}],{duration:360,easing:"ease-out"});
    }
   }).catch(()=>{});
  }
  mascot.dataset.cue=cue;
  screenCue=durationMs===0;
  if(durationMs>0)cueTimer=setTimeout(stopCue,durationMs);
 }
 function chooseTalk(){
  talkState=snapshot.persistentState||snapshot.state;
  talkLine=personality.say("idle");
  applyStickerCue(snapshot.dialogueReactions?.[talkLine],2700);
 }
 function nextLine(){
  const prev=talkLine;
  talkState=snapshot.persistentState||snapshot.state;
  const state=mascot.dataset.expression||talkState;
  const key=state==="offline"?"idle":state;
  let candidate=personality.say(key);
  if(candidate===prev&&(snapshot.dialogue?.[key]?.length||snapshot.dialogue?.idle?.length)>1)candidate=personality.say(key);
  talkLine=candidate;
 }
 let lastBurst=-Infinity;
 function effect(symbol,spread,anchor=$("motion")){
  const node=document.createElement("span");
  node.className=symbol==="♥"?"click-heart":"click-star";
  const petRect=anchor.getBoundingClientRect();
  const jitter=(Math.random()-.5)*petRect.width*.065;
  node.style.left=petRect.x+petRect.width*(.5+spread)+jitter+"px";
  node.style.top=petRect.y+petRect.height*(.25+Math.random()*.14)+"px";
  node.style.setProperty("--drift",spread*82+(Math.random()-.5)*17+"px");
  node.style.setProperty("--rise",-35-Math.random()*19+"px");
  if(symbol==="♥")node.textContent=symbol;
  else{
   const image=new Image();
   image.src="../../assets/ui/effects/click-star-candy.png";
   image.alt="";
   node.append(image);
  }
  $("click-effects").append(node);
  setTimeout(()=>node.remove(),1220);
 }
 function affection(){
  const now=performance.now();
  if(now-lastBurst<125)return;
  lastBurst=now;
  effect("♥",-.15);
  setTimeout(()=>effect("♥",.15),50);
  setTimeout(()=>effect("♥",.015),110);
  if(Math.random()<.10)effect("✦",Math.random()<.5?-.19:.19);
 }
 let lastHitRegionsKey="";
 function toRegion(el,kind="rect"){
  if(!el)return null;
  const style=getComputedStyle(el);
  if(style.display==="none"||style.visibility==="hidden"||style.pointerEvents==="none")return null;
  const r=el.getBoundingClientRect();
  if(r.width<=0||r.height<=0)return null;
  return{kind,x:r.left,y:r.top,width:r.width,height:r.height};
 }
 function collectHitRegions(){
  const regions=[];
  const add=(el,kind="rect")=>{const reg=toRegion(el,kind);if(reg)regions.push(reg);};
  add(motion,"rect");
  add(document.querySelector(".widget-tools"),"rect");
  const bubble=$("bubble");
  if(bubble&&!bubble.hidden&&!bubble.inert&&bubble.dataset.open==="true"){
   add(bubble,"ellipse");
   add($("bubble-mini"),"rect");
  }
  const screenBubble=$("screen-bubble");
  if(screenBubble&&!screenBubble.hidden&&!screenBubble.inert)add(screenBubble,"ellipse");
  const updateNote=$("update-note");
  if(updateNote&&!updateNote.hidden&&!updateNote.inert)add(updateNote,"rect");
  return regions;
 }
 function syncHitRegions(force=false){
  if(!api.hitRegions)return;
  const regions=collectHitRegions();
  const key=JSON.stringify(regions.map(r=>[r.kind,Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)]));
  if(!force&&key===lastHitRegionsKey)return;
  lastHitRegionsKey=key;
  api.hitRegions(regions);
 }
 let lastActivatedAt=-Infinity,staleReleaseTimer=0;
 function clearStaleRelease(){clearTimeout(staleReleaseTimer);staleReleaseTimer=0;}
 function activate(){clearStaleRelease();lastActivatedAt=performance.now();manualScan=false;clearTimeout(scanFeedbackTimer);scanFeedbackTimer=null;manualBubble=true;stopCue();stopReaction();stopBlink();if(!$("update-note").hidden)dismissUpdate();affection();spinRefresh();showQuota();}
 function showQuota(){clearTimeout(timeout);temporary=null;closed=false;armBubble();selected="quota";if(!snapshot.settings.bubbleOn||snapshot.settings.bubblePage!=="quota")api.save({bubblePage:"quota",bubbleOn:true});if(!snapshot.settings.manualQuota)api.command("quota-refresh");render();}
 motion.addEventListener("pointerdown",e=>{
  if(e.button!==0)return;
  clearStaleRelease();
  stopCue();stopReaction();stopBlink();
  pointer={id:e.pointerId,x:e.screenX,y:e.screenY,moved:false};
  try{motion.setPointerCapture(e.pointerId);}catch{}
  animatePress(true);void api.pointer({action:"down",point:{x:e.screenX,y:e.screenY}}).catch(()=>{});
  play("press");
 });
 function handlePointerMove(e){
  if(!pointer)return false;
  if(e.pointerId!==undefined&&e.pointerId!==pointer.id)return false;
  if(!(e.buttons&1)){
   if(pointer.moved)release(true);
   else scheduleStaleRelease(35);
   return true;
  }
  clearStaleRelease();
  if(Math.hypot(e.screenX-pointer.x,e.screenY-pointer.y)>8)pointer.moved=true;
  if(pointer.moved)void api.pointer({action:"move",point:{x:e.screenX,y:e.screenY}}).catch(()=>{});
  return true;
 }
 motion.addEventListener("pointermove",e=>{
  if(handlePointerMove(e))return;
  const now=Date.now();hoverCount=now-hoverTime<250?hoverCount+1:1;hoverTime=now;if(hoverCount>16&&now-petAt>12000){hoverCount=0;petAt=now;api.pointer("pet");}
 });
 window.addEventListener("pointermove",e=>{if(pointer)handlePointerMove(e);},true);
 function release(cancel=false){
  clearStaleRelease();
  if(!pointer)return;
  const {moved,id}=pointer;
  pointer=null;
  if(motion.hasPointerCapture(id)){try{motion.releasePointerCapture(id);}catch{}}
  animatePress(false);play("release");
  void api.pointer(cancel?"cancel":"up").catch(()=>{});
  if(!moved&&!cancel){activate();reaction(false,true);}
 }
 function scheduleStaleRelease(delayMs=40){
  if(staleReleaseTimer||!pointer)return;
  staleReleaseTimer=setTimeout(()=>{staleReleaseTimer=0;if(pointer)release(true);},delayMs);
 }
 window.addEventListener("pointerup",e=>{if(e.button===0&&pointer&&e.pointerId===pointer.id)release();},true);
 motion.addEventListener("pointercancel",()=>release(true));
 motion.addEventListener("lostpointercapture",()=>{
  if(!pointer)return;
  if(pointer.moved)release(true);
  else scheduleStaleRelease(80);
 });
 window.addEventListener("blur",()=>release(true));
 document.addEventListener("visibilitychange",()=>{if(document.hidden)release(true);});
 motion.addEventListener("click",e=>{
  if(e.detail&&performance.now()-lastActivatedAt>250){
   clearStaleRelease();
   if(pointer&&!pointer.moved)release(false);
   else{activate();reaction(false,true);}
  }
 });
 motion.addEventListener("keydown",e=>{if(e.key===" "||e.key==="Enter"){e.preventDefault();activate();reaction(false,true);}});
 function updateHit(target,refresh=false){const active=!!target?.closest(".interactive");if(refresh||hit!==active){hit=active;api.hit(active);}}
 window.addEventListener("mousemove",e=>{
  updateHit(document.elementFromPoint(e.clientX,e.clientY));
 });
 api.onCursorHit?.(({x,y})=>{
  syncHitRegions();
  updateHit(document.elementFromPoint(x,y),true);
 });
 api.onPointerReset?.(()=>release(true));
 api.onSyncPointer?.(()=>{if(!pointer)void api.pointer("cancel").catch(()=>{});});
 if(typeof ResizeObserver==="function"){
  const ro=new ResizeObserver(()=>syncHitRegions());
  for(const el of [$("widget"),mascot,motion,$("bubble"),$("screen-bubble"),$("update-note"),document.querySelector(".widget-tools")])if(el)ro.observe(el);
 }
 window.addEventListener("resize",()=>syncHitRegions(true));
 mascot.addEventListener("transitionend",()=>syncHitRegions());
 // Changing native passthrough can synthesize a leave while the cursor is still on the character.
 if(!api.onCursorHit)window.addEventListener("mouseleave",()=>{hit=false;api.hit(false);});
 api.subscribe(data=>{if(snapshot&&(!data.settings.sound||data.settings.soundSet!==snapshot.settings.soundSet||data.settings.volume!==snapshot.settings.volume))stopSound();snapshot=data;if(!personality)return;if(!data.settings.easterEggs){stopCue();stopBlink();}if(!data.settings.easterEggs||!["idle","offline","pressed","release"].includes(data.state)){stopReaction();if(!["idle","warning","offline"].includes(data.state))stopBlink();}render();});
 api.onStep(step=>{if(!closed&&!temporary&&selected!=="quota"&&snapshot?.settings.bubbleOn&&snapshot.settings.turnCostOn&&performance.now()-lastStepNotice>=120000){lastStepNotice=performance.now();message("模型步骤完成",format(step.tokens.total)+" tokens","输入 "+format(step.tokens.input)+" · 输出 "+format(step.tokens.output),snapshot.settings.turnCostDurationMs,"真实本机记录 · 非整轮计费");if(!step.silent)play("release");}});
 api.onQuotaPopup(()=>{
  if(!snapshot?.settings.bubbleOn||pointer||!$("screen-bubble").hidden)return;
  clearTimeout(timeout);temporary=null;manualBubble=false;selected="quota";closed=false;
  render();armBubble();
 });
 function showExpression(kind,durationMs=3200){
  stopCue();stopBlink();mascot.dataset.expression=kind;
  if(kind!=="sweat")nextLine();
  if(selected==="talk")render();
  clearTimeout(eggTimer);
  eggTimer=setTimeout(()=>{delete mascot.dataset.expression;talkState=null;render();},durationMs);
 }
 function reaction(manual=false,clicked=false){if(!snapshot||!personality)return;const kind=personality.reaction({enabled:snapshot.settings.easterEggs,hidden:document.hidden||closed||!snapshot.settings.bubbleOn,busy:!!temporary||!!pointer||(!manual&&!!mascot.dataset.cue)||(clicked&&!!mascot.dataset.expression),state:clicked?snapshot.persistentState:snapshot.state},manual,clicked);if(!kind)return;showExpression(kind,3200);}
 function runAmbient(){
  if(!snapshot||!personality)return;
  const pick=personality.ambientCue({enabled:snapshot.settings.easterEggs,hidden:document.hidden,busy:!!temporary||!!pointer||!!mascot.dataset.cue||!!mascot.dataset.expression||screenCue,state:snapshot.state});
  if(!pick)return;
  if(pick==="sweat")showExpression(pick,1200);
  else applyStickerCue(pick,2800);
 }
 function scheduleBlink(){
  clearTimeout(blinkTimer);
  blinkTimer=setTimeout(()=>{
   if(!document.hidden&&snapshot&&!snapshot.settings.reducedMotion&&!pointer&&!mascot.dataset.cue&&!mascot.dataset.expression&&["idle","warning","offline"].includes(snapshot.state)){
    mascot.dataset.blink="true";
    clearTimeout(blinkFrameTimer);
    blinkFrameTimer=setTimeout(()=>{delete mascot.dataset.blink;},170);
   }
   scheduleBlink();
  },4200+Math.round(Math.random()*4200));
 }
 api.onReaction(()=>reaction(true));const ambient=setInterval(()=>{runAmbient();if(!closed&&selected==="quota")render();},25000);
 snapshot=await api.get();personality=new window.StarPersonality(snapshot.dialogue,Math.random,Date.now,snapshot.dialogueReactions);selected=snapshot.settings.bubblePage;render();syncHitRegions(true);scheduleBlink();
 window.addEventListener("beforeunload",()=>{clearTimeout(timeout);clearTimeout(autoHide);clearTimeout(hideAnimation);clearTimeout(eggTimer);clearTimeout(cueTimer);clearTimeout(blinkTimer);clearTimeout(blinkFrameTimer);clearInterval(ambient);clearTimeout(screenTimer);for(const slot of quotaTweens.values()){cancelAnimationFrame(slot.raf);clearTimeout(slot.deltaTimer);}stopSound();});
})();

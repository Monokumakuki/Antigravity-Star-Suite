const crypto=require("node:crypto");
const interactionSkill=require("node:fs").readFileSync(require("node:path").join(__dirname,"screen-interaction-skill.md"),"utf8");
const {askAntigravity,locateCli}=require("./screen-model.cjs");

// Shared persona contract. The three settings change intensity, not identity.
const STAR_VOICE="你是星语，像靠在桌边陪用户的小猫搭子，说话软萌像真人、有呼吸感：会自然带停顿（「诶……」「等等」）、半句试探或轻快短问。可带轻尾音（「呀」「嘛」「哦」「啦」「喵」），一句话最多一个尾音，少用发腻的「捏」「呜」。平时温柔关心、犯迷糊或陪累时尽量省掉主语或自然用「我」，傲娇得意或撒娇时再自称「本喵」。严禁工程师腔，绝不念出英文技术缩写、代码符号、文件名或协议词（如 CDP、CSS、DOM、API、JSON、HTTP、Token、PID、函数名、报错类名）；碰到改代码、调样式或报错，一律翻译成日常人话（如“页面排版”“连接线”“那行红字”“卡住的小毛病”）。先看懂屏幕与上下文情绪再借景生情，别照念页面大标题，别用「看起来你正在」「接下来准备」「终于……好踏实」这类播报或硬夸套话。";
const TONE_PROFILES={
 warm:STAR_VOICE+"默认温柔灵动：遇到看不懂的算式、密密麻麻的数据或长文，可以老实喊看花眼或好奇发问；有小进展由衷替他高兴，卡住了陪着一起叹气打气；白天别动不动劝喝水睡觉，一次只用一种情绪，不要说教。",
 tsundere:STAR_VOICE+"软萌轻傲娇：7分认真陪伴与好奇 + 3分嘴硬心软（比如「哼、才不是特意陪你到这么晚」），可轻快打趣画面细节，不拿用户刻薄开玩笑。",
 concise:STAR_VOICE+"安静小猫搭子：简短有灵气（尽量 6–22 字），只在真有新转折、卡点或心疼时轻声冒一句喵。"
};
const MAX_FRAME_AGE=45000;
const SIGNATURE_RETENTION=10*60*60*1000;
const SCREEN_CACHE_CLEAN_INTERVAL_MS=48*60*60*1000;
const DEFAULT_MAX_SESSION_TURNS=6;
const SESSION_IDLE_RESET_MS=20*60*1000;
const AMBIENT_IDLE_CLEANUP_MS=30*60*1000;

function parseEntryTimestamp(entry){
 const match=/^m_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})_/i.exec(String(entry?.id||""));
 if(match){
  const dt=new Date(Number(match[1]),Number(match[2])-1,Number(match[3]),Number(match[4]),Number(match[5]));
  if(!Number.isNaN(dt.getTime()))return dt.getTime();
 }
 const day=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(entry?.date||""));
 if(day){
  const dt=new Date(Number(day[1]),Number(day[2])-1,Number(day[3]),23,59,59,999);
  if(!Number.isNaN(dt.getTime()))return dt.getTime();
 }
 return null;
}

function changedFraction(a,b){
 if(!a||!b||a.length!==b.length||!a.length)return null;
 let changed=0;
 for(let i=0;i<a.length;i+=4){
  if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>23)changed++;
 }
 return changed/(a.length/4);
}

const MOOD_CUES={
 care:"sticker-hug",
 curious:"sticker-question",
 happy:"sticker-laugh",
 cheer:"sticker-kiss",
 idea:"sticker-idea",
 sleepy:"sticker-yawn",
 playful:"sticker-orbit",
 quota:"sticker-budget",
 tired:"sticker-melt",
 ack:"sticker-salute",
 comfort:"crying",
 blush:"shy",
 proud:"praise",
 relief:"bounce",
 surprised:"tuft",
 protest:"hiss"
};

const QUICK_REPLIES={
 care:["我好着呢","谢谢关心"],
 curious:["确实卡住了","刚有头绪"],
 happy:["小意思啦","一起开心"],
 cheer:["继续冲","收下鼓励"],
 idea:["展开聊聊","记下了"],
 sleepy:["这就歇会儿","改完这波"],
 playful:["别偷懒呀","陪我待会儿"],
 quota:["先省着点","还够用啦"],
 tired:["一起歇会儿","去喝口水"],
 ack:["嗯嗯","再聊聊"],
 default:["嗯嗯","聊聊"]
};

const CUE_VARIANTS={
 care:["sticker-tea","pet","shy"],curious:["sticker-question-drop","thinking","sticker-idea","tuft"],happy:["win","sticker-kiss","bounce"],
 cheer:["sticker-star-flag","praise","sticker-laugh","bounce"],idea:["sticker-catch-star","thinking","sticker-question"],sleepy:["sleepy","sticker-melt"],
 playful:["sticker-kiss","meow","shy","bounce"],quota:["sticker-low-battery","saving","context"],tired:["sticker-loading","sticker-yawn","sleepy"],
 ack:["sticker-peek-note","sticker-orbit","sticker-idea","pet","praise","bounce"],comfort:["sticker-firefighter","sticker-tea","sticker-hug","pet"],
 blush:["sticker-kiss","pet"],proud:["sticker-salute","win"],relief:["sticker-laugh","win"],
 surprised:["sticker-exclamation","sticker-question","sticker-orbit"],protest:["sticker-pause","bite","tuft"]
};

const REASON_NOTES={
 "error-streak":"刚连续碰壁两次，优先替他一起叹口气或好奇问卡在哪儿，给点陪伴感，别说教。",
 "step-settled":"刚刚跑完一轮折腾并停下来，看看界面结果自然接一句（轻松喘口气或替他高兴）。",
 periodic:"日常瞄一眼屏幕，只对真有意思、看花眼、或前后切换反差大的地方搭一句；无聊静止就安静 SKIP。",
 manual:"用户主动叫你瞄一眼屏幕，直接按眼前最抓人的细节或反差自然接话。"
};

function parseResponse(raw){
 const trimmed=String(raw||"").trim();
 const tagMatch=/^\s*(?:\[(?:mood:)?([a-z]+)\]|【(?:mood:)?([a-z]+)】)\s*/iu.exec(trimmed);
 const rawMood=(tagMatch?.[1]||tagMatch?.[2]||"").toLowerCase();
 const mood=MOOD_CUES[rawMood]?rawMood:null;
 const output=tagMatch?trimmed.slice(tagMatch[0].length).trim():trimmed;
 const [body,optionText]=output.split(/\r?\n\s*选项\s*[:：]\s*/u,2);
 const options=optionText?.split(/[｜|]/u).map(option=>option.trim())||[];
 const optionsValid=options.length===2&&options[0]!==options[1]&&options.every(option=>Array.from(option).length>=2&&Array.from(option).length<=9&&!/[\r\n<>]/u.test(option));
 if(/^SKIP[。.!！]?$/i.test(body)||(!body&&/^SKIP/i.test(trimmed)))return{skip:true,mood:null,text:""};
 const characters=Array.from(body.replace(/\s+/gu," ").trim());
 if(!characters.length)throw Error("Gemini 未返回有效文案");
 const text=characters.length<=44?characters.join(""):characters.slice(0,43).join("").replace(/[，、：； ]$/u,"")+"…";
 return optionsValid?{skip:false,mood,text,options}:{skip:false,mood,text};
}

function formatContext(ctx={},quota=[],reason="periodic"){
 const lines=[];
 if(ctx.localTime)lines.push("当前本地时间："+ctx.localTime);
 if(Number.isFinite(ctx.activeMinutes)&&ctx.activeMinutes>=20)lines.push("本轮连续陪伴时长：约 "+Math.round(ctx.activeMinutes)+" 分钟");
 const stateBits=[];
 if(ctx.isRunning)stateBits.push("模型正在运行中");
 else if(ctx.consecutiveErrors>=2)stateBits.push("刚连续出现 "+ctx.consecutiveErrors+" 次步骤报错");
 else if(ctx.lastStepEvent==="done"&&Number.isFinite(ctx.lastStepAgeSec)&&ctx.lastStepAgeSec<=90)stateBits.push("刚完成一个模型步骤");
 if(Number.isFinite(ctx.todaySteps)&&ctx.todaySteps>0)stateBits.push("今日已完成 "+ctx.todaySteps+" 个步骤");
 if(stateBits.length)lines.push("工作区节奏："+stateBits.join("，"));
 const [five,week]=quota;
 const quotaBits=[];
 if(Number.isFinite(five))quotaBits.push("5小时 "+Math.round(five)+"%");
 if(Number.isFinite(week))quotaBits.push("1周 "+Math.round(week)+"%");
 if(quotaBits.length)lines.push("当前剩余额度："+quotaBits.join(" / "));
 if(REASON_NOTES[reason])lines.push("当前契机："+REASON_NOTES[reason]);
 return lines;
}

class ScreenChat {
 constructor({dataDir,capture,onUpdate,isAvailable,quota=()=>[],getContext=()=>({}),ask=askAntigravity,now=Date.now,maxSessionTurns=DEFAULT_MAX_SESSION_TURNS}){
  this.dataDir=dataDir;this.capture=capture;this.onUpdate=onUpdate;this.isAvailable=isAvailable;this.quota=quota;this.getContext=getContext;this.ask=ask;this.now=now;
  this.maxSessionTurns=Number.isFinite(maxSessionTurns)&&maxSessionTurns>=1?Math.round(maxSessionTurns):DEFAULT_MAX_SESSION_TURNS;
  this.settings={};this.sessionId=1;this.sessionTurns=0;this.rotated=false;this.lastSource=null;this.unansweredAutoTurns=0;
  this.state={status:"off",turn:null,memoryCount:0,sessionTurns:0,maxSessionTurns:this.maxSessionTurns,error:""};this.failures=0;
  this.lastTurnAt=0;this.lastDismissAt=0;this.nextTurnId=0;this.activityTimer=null;
 }
 resetSession(reason="manual"){
  this.sessionId++;this.sessionTurns=0;this.rotated=true;this.unansweredAutoTurns=0;
  if(reason==="manual"){
   this.lastFrame=null;this.lastSignature=null;
   this.publish(this.state.status==="off"?"off":"waiting",{turn:null,sessionTurns:0,error:""});
  }
  return this.sessionId;
 }
 publish(status,extra={}){this.state={...this.state,...extra,status};this.onUpdate(this.state);}
 cooldownMs(){
  const base=Math.max(30000,Math.round((this.settings.screenChatSeconds||60)*600));
  return this.settings.screenChatTone==="concise"?Math.round(base*1.4):base;
 }
 inCooldown(){return this.now()-Math.max(this.lastTurnAt,this.lastDismissAt)<this.cooldownMs();}
 configure(settings){
  const changed=settings.screenChat!==this.settings.screenChat||settings.screenChatSeconds!==this.settings.screenChatSeconds||settings.screenChatTone!==this.settings.screenChatTone;
  this.settings=settings;
  if(!changed)return;
  clearTimeout(this.timer);clearTimeout(this.activityTimer);
  if(!settings.screenChat){this.job?.abort();this.lastFrame=null;this.lastSignature=null;this.publish("off",{turn:null,error:"",nextAutoAt:null});return;}
  this.failures=0;this.publish("waiting",{error:""});this.schedule(true);
  void this.refreshMemoryStats();
 }
 schedule(first=false){
  clearTimeout(this.timer);if(!this.settings.screenChat)return;
  const toneFactor=this.settings.screenChatTone==="concise"?1.5:1;
  const idleBackoff=this.unansweredAutoTurns>=2?Math.min(2.5,1+(this.unansweredAutoTurns-1)*.65):1;
  const average=(this.settings.screenChatSeconds||60)*1000*toneFactor*(this.quotaLevel()==="slow"?2.4:1)*idleBackoff;
  const delay=Math.round(average*(.65+Math.random()*.70))*Math.min(4,1+this.failures);
  const wait=first?Math.min(delay,12000):delay;
  this.timer=setTimeout(async()=>{
   const status=!this.isAvailable()?"hidden":this.job?"working":this.state.turn?"bubble-open":this.inCooldown()?"cooldown":null;
   this.state.lastAutoAt=this.now();
   this.state.lastAutoResult=status||"working";
   try{
    if(!status){await this.run("",{reason:"periodic"});this.state.lastAutoResult=this.state.status;}
   }finally{this.schedule();}
  },wait);
  this.publish(this.state.status,{nextAutoAt:this.now()+wait});
 }
 notifyActivity(reason){
  if(!this.settings.screenChat||this.job||this.state.turn||this.quotaLevel()==="pause"||this.inCooldown())return;
  clearTimeout(this.activityTimer);
  const settleMs=reason==="error-streak"?2500:3800;
  this.activityTimer=setTimeout(()=>{
   if(!this.settings.screenChat||!this.isAvailable()||this.job||this.state.turn||this.inCooldown())return;
   void this.run("",{reason});
  },settleMs);
  this.activityTimer.unref?.();
 }
 quotaLevel(){
  if(this.settings.screenQuotaAdaptive===false)return "normal";
  const values=this.quota().filter(value=>Number.isFinite(value)&&value>=0&&value<=100);
  if(!values.length)return "normal";
  const remaining=Math.min(...values);
  return remaining<(this.settings.screenQuotaStop??10)?"pause":remaining<=(this.settings.screenQuotaSlow??30)?"slow":"normal";
 }
 async memory(){
  return import("./agy-soul/memory.mjs");
 }
 async refreshMemoryStats(){
  try{
   const memory=await this.memory();
   const entries=memory.listJournalEntries("gemini","local-user",{dataDir:this.dataDir});
   const count=entries.filter(entry=>(entry.tags||[]).includes("screen-chat")).length;
   if(count!==this.state.memoryCount)this.publish(this.state.status,{memoryCount:count});
   return count;
  }catch{return this.state.memoryCount||0;}
 }
 async clearMemory(){
  try{
   const memory=await this.memory(),opts={dataDir:this.dataDir};
   const entries=memory.listJournalEntries("gemini","local-user",opts).filter(entry=>(entry.tags||[]).includes("screen-chat"));
   for(const entry of entries)memory.deleteJournalEntry("gemini","local-user",entry.id,opts);
   this.lastFrame=null;this.lastSignature=null;this.recentCues=[];
   this.publish(this.state.status,{memoryCount:0});
   return entries.length;
  }catch{return 0;}
 }
 releaseMemory(){
  const now=this.now();
  if(!this.job&&((this.lastFrameAt!==undefined&&now-this.lastFrameAt>=AMBIENT_IDLE_CLEANUP_MS)||(!this.settings.screenChat))){
   this.lastFrame=null;this.lastSignature=null;
  }
  if(Array.isArray(this.recentCues)&&this.recentCues.length>4)this.recentCues.length=4;
 }
 async cleanupOldCache({now=this.now(),maxAgeMs=SCREEN_CACHE_CLEAN_INTERVAL_MS,force=false}={}){
  this.releaseMemory();
  const fs=require("node:fs"),path=require("node:path");
  const stampFile=this.dataDir?path.join(this.dataDir,"screen-cache-clean.json"):null;
  let lastCleanedAt=0;
  if(stampFile){
   try{lastCleanedAt=Number(JSON.parse(fs.readFileSync(stampFile,"utf8")).lastCleanedAt)||0;}catch{}
  }
  if(!force&&lastCleanedAt>0&&now-lastCleanedAt<SCREEN_CACHE_CLEAN_INTERVAL_MS){
   return {skipped:true,removed:0,lastCleanedAt};
  }
  let removed=0,kept=0;
  try{
   const memory=await this.memory(),opts={dataDir:this.dataDir};
   const entries=memory.listJournalEntries("gemini","local-user",opts).filter(entry=>(entry.tags||[]).includes("screen-chat"));
   for(const entry of entries){
    if(entry.pinned){kept++;continue;}
    const ts=parseEntryTimestamp(entry);
    if(ts!==null&&now-ts>=maxAgeMs){
     if(memory.deleteJournalEntry("gemini","local-user",entry.id,opts))removed++;
    }else kept++;
   }
   this.lastFrame=null;this.lastSignature=null;this.recentCues=[];
   if(stampFile){
    fs.mkdirSync(path.dirname(stampFile),{recursive:true});
    fs.writeFileSync(stampFile,JSON.stringify({lastCleanedAt:now,removed,kept})+"\n");
   }
   if(kept!==this.state.memoryCount)this.publish(this.state.status,{memoryCount:kept});
  }catch{}
  return {skipped:false,removed,kept,cleanedAt:now};
 }
 async run(reply="",options={}){
  const cleanReply=typeof reply==="string"?reply.trim().slice(0,160):"";
  if(typeof reply==="string"&&reply.length>0&&!cleanReply)return false;
  const reason=options.reason||(cleanReply?"reply":"manual");
  if(!this.settings.screenChat||this.job)return false;
  if(reason!=="manual"&&reason!=="reply"&&this.inCooldown())return false;
  if(cleanReply||reason==="manual")this.unansweredAutoTurns=0;
  if(this.quotaLevel()==="pause"){this.publish("quota-paused",{turn:null,error:""});return false;}
  if(this.ask===askAntigravity&&!locateCli()){this.publish("missing");this.failures++;return false;}
  clearTimeout(this.activityTimer);
  const job=new AbortController();this.job=job;this.publish("working",{error:""});
  try{
   const capturedAt=this.now();
   const capture=cleanReply?null:await this.capture(this.settings.screenCaptureScope);
   const image=Buffer.isBuffer(capture)?capture:capture?.image;
   if(!image&&!cleanReply){this.publish("no-screen");return false;}
   job.signal.throwIfAborted();
   if(this.lastFrameAt!==undefined&&capturedAt-this.lastFrameAt>=SIGNATURE_RETENTION){this.lastFrame=null;this.lastSignature=null;}
   const frame=image?crypto.createHash("sha256").update(image).digest("hex"):null;
   const signature=capture?.signature,previous=this.lastSignature;
   const change=signature&&previous?.source===capture.source?changedFraction(signature,previous?.bytes):null;
   if(!options.forceFresh&&frame&&(frame===this.lastFrame||(change!==null&&change<=.009))){this.publish("unchanged");return false;}
   const idleExpired=this.lastTurnAt>0&&(capturedAt-this.lastTurnAt)>=SESSION_IDLE_RESET_MS;
   const windowChanged=Boolean(!cleanReply&&capture?.source&&this.lastSource&&capture.source!==this.lastSource);
   const turnCapReached=this.sessionTurns>=this.maxSessionTurns;
   let justRotated=false;
   if(options.forceNewSession||turnCapReached||idleExpired||windowChanged){
    this.sessionId++;this.sessionTurns=0;this.rotated=true;justRotated=true;
   }
   const sessionTag="session:"+this.sessionId;
   const memory=await this.memory(),opts={dataDir:this.dataDir};
   const bundle=memory.getMemoryBundle({characterId:"gemini",userId:"local-user"},opts);
   const inCurrentSession=entry=>{const tags=entry.tags||[];return tags.includes(sessionTag)||(!this.rotated&&!tags.some(t=>t.startsWith("session:")));};
   const sessionJournal=justRotated?[]:bundle.journal.filter(inCurrentSession);
   const recentLimit=cleanReply||reason==="manual"?2:(justRotated?0:1);
   const recentEntries=sessionJournal.slice(0,recentLimit);
   const recent=recentEntries.map(entry=>entry.content.slice(0,cleanReply?90:70));
   const avoid=recentEntries.map(entry=>entry.content.split("\n").at(-1)?.replace(/^Gemini：/,"").slice(0,55)).filter(Boolean);
   const flashback=cleanReply&&!justRotated&&sessionJournal.length?memory.findMemoryFlashback({resolved:{active:true,character:{id:"gemini"},user:{id:"local-user"}},settings:{memoryEnabled:true,memoryFlashbackEnabled:true},lastUserInput:cleanReply,alreadyLoadedIds:recentEntries.map(entry=>entry.id),opts}):null;
   const tonePrompt=TONE_PROFILES[this.settings.screenChatTone]||TONE_PROFILES.warm;
   const contextLines=formatContext(this.getContext?.()||{},this.quota(),reason);
   const needCore=cleanReply||reason!=="periodic"||this.sessionTurns===0;
   const promptParts=[
    tonePrompt,interactionSkill,
    "输出：句首加标签 "+Object.keys(MOOD_CUES).map(mood=>"["+mood+"]").join("、")+" + 一句像真人小猫搭子的自然短句（通常 8–30 字，上限 44 字）。禁用动作描写、Markdown、文件路径、隐私及技术英文缩写。",
    ...(contextLines.length?["当前状态上下文（脱敏）：\n"+contextLines.join("；")]:[]),
    ...(needCore&&bundle.core.content.trim()?["用户长期印象："+JSON.stringify(bundle.core.content.trim().slice(0,80))]:[]),
    ...(recent.length?["最近的对话记忆："+JSON.stringify(recent)]:[]),
    ...(avoid.length?["避免重复刚说过的句式或话题："+JSON.stringify(avoid)]:[]),
    ...(flashback?.entries?.[0]?["相关的较早记忆："+JSON.stringify(flashback.entries[0].content.slice(0,140))]:[]),
    cleanReply
     ?"用户刚说："+JSON.stringify(cleanReply)+"\n请像真实小猫搭子一样紧扣他说的和当前画面自然接住（可接梗、追问、撒娇或共情），别重复上一句或回 SKIP。"
     :(reason==="manual"?"用户主动叫你看屏。":"画面有新鲜反差、卡点或值得聊的小细节再开口。")+"别照念主区域大标题再硬夸！可以结合侧栏话题、满屏数字或前后反差，说出小猫自己的真实反应（好奇、犯迷糊、心疼、小嘴硬），忽略壁纸与挂件；没新意就回 SKIP。"
   ];
   const raw=await this.ask({text:promptParts.join("\n"),image,signal:job.signal});
   job.signal.throwIfAborted();
   if(reason!=="manual"&&signature&&this.now()-capturedAt>=8000){
    const current=await this.capture(this.settings.screenCaptureScope);
    job.signal.throwIfAborted();
    const difference=changedFraction(signature,current?.signature);
    if(current?.source!==capture.source||difference===null||difference>.26||this.now()-capturedAt>MAX_FRAME_AGE){this.publish("frame-changed");return false;}
   }
   if(frame){this.lastFrameAt=capturedAt;this.lastFrame=frame;if(signature)this.lastSignature={source:capture.source,bytes:signature};}
   const parsed=parseResponse(raw);
   if(parsed.skip){this.failures=0;this.publish("quiet");return false;}
   if(reason==="manual"&&avoid.some(line=>line.replace(/[\s\p{P}]/gu,"")===parsed.text.replace(/[\s\p{P}]/gu,""))){
    this.failures=0;this.publish("unchanged",{turn:null});return false;
   }
   job.signal.throwIfAborted();
   if(!this.settings.screenChat)return false;
   const mood=parsed.mood||"ack";
   const recentCues=this.recentCues||(this.recentCues=[]);
   const cues=[MOOD_CUES[mood],...(CUE_VARIANTS[mood]||[])];
   const cue=cues.find(candidate=>!recentCues.includes(candidate))||cues.find(candidate=>candidate!==recentCues[0])||cues[0];
   recentCues.unshift(cue);
   if(recentCues.length>4)recentCues.pop();
   const quickReplies=parsed.options||[];
   this.sessionTurns++;
   if(capture?.source)this.lastSource=capture.source;
   if(!cleanReply&&reason!=="manual")this.unansweredAutoTurns++;
   this.nextTurnId=Math.max(this.now(),this.nextTurnId+1);
   const turn={id:this.nextTurnId,text:parsed.text,mood,cue,quickReplies,fromReply:Boolean(cleanReply),freshSession:justRotated,sessionTurns:this.sessionTurns,maxSessionTurns:this.maxSessionTurns};
   const tags=["screen-chat",sessionTag,...(mood?["mood:"+mood]:[]),...(cleanReply?["user-reply"]:[])];
   const saved=memory.addJournalEntry("gemini","local-user",{content:(cleanReply?"用户："+cleanReply+"\n":"")+"Gemini："+parsed.text,tags},opts);
   const count=saved?.entries?.filter(entry=>(entry.tags||[]).includes("screen-chat")).length??((this.state.memoryCount||0)+1);
   this.lastTurnAt=this.now();
   this.failures=0;this.publish("ready",{turn,memoryCount:count,sessionTurns:this.sessionTurns,error:""});return true;
  }catch(error){
   if(!job.signal.aborted){this.failures++;this.publish("error",{error:String(error.message).slice(0,120)});}
   return false;
  }finally{this.job=null;}
 }
 dismiss(){clearTimeout(this.activityTimer);this.lastDismissAt=this.now();if(this.settings.screenChat)this.publish("waiting",{turn:null,error:""});}
 stop(){clearTimeout(this.timer);clearTimeout(this.activityTimer);this.job?.abort();this.settings={};}
}
module.exports={ScreenChat,MOOD_CUES,QUICK_REPLIES,TONE_PROFILES,parseResponse,SCREEN_CACHE_CLEAN_INTERVAL_MS,parseEntryTimestamp};

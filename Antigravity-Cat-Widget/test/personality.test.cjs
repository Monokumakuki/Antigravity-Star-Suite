const test=require('node:test'),assert=require('node:assert/strict');
const {Personality}=require('../src/renderer/personality.js');
const {hostPlacement,ForegroundMonitor}=require('../src/domain/host-visibility.cjs');
test('native heartbeat stays live while stationary and stale helper is replaced',async()=>{
 const monitor=new ForegroundMonitor();try{
  const next=()=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('heartbeat timeout')),3500);monitor.once('change',s=>{clearTimeout(timer);resolve(s);});});
  let waiting=next();monitor.start();await waiting;
  const child=monitor.child;await next();assert.equal(monitor.child,child);
  monitor.lastReport=Date.now()-6000;waiting=next();monitor.start();await waiting;assert.notEqual(monitor.child,child);
 }finally{monitor.stop();}
});
test('click reactions have a 15 percent chance without ambient startup or three-minute lockout',()=>{
 const c={enabled:true,hidden:false,busy:false,state:'idle'};let hits=0;
 for(let i=0;i<100;i++){const p=new Personality({},()=>i/100,()=>0);if(p.reaction(c,false,true))hits++;}
 assert.equal(hits,15);
 const p=new Personality({},()=>0,()=>0);assert.equal(p.reaction(c,false,true),'proud');assert.equal(p.reaction(c,false,true),'proud');
 assert.equal(p.reaction({...c,busy:true},false,true),null);
});
test('both bottom corners attract within 120 DIP without snapping distant positions',()=>{
 const {snapToEdges}=require('../src/domain/host-visibility.cjs');const area={x:100,y:50,width:1200,height:900};
 assert.deepEqual(snapToEdges(area,220,524,220,306),{visualX:100,y:426});
 assert.deepEqual(snapToEdges(area,220,524,960,306),{visualX:1080,y:426});
 assert.deepEqual(snapToEdges(area,220,524,950,296),{visualX:950,y:296});
});
test('Chinese quips do not repeat; rare reactions respect cooldown, busy and hidden states',()=>{
 let now=0;const p=new Personality({idle:['甲','乙']},()=>0,()=>now);
 assert.equal(p.say('idle'),'甲');assert.equal(p.say('idle'),'乙');
 const c={enabled:true,hidden:false,busy:false,state:'idle'};
 assert.equal(p.reaction(c),null);now=60000;assert.equal(p.reaction(c),'proud');assert.equal(p.reaction(c),null);
 for(const patch of [{busy:true},{hidden:true},{enabled:false},{state:'thinking'},{state:'warning'}])assert.equal(p.reaction({...c,...patch},true),null);
 now=240000;assert.equal(p.reaction(c),'proud');
});
test('host placement fits negative-coordinate workspaces and hides small or inactive hosts',()=>{
 for(const scale of [140,220,360]){const area={x:-1200,y:20,width:1100,height:800},p=hostPlacement({kind:'host',bounds:area},scale);assert(p);assert(p.bounds.x>=area.x&&p.bounds.y>=area.y);assert(p.bounds.x+p.bounds.width<=area.x+area.width);assert(p.bounds.y+p.bounds.height<=area.y+area.height);}
 assert.equal(hostPlacement({kind:'other',bounds:null},220),null);
 assert.equal(hostPlacement({kind:'host',bounds:{x:0,y:0,width:350,height:400}},220),null);
});
test('native foreground helper returns bounded metadata without interacting with windows',async()=>{
 const monitor=new ForegroundMonitor();try{const state=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('helper timeout')),5000);monitor.once('change',s=>{clearTimeout(timer);resolve(s);});monitor.start();});assert(['host','self','other','unknown'].includes(state.kind));}finally{monitor.stop();}
});

test('five-hour and weekly manual quotas persist independently; the approved 26 quips are available',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{SettingsManager}=require('../src/domain/settings.cjs');
 const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'gemini-windows-')),'settings.json'),s=new SettingsManager(file);
 s.update({manualQuota:true,manualPercent:0,manualWeeklyPercent:68});const restored=new SettingsManager(file);
 assert.equal(restored.get('manualPercent'),0);assert.equal(restored.get('manualWeeklyPercent'),68);
 s.update({manualWeeklyPercent:101});assert.equal(s.get('manualWeeklyPercent'),100);assert.equal(s.get('manualPercent'),0);
 const lines=require('../assets/dialogue/zh-CN.json').lines.idle;assert.equal(lines.length,26);assert.equal(new Set(lines).size,lines.length);
});

test('native quota cache reads Gemini windows only, preserves zero and rejects invalid fractions',()=>{
 const vm=require('node:vm'),{readHostQuota}=require('../src/adapters/host-quota.cjs');
 const result=vm.runInNewContext('('+readHostQuota.toString()+')()',{pY:[{displayName:'Other',buckets:[{bucketId:'gemini-5h',remaining:{case:'remainingFraction',value:1}}]},{displayName:'Gemini Models',buckets:[{bucketId:'gemini-5h',remaining:{case:'remainingFraction',value:0}},{bucketId:'gemini-weekly',remaining:{case:'remainingFraction',value:.68}}]}],jFb:1000});
 assert.equal(result.fiveHour,0);assert.equal(result.weekly,68);assert.equal(result.fetchedAt,1000);
 const missing=vm.runInNewContext('('+readHostQuota.toString()+')()');assert.equal(missing.fiveHour,null);
});

test('Desktop Models quota cache is read without calling services',()=>{
 const vm=require('node:vm'),{readHostQuota}=require('../src/adapters/host-quota.cjs');
 const groups=[{displayName:'Gemini Models',buckets:[{bucketId:'gemini-5h',remaining:{case:'remainingFraction',value:.42}},{bucketId:'gemini-weekly',remaining:{case:'remainingFraction',value:0}}]}];
 const el={};el['__reactFiber'+String.fromCharCode(36)+'test']={memoizedState:{memoizedState:groups,next:null},return:null};
 const sample=vm.runInNewContext('('+readHostQuota.toString()+')()',{document:{querySelectorAll:()=>[el]}});
 assert.equal(sample.fiveHour,42);assert.equal(sample.weekly,0);assert.equal(sample.fetchedAt,null);assert.equal(sample.cacheAvailable,true);
});

test('visual drag reaches host corners continuously and survives reflow without a release jump',()=>{
 const {characterPlacement,hostPlacement}=require('../src/domain/host-visibility.cjs');
 const area={x:100,y:50,width:1200,height:800},size=220,dim={width:require("../src/domain/host-visibility.cjs").widgetWidth(size),height:524};
 let previous=null;
 for(let left=area.x;left<=area.x+area.width-size;left+=10){
  const p=characterPlacement(area,size,dim,left,area.y+area.height-dim.height);
  assert.equal(p.bounds.x+(dim.width-size)/2+p.artShift,left);
  if(previous!==null)assert.equal(p.visualX-previous,10);previous=p.visualX;
  const restored=hostPlacement({kind:'host',bounds:area},size,area.x+area.width-p.visualX-size,0);
  assert.equal(restored.visualX,p.visualX);assert.equal(restored.artShift,p.artShift);
 }
 const right=characterPlacement(area,size,dim,99999,99999);assert.equal(right.visualX+size,area.x+area.width);assert.equal(right.bounds.y+dim.height,area.y+area.height);
});

test('explicit host docking stays at the same side after resizing',()=>{
 for(const side of ['left','right'])for(const width of [700,1100]){
 const area={x:30,y:50,width,height:800},p=hostPlacement({kind:'host',bounds:area},220,400,0,side);
 assert.equal(side==='left'?p.visualX:p.visualX+p.scale,side==='left'?area.x:area.x+area.width);
 }
});

test('screen chat saves successful turns in agy-soul and never captures on replies or while disabled',async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const {ScreenChat}=require('../src/domain/screen-chat.cjs');
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'star-screen-memory-'));
 let captures=0,asks=0;
 const chat=new ScreenChat({dataDir,capture:async()=>{captures++;return Buffer.from('image');},isAvailable:()=>true,onUpdate:()=>{},ask:async({image})=>{asks++;return image?'开场':'接话';}});
 try{
  assert.equal(await chat.run(),false);
  chat.configure({screenChat:true,screenChatSeconds:30});
  assert.equal(await chat.run(),true);
  assert.equal(await chat.run('用户回应'),true);
  assert.equal(captures,1);
  chat.dismiss();
  assert.equal(await chat.run(),false);
  assert.equal(asks,2);
  const memory=await chat.memory();
  const entries=memory.listJournalEntries('gemini','local-user',{dataDir});
  assert.equal(entries.length,2);
  assert.match(entries[0].content,/用户回应/);
 }finally{chat.stop();fs.rmSync(dataDir,{recursive:true,force:true});}
});

test('screen chat supports tone settings, mood tags, sanitized context, flashback, cooldown and clearing',async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const {SettingsManager}=require('../src/domain/settings.cjs');
 const {ScreenChat,parseResponse}=require('../src/domain/screen-chat.cjs');
 const settingsFile=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'star-tone-')),'settings.json');
 const settings=new SettingsManager(settingsFile);
 assert.equal(settings.get('screenChatTone'),'warm');
 settings.update({screenChatTone:'tsundere',screenChatSeconds:240});
 assert.equal(new SettingsManager(settingsFile).get('screenChatTone'),'tsundere');
 assert.equal(new SettingsManager(settingsFile).get('screenChatSeconds'),240);
 settings.update({screenChatTone:'invalid',screenChatSeconds:999});
 assert.equal(settings.get('screenChatTone'),'warm');
 assert.equal(settings.get('screenChatSeconds'),300);

 assert.deepEqual(parseResponse('[curious] 是异步竞态吗？'),{skip:false,mood:'curious',text:'是异步竞态吗？'});
 assert.deepEqual(parseResponse('【mood:idea】 可以先试着加个日志'),{skip:false,mood:'idea',text:'可以先试着加个日志'});
 assert.deepEqual(parseResponse('[care] SKIP'),{skip:true,mood:null,text:''});
 const longText='一二三四五六七八九十'.repeat(5);
 assert.equal(Array.from(parseResponse('[happy] '+longText).text).length,44);

 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'star-screen-ctx-'));
 let clock=100000,frame=0,prompts=[];
 const chat=new ScreenChat({
  dataDir,
  now:()=>clock,
  capture:async()=>Buffer.from('frame-'+(++frame)),
  isAvailable:()=>true,
  quota:()=>[28,82],
  getContext:()=>({localTime:'23:15（夜深了）',hour:23,activeMinutes:45,todaySteps:6,consecutiveErrors:2,lastStepEvent:'error',lastStepAgeSec:12}),
  onUpdate:()=>{},
  ask:async({text})=>{
   prompts.push(text);
   if(prompts.length===1)return '[curious] 这两步连续报错，是不是异步卡住了？';
   if(prompts.length===2)return '[sleepy] 先写这些，等下早点休息好不好';
   return '[care] 当时那处边界最后也顺利修通啦';
  }
 });
 try{
  const mem=await chat.memory();
  mem.savePairCoreMemory('gemini','local-user','偏好温柔少说教，最近在打磨桌面插件',{dataDir});
  mem.addJournalEntry('gemini','local-user',{content:'用户：边界条件总是漏\nGemini：一起把边界补齐就好啦',tags:['screen-chat','边界'],date:'2026-12-01'},{dataDir});
  chat.configure({screenChat:true,screenChatTone:'warm',screenChatSeconds:60});
  assert.equal(await chat.run('',{reason:'error-streak'}),true);
  assert.equal(chat.state.turn.mood,'curious');
  assert.equal(chat.state.turn.cue,'sticker-question');
  assert.equal(chat.state.turn.quickReplies.length,0);
  assert.deepEqual(parseResponse('[happy] 测试全绿了\n选项：终于过了｜再跑一遍').options,['终于过了','再跑一遍']);
  assert.equal(parseResponse('[happy] 测试全绿了\n选项：终于过了｜终于过了').options,undefined);
  assert.match(prompts[0],/23:15（夜深了）/);
  assert.match(prompts[0],/连续出现 2 次步骤报错/);
  assert.match(prompts[0],/5小时 28%/);
  assert.match(prompts[0],/偏好温柔少说教/);
  // Automatic periodic trigger respects cooldown, while explicit reply works immediately.
  assert.equal(await chat.run('',{reason:'periodic'}),false);
  clock+=1000;
  assert.equal(await chat.run('   '),false);
  assert.equal(await chat.run('只是有点累了'),true);
  assert.equal(chat.state.turn.mood,'sleepy');
  assert.equal(chat.state.turn.cue,'sticker-yawn');
  assert.match(prompts[1],/避免重复刚说过的句式/);
  // Add enough recent entries so older '边界' entry falls outside recent 4 and triggers flashback.
  for(let i=0;i<4;i++)mem.addJournalEntry('gemini','local-user',{content:'日常记录 '+i,tags:['screen-chat']},{dataDir});
  assert.equal(await chat.run('今天又遇到边界问题了'),true);
  assert.match(prompts[2],/相关的较早记忆.*边界条件总是漏/);
  assert.equal(await chat.refreshMemoryStats(),8);
  assert.equal(await chat.clearMemory(),8);
  assert.equal(chat.state.memoryCount,0);
 }finally{chat.stop();fs.rmSync(dataDir,{recursive:true,force:true});}
});

test('screen chat enforces human-friendly non-jargon prompt, auto-rotates session cap/window change, and backs off idle polls',async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const {ScreenChat,TONE_PROFILES}=require('../src/domain/screen-chat.cjs');
 assert.match(TONE_PROFILES.warm,/喵/);
 assert.match(TONE_PROFILES.warm,/捏/);
 assert.match(TONE_PROFILES.warm,/CDP|英文技术缩写/);
 assert.equal(require('../src/domain/screen-chat.cjs').parseResponse('[care] 我陪你歇两分钟').text,'我陪你歇两分钟');

 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'star-rotate-'));
 let clock=1000,frame=0,source='win:1';
 const prompts=[];
 const chat=new ScreenChat({
  dataDir,now:()=>clock,maxSessionTurns:2,
  capture:async()=>({image:Buffer.from('frame-'+(++frame)),source}),
  isAvailable:()=>true,
  onUpdate:()=>{},
  ask:async({text})=>{prompts.push(text);return '[happy] 这一步顺顺利利捏~';}
 });
 try{
  chat.configure({screenChat:true,screenChatTone:'warm',screenChatSeconds:60});
  assert.equal(await chat.run('',{reason:'manual'}),true);
  assert.equal(chat.state.turn.sessionTurns,1);
  assert.equal(chat.state.turn.freshSession,false);

  assert.equal(await chat.run('真开心喵'),true);
  assert.equal(chat.state.turn.sessionTurns,2);
  assert.match(prompts[1],/最近的对话记忆/);

  clock+=5000;
  assert.equal(await chat.run('',{reason:'manual'}),true);
  assert.equal(chat.state.turn.sessionTurns,1);
  assert.equal(chat.state.turn.freshSession,true);
  assert.doesNotMatch(prompts[2],/最近的对话记忆/);

  source='win:2';
  clock+=120000;
  assert.equal(await chat.run('',{reason:'periodic'}),true);
  assert.equal(chat.state.turn.sessionTurns,1);
  assert.equal(chat.state.turn.freshSession,true);
  assert.equal(chat.unansweredAutoTurns,1);

  chat.resetSession('manual');
  assert.equal(chat.state.sessionTurns,0);
 }finally{chat.stop();fs.rmSync(dataDir,{recursive:true,force:true});}
});

test('Personality.ambientCue shows idle expressions and ScreenChat 2-day cleanup prunes expired records cleanly', async () => {
 let clock = 1000;
 const p = new Personality({ idle: ['喵~'] }, () => 0, () => clock);
 assert.equal(p.ambientCue({ enabled: true, hidden: false, busy: false, state: 'idle' }), null);
 clock += 18000;
 const cue1 = p.ambientCue({ enabled: true, hidden: false, busy: false, state: 'idle' });
 assert.equal(cue1, 'sweat');
 assert.equal(p.ambientCue({ enabled: true, hidden: false, busy: false, state: 'idle' }), null);
 clock += 42000;
 const cue2 = p.ambientCue({ enabled: true, hidden: false, busy: false, state: 'idle' });
 assert(cue2 && cue2 !== 'sweat');
 assert.equal(p.ambientCue({ enabled: true, hidden: false, busy: false, state: 'thinking' }), null);

 const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
 const { ScreenChat, SCREEN_CACHE_CLEAN_INTERVAL_MS } = require('../src/domain/screen-chat.cjs');
 const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'star-prune-'));
 let nowMs = Date.UTC(2026, 11, 8, 12, 0, 0);
 const chat = new ScreenChat({ dataDir, now: () => nowMs, capture: async () => Buffer.from('img'), isAvailable: () => true, onUpdate: () => {}, ask: async () => '[happy] 你好呀' });
 try {
  const mem = await chat.memory();
  mem.addJournalEntry('gemini', 'local-user', { content: '两天前', tags: ['screen-chat'], date: '2026-12-04', now: new Date('2026-12-04T10:00:00Z') }, { dataDir });
  mem.addJournalEntry('gemini', 'local-user', { content: '置顶长期', tags: ['screen-chat'], pinned: true, date: '2026-12-01', now: new Date('2026-12-01T10:00:00Z') }, { dataDir });
  mem.addJournalEntry('gemini', 'local-user', { content: '最近一天', tags: ['screen-chat'], date: '2026-12-08', now: new Date('2026-12-08T08:00:00Z') }, { dataDir });
  chat.lastFrame = 'abc';
  chat.lastFrameAt = nowMs - 40 * 60 * 1000;
  chat.lastSignature = { source: 'screen:0', bytes: Buffer.alloc(16) };

  const first = await chat.cleanupOldCache({ now: nowMs });
  assert.equal(first.skipped, false);
  assert.equal(first.removed, 1);
  assert.equal(first.kept, 2);
  assert.equal(chat.lastFrame, null);
  assert.equal(chat.lastSignature, null);

  const second = await chat.cleanupOldCache({ now: nowMs + 60 * 60 * 1000 });
  assert.equal(second.skipped, true);
  nowMs += SCREEN_CACHE_CLEAN_INTERVAL_MS;
  const third = await chat.cleanupOldCache({ now: nowMs });
  assert.equal(third.skipped, false);
 } finally {
  chat.stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
 }
});

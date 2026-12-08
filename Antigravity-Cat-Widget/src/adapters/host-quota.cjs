const {EventEmitter}=require('node:events'),{discover,Cdp}=require('../../../shared/host.cjs');
// Read only quota fields from the native IDE cache or Desktop Models view cache.
function readHostQuota(){
 const parseReset=v=>{
  if(!v)return null;
  if(typeof v==='number'&&Number.isFinite(v))return v>1e12?Math.round(v):Math.round(v*1000);
  if(typeof v==='string'){const s=v.trim();if(/^\d+$/.test(s)){const n=Number(s);return n>1e12?Math.round(n):Math.round(n*1000);}const ms=Date.parse(s);return Number.isFinite(ms)?ms:null;}
  if(typeof v==='object'){const r=v.seconds;if(typeof r==='bigint'||typeof r==='number'||(typeof r==='string'&&/^\d+$/.test(r))){const n=Number(r);if(Number.isFinite(n)&&n>0)return Math.round(n*1000);}}
  return null;
 };
 const result={fiveHour:null,weekly:null,fiveHourResetAt:null,weeklyResetAt:null,fetchedAt:null};
 const groups=typeof nY!=='undefined'&&Array.isArray(nY)?nY:typeof pY!=='undefined'&&Array.isArray(pY)?pY:[];
 let group=groups.find(g=>g&&g.displayName==='Gemini Models');
 if(!group&&typeof document!=='undefined'){
  const seen=new Set();
  for(const el of document.querySelectorAll('[role=dialog] *')){
   let fiber=el[Object.keys(el).find(k=>k.startsWith('__reactFiber$'))];
   for(let i=0;fiber&&i<40;fiber=fiber.return,i++){
    if(seen.has(fiber))break;seen.add(fiber);
    for(let state=fiber.memoizedState,j=0;state&&j<80;state=state.next,j++){
     if(Array.isArray(state.memoizedState))group=state.memoizedState.find(g=>g&&g.displayName==='Gemini Models')||group;
    }
   }
   if(group)break;
  }
 }
 if(!group)return result;
 result.cacheAvailable=true;
 for(const b of group.buckets||[]){
  const key=b.bucketId==='gemini-5h'?'fiveHour':b.bucketId==='gemini-weekly'?'weekly':null;
  const value=b.remaining?.case==='remainingFraction'?b.remaining.value:null;
  if(key&&!b.disabled&&typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1){
   result[key]=value*100;
   const reset=parseReset(b.resetTime||b.resetAt||b.resetTimestamp);
   if(reset)result[key+'ResetAt']=reset;
  }
 }
 const timestamp=typeof nY!=='undefined'&&Array.isArray(nY)&&typeof mFb==='number'?mFb:typeof jFb==='number'?jFb:null;
 if(typeof timestamp==='number'&&Number.isFinite(timestamp)&&timestamp>0&&timestamp<=Date.now()+60000)result.fetchedAt=timestamp;
 return result;
}
// Uses only the logged-in host's quota service; no credentials or conversation data leave the host.
async function queryHostQuota(readCache){
 const parseReset=v=>{
  if(!v)return null;
  if(typeof v==='number'&&Number.isFinite(v))return v>1e12?Math.round(v):Math.round(v*1000);
  if(typeof v==='string'){const s=v.trim();if(/^\d+$/.test(s)){const n=Number(s);return n>1e12?Math.round(n):Math.round(n*1000);}const ms=Date.parse(s);return Number.isFinite(ms)?ms:null;}
  if(typeof v==='object'){const r=v.seconds;if(typeof r==='bigint'||typeof r==='number'||(typeof r==='string'&&/^\d+$/.test(r))){const n=Number(r);if(Number.isFinite(n)&&n>0)return Math.round(n*1000);}}
  return null;
 };
 const extract=groups=>{
  const group=Array.isArray(groups)&&groups.find(g=>g?.displayName==='Gemini Models');
  if(!group)throw Error('Gemini quota group unavailable');
  const result={cacheAvailable:true,fiveHour:null,weekly:null,fiveHourResetAt:null,weeklyResetAt:null,fetchedAt:null};
  for(const bucket of group.buckets||[]){
   const key=bucket.bucketId==='gemini-5h'?'fiveHour':bucket.bucketId==='gemini-weekly'?'weekly':null;
   const value=bucket.remaining?.case==='remainingFraction'?bucket.remaining.value:null;
   if(key&&!bucket.disabled&&typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1){
    result[key]=value*100;
    const reset=parseReset(bucket.resetTime||bucket.resetAt||bucket.resetTimestamp);
    if(reset)result[key+'ResetAt']=reset;
   }
  }
  return result;
 };
 const tryService=async svc=>{
  const payload=await svc.retrieveUserQuotaSummary(undefined,false);
  return extract(payload?.response?.groups??payload?.groups);
 };
 if(typeof window!=='undefined'&&typeof window.__starQuotaSvc?.retrieveUserQuotaSummary==='function'){
  try{return await tryService(window.__starQuotaSvc);}
  catch{window.__starQuotaSvc=null;}
 }
 const seen=new Set();
 if(typeof document!=='undefined')for(const el of document.querySelectorAll('body *')){
  let fiber=el[Object.keys(el).find(k=>k.startsWith('__reactFiber$'))];
  for(;fiber&&!seen.has(fiber);fiber=fiber.return){
   seen.add(fiber);
   const service=fiber.memoizedProps?.value?.core?.cloudCodeService;
   if(typeof service?.retrieveUserQuotaSummary!=='function')continue;
   if(typeof window!=='undefined')window.__starQuotaSvc=service;
   try{return await tryService(service);}
   catch(error){
    if(typeof window!=='undefined'&&window.__starQuotaSvc===service)window.__starQuotaSvc=null;
    const cached=readCache();
    if([cached?.fiveHour,cached?.weekly].some(Number.isFinite))return {...cached,fromCache:true};
    throw error;
   }
  }
 }
 const cached=readCache();
 return {...cached,fromCache:true};
}
class HostQuotaAdapter extends EventEmitter{
 constructor(options={}){super();this.discover=options.discover||discover;this.Client=options.Client||Cdp;this.now=options.now||Date.now;this.snapshot={fiveHour:null,weekly:null,fiveHourResetAt:null,weeklyResetAt:null,fetchedAt:null,online:false};this.active=false;this.failures=0;this.generation=0;this.setTimer=options.setTimer||setTimeout;this.clearTimer=options.clearTimer||clearTimeout;this.persistClient=options.persistent===true;this.manualCooldownMs=Number.isFinite(options.manualCooldownMs)?options.manualCooldownMs:400;this.persistentClient=null;this.pendingManual=false;}
 start(){if(this.active)return;this.active=true;this.generation++;this.failures=0;this.tick();}
 async tick(){if(this.busy||!this.active)return;this.busy=true;this.clearTimer(this.timer);const generation=this.generation;let c=null,reused=false,ready=false;const current=()=>this.active&&generation===this.generation;
  try{
   const expr='('+queryHostQuota.toString()+')('+readHostQuota.toString()+')';
   let sample;
   if(this.persistClient&&this.persistentClient&&!this.persistentClient.closed&&this.hostIdentity){
    reused=true;c=this.persistentClient;
    this.snapshot={...this.snapshot,status:'querying'};this.emit('refreshing',this.snapshot);
    try{sample=await c.evaluate(expr);}
    catch{c.close();if(this.persistentClient===c)this.persistentClient=null;reused=false;c=null;}
   }
   if(!reused){
    const host=await this.discover();if(!current())return;
    if(!host){this.snapshot={...this.snapshot,status:'waiting-host'};throw new Error('offline');}
    if(this.hostIdentity&&this.hostIdentity!==host.target.webSocketDebuggerUrl){this.snapshot={fiveHour:null,weekly:null,fiveHourResetAt:null,weeklyResetAt:null,fetchedAt:null,online:false};this.sampleAt=null;}
    this.hostIdentity=host.target.webSocketDebuggerUrl;c=new this.Client(host.target.webSocketDebuggerUrl);
    if(this.persistClient)this.persistentClient=c;else this.client=c;
    this.snapshot={...this.snapshot,status:'querying'};this.emit('refreshing',this.snapshot);
    if(!current())return;
    sample=await c.evaluate(expr);
   }
   if(!current())return;
   ready=Boolean(sample?.cacheAvailable)&&[sample.fiveHour,sample.weekly].some(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100);
   if(!ready){
    if(this.sampleAt!==null&&this.sampleAt!==undefined)this.snapshot={...this.snapshot,online:true,cached:true,stale:this.now()-this.sampleAt>=300000};
    else this.snapshot={fiveHour:null,weekly:null,fiveHourResetAt:null,weeklyResetAt:null,fetchedAt:null,online:true};
    this.snapshot={...this.snapshot,status:sample?.cacheAvailable?'quota-unavailable':'unsupported-or-initializing'};return;
   }
   this.sampleAt=this.now();
   if(current())this.snapshot={status:sample.fromCache?'native-cache':'ready',fiveHour:typeof sample?.fiveHour==='number'&&sample.fiveHour>=0&&sample.fiveHour<=100?sample.fiveHour:null,weekly:typeof sample?.weekly==='number'&&sample.weekly>=0&&sample.weekly<=100?sample.weekly:null,fiveHourResetAt:typeof sample?.fiveHourResetAt==='number'&&Number.isFinite(sample.fiveHourResetAt)?sample.fiveHourResetAt:this.snapshot.fiveHourResetAt||null,weeklyResetAt:typeof sample?.weeklyResetAt==='number'&&Number.isFinite(sample.weeklyResetAt)?sample.weeklyResetAt:this.snapshot.weeklyResetAt||null,cached:sample.fromCache===true,stale:sample.fromCache===true&&(!sample.fetchedAt||this.now()-sample.fetchedAt>=300000),observedAt:this.sampleAt,fetchedAt:typeof sample?.fetchedAt==='number'?sample.fetchedAt:null,online:true};
  }catch{if(this.persistentClient&&this.persistentClient===c){this.persistentClient.close();this.persistentClient=null;}if(current())this.snapshot={...this.snapshot,status:this.snapshot.status==='waiting-host'?'waiting-host':'query-failed',online:false,cached:true,stale:true};}
  finally{if(!this.persistClient||this.persistentClient!==c){c?.close();this.client=null;}this.busy=false;if(current()){this.failures=ready?0:Math.min(this.failures+1,5);this.emit('change',this.snapshot);if(this.pendingManual){this.pendingManual=false;this.timer=this.setTimer(()=>this.tick(),0);}else if(current())this.timer=this.setTimer(()=>this.tick(),ready?30000:Math.min(30000,3000*2**(this.failures-1)));}else if(this.active)this.timer=this.setTimer(()=>this.tick(),0);}
 }
 async openNativeQuota(){
  if(!this.active)return;
  const now=this.now();
  if(now-(this.lastManualRefresh??-Infinity)<this.manualCooldownMs)return;
  this.lastManualRefresh=now;
  if(this.busy){this.pendingManual=true;return;}
  return this.tick();
 }

 stop(){this.active=false;this.generation++;this.pendingManual=false;this.clearTimer(this.timer);this.client?.close();this.persistentClient?.close();this.persistentClient=null;}
}
module.exports={HostQuotaAdapter,readHostQuota,queryHostQuota};


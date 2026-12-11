const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),{EventEmitter}=require("node:events");
class TranscriptAdapter extends EventEmitter{
 constructor(options={}){super();this.appDataDir=options.appDataDir||path.join(os.homedir(),".gemini/antigravity");this.filePath=options.filePath||null;this.cursors=new Map();this.timer=null;this.pollMs=options.pollMs||2000;this._scanning=null;this._stopped=false;}
 files(){if(this.filePath)return fs.existsSync(this.filePath)?[this.filePath]:[];const brain=path.join(this.appDataDir,"brain");let files=[];try{for(const d of fs.readdirSync(brain,{withFileTypes:true})){if(!d.isDirectory())continue;const p=path.join(brain,d.name,".system_generated/logs/transcript_full.jsonl");try{files.push({p,mtime:fs.statSync(p).mtimeMs});}catch{}}}catch{}return files.sort((a,b)=>b.mtime-a.mtime).slice(0,64).map(f=>f.p);}
 resolveTranscriptPath(){return this.files()[0]||null;}
 _prepFiles(){
  const files=this.files();
  const active=new Set(files);for(const file of this.cursors.keys())if(!active.has(file))this.cursors.delete(file);
  return files;
 }
 _processPending(file,c){
  const sessionId=path.basename(path.resolve(file,"../../.."));
  let end;while((end=c.pending.indexOf(10))>=0){
   const line=c.pending.subarray(0,end);c.pending=c.pending.subarray(end+1);if(c.discarding){c.discarding=false;continue;}if(line.length>4194304)continue;let s;try{s=JSON.parse(line.toString("utf8"));}catch{continue;}
   if(!Number.isSafeInteger(s.step_index)||s.source!=="MODEL"||s.type!=="PLANNER_RESPONSE")continue;const signature=[s.status,s.input_tokens,s.cache_read_tokens,s.output_tokens,s.model].join("|");if(c.seen.get(s.step_index)===signature)continue;c.seen.set(s.step_index,signature);
   if(c.seen.size>10000)c.seen.delete(c.seen.keys().next().value);
   const event={sessionId,model:s.model,step_index:s.step_index,created_at:s.created_at,status:s.status,source:s.source,type:s.type,input_tokens:s.input_tokens??null,cache_read_tokens:s.cache_read_tokens??null,output_tokens:s.output_tokens??null,historical:c.offset-c.pending.length<=c.baselineSize};
   if(s.source==="MODEL"&&s.type==="PLANNER_RESPONSE"){this.emit("step",event);if(s.status==="DONE")this.emit("turnDone",event);else if(s.status==="ERROR")this.emit("turnError",{sessionId,stepIndex:s.step_index,historical:event.historical});else if(s.status==="RUNNING")this.emit("turnRunning",{sessionId,stepIndex:s.step_index,historical:event.historical});}
  }if(c.pending.length>4194304){c.pending=Buffer.alloc(0);c.discarding=true;}
 }
 _emitStatus(readable,newest){
  this.emit("status",{online:readable>0,source:"本机 Antigravity 日志",coverage:"最近 64 份会话 · 模型步骤",files:readable,lastUpdated:newest?new Date(newest).toISOString():null});
 }
 scan(){
  const files=this._prepFiles();let newest=0,readable=0;
  for(const file of files)try{
   const stat=fs.statSync(file);if(!stat.isFile())continue;let c=this.cursors.get(file);
   if(!c||stat.size<c.offset)c={offset:0,pending:Buffer.alloc(0),seen:new Map(),baselineSize:stat.size};
   const fd=fs.openSync(file,"r");
   try{let budget=8*1024*1024;while(c.offset<stat.size&&budget>0){
    const b=Buffer.alloc(Math.min(262144,stat.size-c.offset,budget)),n=fs.readSync(fd,b,0,b.length,c.offset);if(!n)break;c.offset+=n;budget-=n;c.pending=Buffer.concat([c.pending,b.subarray(0,n)]);
    this._processPending(file,c);
   }}finally{fs.closeSync(fd);}
   this.cursors.set(file,c);readable++;newest=Math.max(newest,stat.mtimeMs);
  }catch{}
  this._emitStatus(readable,newest);
 }
 scanAsync(options={}){
  if(this._scanning)return this._scanning;
  const sliceMs=Number.isFinite(options.sliceMs)&&options.sliceMs>0?options.sliceMs:8;
  const yieldTick=()=>new Promise(resolve=>setTimeout(resolve,0));
  // Assign the promise before a scan that needs no time slice can finish.
  this._scanning=Promise.resolve().then(async()=>{
   try{
    const files=this._prepFiles();let newest=0,readable=0,sliceStart=Date.now();
    for(const file of files){
     if(this._stopped)return;
     try{
      const stat=fs.statSync(file);if(!stat.isFile())continue;let c=this.cursors.get(file);
      if(!c||stat.size<c.offset)c={offset:0,pending:Buffer.alloc(0),seen:new Map(),baselineSize:stat.size};
      const fd=fs.openSync(file,"r");
      try{let budget=8*1024*1024;while(c.offset<stat.size&&budget>0){
       if(this._stopped)break;
       const b=Buffer.alloc(Math.min(262144,stat.size-c.offset,budget)),n=fs.readSync(fd,b,0,b.length,c.offset);if(!n)break;c.offset+=n;budget-=n;c.pending=Buffer.concat([c.pending,b.subarray(0,n)]);
       this._processPending(file,c);
       if(Date.now()-sliceStart>=sliceMs){await yieldTick();sliceStart=Date.now();}
      }}finally{fs.closeSync(fd);}
      if(!this._stopped){this.cursors.set(file,c);readable++;newest=Math.max(newest,stat.mtimeMs);}
     }catch{}
     if(Date.now()-sliceStart>=sliceMs){await yieldTick();sliceStart=Date.now();}
    }
    if(!this._stopped)this._emitStatus(readable,newest);
   }finally{this._scanning=null;}
  });
  return this._scanning;
 }
 start(options={}){
  if(this.timer)return;
  this._stopped=false;
  if(options.async){void this.scanAsync(options);this.timer=setInterval(()=>{void this.scanAsync(options);},this.pollMs);}
  else{this.scan();this.timer=setInterval(()=>this.scan(),this.pollMs);}
 }
 stop(){this._stopped=true;clearInterval(this.timer);this.timer=null;}
}
module.exports={TranscriptAdapter};

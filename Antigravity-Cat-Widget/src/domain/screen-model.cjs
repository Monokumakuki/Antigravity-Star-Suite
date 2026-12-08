const {spawn}=require("node:child_process"),readline=require("node:readline");
const fs=require("node:fs/promises"),path=require("node:path"),os=require("node:os");
const model="gemini-4-hydrogen";
const screenSessions=new Set();
function isScreenSession(id){return screenSessions.has(id);}
function locateCli(){
 const dirs=(process.env.PATH||"").split(path.delimiter);
 if(process.env.LOCALAPPDATA)dirs.unshift(path.join(process.env.LOCALAPPDATA,"agy","bin"));
 if(process.platform==="darwin")dirs.unshift(path.join(os.homedir(),".local/bin"),"/opt/homebrew/bin","/usr/local/bin","/Applications/Antigravity.app/Contents/Resources/app/bin");
 const name=process.platform==="win32"?"agy.exe":"agy";
 return dirs.filter(Boolean).map(dir=>path.join(dir.replace(/^"|"$/g,""),name)).find(file=>require("node:fs").existsSync(file));
}
const screenshotRetentionMs=10*60*60*1000;
const sessionIdPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const receipts=path.join(os.homedir(),".antigravity-cat-widget","screen-capture-receipts");
async function purgeScreenCaptures(now=Date.now()){
 let names;try{names=await fs.readdir(receipts);}catch{return;}
 for(const name of names){
  if(!sessionIdPattern.test(name))continue;
  const receipt=path.join(receipts,name);
  try{
   if(now-(await fs.stat(receipt)).mtimeMs<screenshotRetentionMs)continue;
   const folder=path.join(os.homedir(),".gemini","antigravity-cli","brain",name,".user_uploaded");
   const info=await fs.lstat(folder).catch(()=>null);
   if(info&&!info.isSymbolicLink()&&info.isDirectory()){
    const real=await fs.realpath(folder);
    if(path.relative(path.resolve(folder),real)!=="")continue;
    for(const entry of await fs.readdir(folder,{withFileTypes:true})){
     if(entry.isFile()&&/\.(?:png|jpe?g|webp)$/i.test(entry.name))await fs.unlink(path.join(folder,entry.name));
    }
   }
   await fs.unlink(receipt);
  }catch{}
 }
 try{
  for(const entry of await fs.readdir(os.tmpdir(),{withFileTypes:true})){
   if(!entry.isDirectory()||!entry.name.startsWith("star-screen-chat-"))continue;
   const dir=path.join(os.tmpdir(),entry.name);
   try{if(now-(await fs.stat(dir)).mtimeMs>=2*60*60*1000)await fs.rm(dir,{recursive:true,force:true});}catch{}
  }
 }catch{}
}
async function askAntigravity({text,image,signal,cli=locateCli()}){
 if(!cli)throw Error("未找到官方 Antigravity CLI");
 signal?.throwIfAborted();
 const cwd=await fs.mkdtemp(path.join(os.tmpdir(),"star-screen-chat-"));
 await fs.mkdir(path.join(cwd,".gemini"));
 await fs.writeFile(path.join(cwd,".gemini","settings.json"),JSON.stringify({hooksConfig:{enabled:false,notifications:false}}));
 // Read-screen sessions have their own prompt and must not fire desktop notification hooks.
 const child=spawn(cli,["acp","--gemini-dir",path.join(cwd,".gemini"),"--include-default-customizations=false"],{cwd,windowsHide:true,stdio:["pipe","pipe","ignore"]});
 const reader=readline.createInterface({input:child.stdout});
 const pending=new Map();
 let serial=0,textChunks=[];
 const fail=error=>{for(const p of pending.values())p.reject(error);pending.clear();};
 const abort=()=>{fail(Error("读屏对话已停止"));child.kill();};
 const timed=setTimeout(()=>{fail(Error("Antigravity 对话超时"));child.kill();},65000);
 signal?.addEventListener("abort",abort,{once:true});
 child.on("error",fail);
 child.on("exit",()=>fail(Error("官方 CLI 会话已退出")));
 child.stdin.on("error",fail);
 function send(message){child.stdin.write(JSON.stringify({jsonrpc:"2.0",...message})+"\n");}
 function call(method,params){
  const id=++serial;
  return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});send({id,method,params});});
 }
 reader.on("line",line=>{
  let msg;try{msg=JSON.parse(line);}catch{return;}
  if(msg.method&&msg.id!==undefined){
   if(msg.method==="session/request_permission")send({id:msg.id,result:{outcome:{outcome:"cancelled"}}});
   else send({id:msg.id,error:{code:-32601,message:"Screen chat does not expose external tools"}});
  }else if(msg.id!==undefined){
   const answer=pending.get(msg.id);pending.delete(msg.id);
   if(msg.error)answer?.reject(Error(msg.error.message||"Antigravity 请求失败"));else answer?.resolve(msg.result);
  }else if(msg.method==="session/update"){
   const update=msg.params?.update;
   if(update?.sessionUpdate==="agent_message_chunk"&&update.content?.type==="text")textChunks.push(update.content.text);
  }
 });
 try{
  signal?.throwIfAborted();
  const protocol=await call("initialize",{protocolVersion:1,clientCapabilities:{},clientInfo:{name:"Antigravity Star Suite",version:require("../../../package.json").version}});
  if(image&&!protocol.agentCapabilities?.promptCapabilities?.image)throw Error("当前 CLI 不接受图片");
  const session=await call("session/new",{cwd,mcpServers:[]});
  screenSessions.add(session.sessionId);
  if(screenSessions.size>256)screenSessions.delete(screenSessions.values().next().value);
  const modelOption=session.configOptions?.find(option=>option.id==="model");
  if(modelOption){
   if(modelOption.currentValue!==model){
    if(!modelOption.options?.some(option=>option.value===model))throw Error("当前 CLI 未提供 Gemini 4 Hydrogen");
    await call("session/set_config_option",{sessionId:session.sessionId,configId:"model",value:model});
   }
  }else if(!/^gemini-4-hydrogen(?:-(?:low|medium|high|xhigh))?$/.test(session.models?.currentModelId||"")){
   throw Error("当前 CLI 无法确认 Gemini 4 Hydrogen，未发送画面");
  }
  const effort=session.configOptions?.find(option=>option.id==="thought_level");
  if(effort?.currentValue!=="low"){
   if(!effort?.options?.some(option=>option.value==="low")){
    if(session.models?.currentModelId!=="gemini-4-hydrogen-low")throw Error("当前 CLI 无法确认低推理档位，未提交请求");
   }else{
    const configured=await call("session/set_config_option",{sessionId:session.sessionId,configId:"thought_level",value:"low"});
    const actual=configured?.configOptions?.find(option=>option.id==="thought_level")?.currentValue;
    if(actual!==undefined&&actual!=="low")throw Error("低推理档位未生效，未提交请求");
   }
  }
  if(image){
   if(!sessionIdPattern.test(session.sessionId))throw Error("截图会话标识无效");
   await fs.mkdir(receipts,{recursive:true});
   await fs.writeFile(path.join(receipts,session.sessionId),"");
  }
  const prompt=[{type:"text",text}];
  if(image)prompt.push({type:"image",mimeType:"image/jpeg",data:image.toString("base64")});
  const result=await call("session/prompt",{sessionId:session.sessionId,prompt});
  const reply=textChunks.join("").trim();
  if(/user location is not supported/i.test(reply))throw Error("Google 返回：当前所在地不支持此 API");
  if(result?.stopReason==="refusal"||/^[⚠\s]*(?:FAILED_PRECONDITION|UNAUTHENTICATED|PERMISSION_DENIED|RESOURCE_EXHAUSTED|UNAVAILABLE)\b/i.test(reply))throw Error("Antigravity 未完成此轮，请检查登录、额度或地区");
  if(!reply)throw Error("Antigravity 没有返回对话内容");
  return reply.slice(0,180);
 }finally{
  clearTimeout(timed);signal?.removeEventListener("abort",abort);reader.close();child.kill();
  await fs.rm(cwd,{recursive:true,force:true,maxRetries:2,retryDelay:100}).catch(()=>{});
 }
}
module.exports={askAntigravity,locateCli,model,purgeScreenCaptures,isScreenSession};

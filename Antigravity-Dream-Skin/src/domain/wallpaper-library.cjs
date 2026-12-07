const fs=require("node:fs"),path=require("node:path"),{randomUUID}=require("node:crypto");
const {pathToFileURL}=require("node:url"),{execFile}=require("node:child_process"),{promisify}=require("node:util");
const {getActiveWallpaperEngineItem,listWorkshopWallpapers,resolveProjectMedia,readMediaPayload}=require("./wallpaper-engine.cjs");
const run=promisify(execFile);
const builtin="gemini-character-sheet-v1";
const supportedImage=/\.(?:png|jpe?g|webp|gif)$/i;
const supportedVideo=/\.(?:mp4|webm)$/i;
const maxVideoBytes=180*1024*1024;
const localId=/^local:[a-f0-9-]+\.(?:png|jpe?g|webp|gif|mp4|webm)$/i;
const h5Walls=new Map([
 ["argon-gemini","PROJECT ARGON // GEMINI"],
 ["carbon-c06","PROJECT CARBON // C-06"],
 ["gemini-neon","GEMINI NEON // 10"],
 ["hydrogen-h01","GEMINI 4 // H-01 HYDROGEN"],
 ["pisces-deepseek","双鱼座 · DeepSeek V4"]
]);
const wallId=/^(?:gemini-character-sheet-v1|h5:(?:argon-gemini|carbon-c06|gemini-neon|hydrogen-h01|pisces-deepseek)|local:[a-f0-9-]+\.(?:png|jpe?g|webp|gif|mp4|webm)|we:(?:auto|\d+))$/i;
const maxBytes=36*1024*1024;

class WallpaperLibrary {
 constructor(dataDir,loader){
  this.directory=path.join(dataDir,"wallpapers");
  this.loader=loader;
  this.active={};
  this.workshop=[];
  this.running=false;
 }
 refresh(optionsOrForce=false){
  const opts=typeof optionsOrForce==="object"&&optionsOrForce?optionsOrForce:{force:Boolean(optionsOrForce)};
  const force=opts.force===true,needWorkshop=opts.needWorkshop!==false,needRunning=opts.needRunning!==false;
  const needFull=(needWorkshop&&!this.workshopCheckedAt)||(needRunning&&!this.runningCheckedAt);
  if(!force&&!needFull&&Date.now()-(this.checkedAt||0)<8000)return Promise.resolve();
  if(!this.refreshing)this.refreshing=this.readEngine({needWorkshop,needRunning}).finally(()=>{this.checkedAt=Date.now();this.refreshing=null;});
  return this.refreshing;
 }
 async readEngine({needWorkshop=true,needRunning=true}={}){
  if(process.platform!=="win32")return;
  try{
   this.active=await getActiveWallpaperEngineItem();
   if(needWorkshop&&(!this.workshopCheckedAt||Date.now()-this.workshopCheckedAt>60000||this.workshopDir!==this.active.workshopDir)){this.workshop=listWorkshopWallpapers(this.active.workshopDir).filter(item=>wallId.test(item.id));this.workshopDir=this.active.workshopDir;this.workshopCheckedAt=Date.now();}
  }catch{this.active={};this.workshop=[];}
  if(!this.active.installDir){this.running=false;return;}
  if(!needRunning)return;
  try{
   const {stdout}=await run("powershell.exe",["-NoProfile","-NonInteractive","-Command","@(Get-Process -Name wallpaper32,wallpaper64 -ErrorAction SilentlyContinue).Count"],{windowsHide:true,timeout:2500});
   this.running=Number(stdout.trim())>0;
   this.runningCheckedAt=Date.now();
  }catch{this.running=false;}
 }
 local(id){
  if(id===builtin){try{const m=this.loader.verifyIntegrity();return {id,label:m.name,file:m.file,kind:"image",size:fs.statSync(m.file).size,stamp:m.sha256};}catch{return null;}}
  if(id.startsWith("h5:")&&h5Walls.has(id.slice(3))){
   const slug=id.slice(3);
   const file=path.join(this.loader.rootDir,"assets/wallpapers/h5-wallpapers",slug,"index.html");
   try{const stat=fs.statSync(file);if(stat.isFile())return {id,label:h5Walls.get(slug)+" · 高锰酸猫",file,poster:path.join(path.dirname(file),"preview.webp"),kind:"html",size:stat.size,stamp:id+"|"+stat.mtimeMs};}catch{}
  }
  if(!localId.test(id||""))return null;
  const file=path.join(this.directory,id.slice(6));
  try{
   const stat=fs.lstatSync(file);
   const video=supportedVideo.test(file);
   if(!stat.isFile()||stat.size>(video?maxVideoBytes:maxBytes))return null;
   let label;
   try{label=fs.readFileSync(file+".title","utf8");}catch{}
   const preview=file+".preview.webp";
   return{id,label:label||"本地壁纸",file,poster:video&&fs.existsSync(preview)?preview:null,kind:video?"video":"image",size:stat.size,stamp:file+"|"+stat.mtimeMs+"|"+stat.size};
  }catch{return null;}
 }
 localItems(){
  let names=[];
  try{names=fs.readdirSync(this.directory);}catch{}
  return[builtin,...[...h5Walls.keys()].map(name=>"h5:"+name),...names.map(name=>"local:"+name)].map(id=>this.local(id)).filter(Boolean);
 }
 items(settings){
  const thumb=file=>file?pathToFileURL(file).href:null;
  const local=this.localItems().map(({id,label,file,poster,kind})=>({id,label,kind,source:"local",thumb:thumb(kind==="image"?file:poster)}));
  const work=this.workshop.map(item=>({id:item.id,label:item.label,kind:item.kind,source:"we",thumb:thumb(item.previewPath)}));
  return [...local,{id:"we:auto",label:this.active.available?"自动跟随 · "+this.active.title:"自动跟随 Wallpaper Engine",kind:this.active.kind||"image",source:"we",thumb:thumb(this.active.previewPath)},...work].map(item=>({...item,favorite:settings.favorites.includes(item.id)}));
 }
 weFolder(id){
  if(id==="we:auto")return this.active.folderPath||null;
  if(!/^we:\d+$/i.test(id||""))return null;
  const wsDir=this.active.workshopDir||this.workshopDir;
  if(!wsDir)return null;
  const candidate=path.join(wsDir,id.slice(3));
  return fs.existsSync(candidate)?candidate:null;
 }
 async prepare(settings){
  const id=settings.wallpaperId;
  const folder=this.weFolder(id);
  if(!folder||this.prepared?.folder===folder)return;
  const {Worker}=require("node:worker_threads");
  const item=await new Promise((resolve,reject)=>{
   const worker=new Worker("const {parentPort,workerData}=require('node:worker_threads');parentPort.postMessage(require(workerData.module).resolveProjectMedia(workerData.folder,{extractScene:true}));",{eval:true,workerData:{module:require.resolve("./wallpaper-engine.cjs"),folder}});
   worker.once("message",resolve);
   worker.once("error",reject);
   worker.once("exit",()=>resolve(null));
  });
  this.prepared={folder,item};
 }
 resolve(settings){
  const id=settings.wallpaperId;
  if(id.startsWith("we:")&&(id!=="we:auto"||!settings.weOnlyWhenRunning||this.running)){
   try{
    let item;
    const folder=this.weFolder(id);
    if(folder)item=(this.prepared?.folder===folder&&this.prepared.item)||resolveProjectMedia(folder);
    if(!item&&id==="we:auto"&&this.active.available)item=this.active;
    const media=item&&readMediaPayload(item.mediaPath,{includeData:false});
    if(media&&(media.kind==="video"||media.size<=maxBytes))return {id,label:item.title,file:media.filePath,kind:media.kind,mime:media.mime,size:media.size,poster:item.previewPath,previewFallback:item.isPreviewFallback===true,stamp:media.sha256};
    const poster=item?.previewPath&&readMediaPayload(item.previewPath,{includeData:false});
    if(poster?.kind==="image"&&poster.size<=maxBytes)return {id,label:item.title,file:poster.filePath,kind:"image",previewFallback:true,stamp:poster.sha256};
   }catch{}
  }
  return this.local(id)||this.local(settings.fallbackWall)||this.local(builtin);
 }
 import(file){
  const ext=path.extname(file).toLowerCase();
  const video=supportedVideo.test(ext);
  if(!(video||supportedImage.test(ext))||fs.statSync(file).size>(video?maxVideoBytes:maxBytes))throw Error("请选择 36 MB 以内的图片或 180 MB 以内的 MP4、WebM 视频");
  const id="local:"+randomUUID()+ext;
  fs.mkdirSync(this.directory,{recursive:true});
  const dest=path.join(this.directory,id.slice(6));
  fs.copyFileSync(file,dest,fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(dest+".title",path.basename(file,ext).slice(0,120),"utf8");
  return id;
 }
 remove(id){
  if(!localId.test(id||""))return false;
  const file=path.join(this.directory,id.slice(6));
  fs.rmSync(file,{force:true});
  fs.rmSync(file+".title",{force:true});
  fs.rmSync(file+".preview.webp",{force:true});
  return true;
 }
 async desktop(settings){
  if(process.platform!=="win32")throw Error("请使用 macOS 系统设置更换系统桌面壁纸");
  await this.prepare(settings);
  const item=this.resolve(settings);
  const file=item?.kind==="image"?item.file:item?.poster;
  if(!file)throw Error("当前壁纸没有可用于桌面的静态图片");
  const script=`Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class GeminiWallpaper { [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool SystemParametersInfo(int action,int param,string path,int flags); }'; if(-not [GeminiWallpaper]::SystemParametersInfo(20,0,$env:GEMINI_DREAM_WALL_FILE,3)){exit 1}`;
  await run("powershell.exe",["-NoProfile","-NonInteractive","-Command",script],{windowsHide:true,timeout:10000,env:{...process.env,GEMINI_DREAM_WALL_FILE:file}});
 }
}

module.exports={WallpaperLibrary,builtin,wallId,localId};

const fs=require("node:fs"),path=require("node:path"),{randomUUID}=require("node:crypto");
const {pathToFileURL}=require("node:url"),{execFile}=require("node:child_process"),{promisify}=require("node:util");
const {getActiveWallpaperEngineItem,listWorkshopWallpapers,resolveProjectMedia,readMediaPayload}=require("./wallpaper-engine.cjs");
const run=promisify(execFile);
const builtin="gemini-character-sheet-v1";
const supportedImage=/\.(?:png|jpe?g|webp|gif)$/i;
const localId=/^local:[a-f0-9-]+\.(?:png|jpe?g|webp|gif)$/i;
const wallId=/^(?:gemini-character-sheet-v1|local:[a-f0-9-]+\.(?:png|jpe?g|webp|gif)|we:(?:auto|\d+))$/i;
const maxBytes=36*1024*1024;

class WallpaperLibrary {
 constructor(dataDir,loader){
  this.directory=path.join(dataDir,"wallpapers");
  this.loader=loader;
  this.active={};
  this.workshop=[];
  this.running=false;
 }
 refresh(force=false){
  if(!force&&Date.now()-(this.checkedAt||0)<8000)return Promise.resolve();
  if(!this.refreshing)this.refreshing=this.readEngine().finally(()=>{this.checkedAt=Date.now();this.refreshing=null;});
  return this.refreshing;
 }
 async readEngine(){
  try{
   this.active=await getActiveWallpaperEngineItem();
   if(!this.workshopCheckedAt||Date.now()-this.workshopCheckedAt>60000||this.workshopDir!==this.active.workshopDir){this.workshop=listWorkshopWallpapers(this.active.workshopDir).filter(item=>wallId.test(item.id));this.workshopDir=this.active.workshopDir;this.workshopCheckedAt=Date.now();}
  }catch{this.active={};this.workshop=[];}
  if(!this.active.installDir){this.running=false;return;}
  try{
   const {stdout}=await run("powershell.exe",["-NoProfile","-NonInteractive","-Command","@(Get-Process -Name wallpaper32,wallpaper64 -ErrorAction SilentlyContinue).Count"],{windowsHide:true,timeout:2500});
   this.running=Number(stdout.trim())>0;
  }catch{this.running=false;}
 }
 local(id){
  if(id===builtin){try{const m=this.loader.verifyIntegrity();return {id,label:m.name,file:m.file,kind:"image",stamp:m.sha256};}catch{return null;}}
  if(!localId.test(id||""))return null;
  const file=path.join(this.directory,id.slice(6));
  try{
   const stat=fs.lstatSync(file);
   if(!stat.isFile()||stat.size>maxBytes)return null;
   let label;
   try{label=fs.readFileSync(file+".title","utf8");}catch{}
   return{id,label:label||"本地壁纸",file,kind:"image",stamp:file+"|"+stat.mtimeMs+"|"+stat.size};
  }catch{return null;}
 }
 localItems(){
  let names=[];
  try{names=fs.readdirSync(this.directory);}catch{}
  return[builtin,...names.map(name=>"local:"+name)].map(id=>this.local(id)).filter(Boolean);
 }
 items(settings){
  const thumb=file=>file?pathToFileURL(file).href:null;
  const local=this.localItems().map(({id,label,file,kind})=>({id,label,kind,source:"local",thumb:thumb(file)}));
  const work=this.workshop.map(item=>({id:item.id,label:item.label,kind:item.kind,source:"we",thumb:thumb(item.previewPath)}));
  return [...local,{id:"we:auto",label:this.active.available?"自动跟随 · "+this.active.title:"自动跟随 Wallpaper Engine",kind:this.active.kind||"image",source:"we",thumb:thumb(this.active.previewPath)},...work].map(item=>({...item,favorite:settings.favorites.includes(item.id)}));
 }
 async prepare(settings){
  const id=settings.wallpaperId;
  const folder=id==="we:auto"?this.active.folderPath:this.workshop.some(item=>item.id===id)?path.join(this.active.workshopDir,id.slice(3)):null;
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
    const folder=id==="we:auto"?this.active.folderPath:this.workshop.some(entry=>entry.id===id)?path.join(this.active.workshopDir,id.slice(3)):null;
    if(folder)item=(this.prepared?.folder===folder&&this.prepared.item)||resolveProjectMedia(folder);
    if(!item&&id==="we:auto"&&this.active.available)item=this.active;
    const media=item&&readMediaPayload(item.mediaPath);
    if(media&&(media.kind==="video"||media.size<=maxBytes))return {id,label:item.title,file:media.filePath,kind:media.kind,mime:media.mime,size:media.size,poster:item.previewPath,previewFallback:item.isPreviewFallback===true,stamp:media.sha256};
    const poster=item?.previewPath&&readMediaPayload(item.previewPath);
    if(poster?.kind==="image"&&poster.size<=maxBytes)return {id,label:item.title,file:poster.filePath,kind:"image",previewFallback:true,stamp:poster.sha256};
   }catch{}
  }
  return this.local(id)||this.local(settings.fallbackWall)||this.local(builtin);
 }
 import(file){
  const ext=path.extname(file).toLowerCase();
  if(!supportedImage.test(ext)||fs.statSync(file).size>maxBytes)throw Error("请选择 36 MB 以内的 PNG、JPEG、WebP 或 GIF");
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
  return true;
 }
 async desktop(settings){
  await this.prepare(settings);
  const item=this.resolve(settings);
  const file=item?.kind==="video"?item.poster:item?.file;
  if(!file)throw Error("当前壁纸没有可用于桌面的静态图片");
  const script=`Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class GeminiWallpaper { [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool SystemParametersInfo(int action,int param,string path,int flags); }'; if(-not [GeminiWallpaper]::SystemParametersInfo(20,0,$env:GEMINI_DREAM_WALL_FILE,3)){exit 1}`;
  await run("powershell.exe",["-NoProfile","-NonInteractive","-Command",script],{windowsHide:true,timeout:10000,env:{...process.env,GEMINI_DREAM_WALL_FILE:file}});
 }
}

module.exports={WallpaperLibrary,builtin,wallId,localId};

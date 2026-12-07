const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
class DreamSkinThemeLoader{
 constructor(options={}){this.rootDir=options.rootDir||path.resolve(__dirname,"../..");this.wallpaperPackDir=path.join(this.rootDir,"assets/wallpapers/gemini-character-sheet-v1");try{this.manifest=JSON.parse(fs.readFileSync(path.join(this.wallpaperPackDir,"manifest.json"),"utf8"));}catch{this.manifest=null;}}
 verifyIntegrity(){
  if(!this.manifest){try{this.manifest=JSON.parse(fs.readFileSync(path.join(this.wallpaperPackDir,"manifest.json"),"utf8"));}catch{throw new Error("壁纸清单缺失或损坏，请恢复完整资源包");}}
  if(!this.manifest||typeof this.manifest.file!=="string")throw new Error("无效壁纸路径");
  const p=path.resolve(this.wallpaperPackDir,this.manifest.file);
  if(!p.startsWith(this.wallpaperPackDir+path.sep)||path.extname(p)!==".png")throw new Error("无效壁纸路径");
  let b;try{b=fs.readFileSync(p);}catch{throw new Error("壁纸图片无法读取，请恢复完整资源包");}
  const hash=crypto.createHash("sha256").update(b).digest("hex");
  if(hash!==this.manifest.sha256)throw new Error("壁纸校验失败，原文件可能被更改");
  return{...this.manifest,file:p,verified:true};
 }
 payload(settings,media,options={}){
 const m=media?{file:media.file}:this.verifyIntegrity();
 const mime={".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".gif":"image/gif",".bmp":"image/bmp",".mp4":"video/mp4",".webm":"video/webm",".m4v":"video/mp4",".ogv":"video/ogg"}[path.extname(m.file).toLowerCase()];
 if(!mime&&media?.kind!=="html")throw Error("不支持所选壁纸格式");
 const stat=fs.statSync(m.file),mediaKey=media?.stamp||m.file+"|"+stat.mtimeMs+"|"+stat.size;
 const inline=options.inline!==false;
 let image=null,video=null,html=undefined;
 if(inline){
  if(this.cachedMedia?.key!==mediaKey){
   const bytes=media?.staged?"":fs.readFileSync(m.file).toString(mime?"base64":"utf8");
   this.cachedMedia={key:mediaKey,image:mime?.startsWith("image/")?"data:"+mime+";base64,"+bytes:null,video:mime?.startsWith("video/")?bytes:null,html:media?.kind==="html"?bytes:undefined,mime};
  }
  ({image,video,html}=this.cachedMedia);
 }
 const glassPoster=html&&media?.poster&&fs.existsSync(media.poster)?"data:image/webp;base64,"+fs.readFileSync(media.poster).toString("base64"):null;
 return{mediaKey,image,video,html,glassPoster,staged:media?.staged,mime,edgeInset:settings.edgeInset??0,wallpaperBlur:settings.wallpaperBlur??0,glassBlur:settings.glassBlur??18,cardOpacity:settings.cardOpacity??60,sidebarOpacity:settings.sidebarOpacity??76,sidebarTransparent:settings.sidebarTransparent===true,composerStyle:settings.composerStyle||"glass",version:2,outputMode:settings.outputMode||"transparent",positionX:Math.max(0,Math.min(100,settings.positionX??50)),positionY:Math.max(0,Math.min(100,settings.positionY??50)),zoom:Math.max(.6,Math.min(2.2,settings.zoom??1)),opacity:Math.max(0,Math.min(100,settings.opacity??55))/100,fit:["cover","contain","adaptive"].includes(settings.fit)?settings.fit:"adaptive",scrim:Math.max(0,Math.min(75,settings.scrim??12))/100};}
}
module.exports={DreamSkinThemeLoader};

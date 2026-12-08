const releaseRoot="https://github.com/Monokumakuki/Antigravity-Star-Suite/releases";
const releaseApi="https://api.github.com/repos/Monokumakuki/Antigravity-Star-Suite/releases/tags/";
function parts(value){return /^v?(\d+)\.(\d+)\.(\d+)$/.exec(value||"")?.slice(1).map(Number);}
function newerRelease(current,location){
 if(!location)return null;
 const url=new URL(location,releaseRoot+"/latest");
 const tag=url.pathname.match(/^\/Monokumakuki\/Antigravity-Star-Suite\/releases\/tag\/(v?\d+\.\d+\.\d+)$/)?.[1];
 const candidate=parts(tag), installed=parts(current);
 if(url.origin!=="https://github.com"||!candidate||!installed)return null;
 const first=candidate.findIndex((value,index)=>value!==installed[index]);
 if(first<0||candidate[first]<installed[first])return null;
 return{version:candidate.join("."),url:releaseRoot+"/tag/"+tag};
}
async function checkRelease(current,request=fetch){
 const response=await request(releaseRoot+"/latest",{method:"HEAD",redirect:"manual",signal:AbortSignal.timeout(7000)});
 if(response.status>=400)throw Error("GitHub 更新检查失败（HTTP "+response.status+"）");
 if(response.status<300||response.status>=400)return null;
 const update=newerRelease(current,response.headers.get("location"));
 if(!update)return null;
 try{
  const tag=update.url.split("/").at(-1);
  const notesResponse=await request(releaseApi+tag,{signal:AbortSignal.timeout(3500)});
  if(!notesResponse.ok)return update;
  const release=await notesResponse.json();
  if(release.tag_name!==tag||typeof release.body!=="string")return update;
  const changes=release.body.split(/\r?\n/).map(line=>line.trim())
   .filter(line=>line&&!/^(#|>|`|\[!|\*\*Full Changelog)/i.test(line))
   .slice(0,3)
   .map(line=>Array.from(line.replace(/^[-*+]\s+/,"").replace(/\[([^\]]+)\]\([^)]+\)/g,"$1").replace(/[`*]/g,"")).slice(0,63).join(""));
  return {...update,changes};
 }catch{return update;}
}
async function downloadUpdate(update,directory,request=fetch){
 const fs=require("node:fs/promises"),path=require("node:path"),crypto=require("node:crypto");
 const {createWriteStream}=require("node:fs"),{pipeline}=require("node:stream/promises");
 const tag=new URL(update.url).pathname.split("/").at(-1);
 if(!parts(tag)||parts(tag).join(".")!==update.version)throw Error("更新版本无效");
 const root=releaseRoot+"/download/"+tag+"/";
 const name="StarWidget-Setup-"+update.version+"-x64.exe";
 const sums=await request(root+"SHA256SUMS-"+update.version+".txt",{signal:AbortSignal.timeout(15000)});
 if(!sums.ok)throw Error("无法下载更新校验文件");
 const hash=(await sums.text()).split(/\r?\n/).map(line=>line.trim().split(/\s+/)).find(([,file])=>file===name)?.[0];
 if(!/^[a-f0-9]{64}$/i.test(hash||""))throw Error("校验文件不包含该安装包");
 await fs.mkdir(directory,{recursive:true});
 const folder=await fs.mkdtemp(path.join(directory,"star-update-"));
 const file=path.join(folder,name);
 try{
  const response=await request(root+name,{signal:AbortSignal.timeout(600000)});
  if(!response.ok||!response.body)throw Error("无法下载更新安装包");
  const digest=crypto.createHash("sha256");
  await pipeline(response.body,async function*(chunks){for await(const chunk of chunks){digest.update(chunk);yield chunk;}},createWriteStream(file,{flags:"wx"}));
  if(digest.digest("hex")!==hash.toLowerCase())throw Error("安装包校验失败");
  return file;
 }catch(error){await fs.rm(file,{force:true}).catch(()=>{});throw error;}
}
module.exports={checkRelease,newerRelease,downloadUpdate};

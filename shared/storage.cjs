const fs=require("node:fs"),path=require("node:path");
function parseJsonFile(file){
 const raw=fs.readFileSync(file,"utf8").replace(/^\uFEFF/,"");
 const value=JSON.parse(raw);
 return value&&typeof value==="object"&&!Array.isArray(value)?value:null;
}
function readJson(file,fallback){
 try{
  const parsed=parseJsonFile(file);
  if(parsed)return parsed;
 }catch{}
 try{
  const backup=parseJsonFile(file+".bak");
  if(backup)return backup;
 }catch{}
 try{
  if(fs.existsSync(file)){
   const stale=file+".corrupt-"+Date.now();
   if(!fs.existsSync(stale))fs.copyFileSync(file,stale);
  }
 }catch{}
 return structuredClone(fallback);
}
function writeJson(file,value){
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const tmp=file+".tmp-"+process.pid;
 fs.writeFileSync(tmp,JSON.stringify(value,null,2)+"\n",{mode:0o600});
 try{
  if(fs.existsSync(file)&&parseJsonFile(file)){
   const bakTmp=file+".bak.tmp-"+process.pid;
   fs.copyFileSync(file,bakTmp);
   fs.renameSync(bakTmp,file+".bak");
  }
 }catch{}
 fs.renameSync(tmp,file);
}
const finite=(v,f,min,max)=>typeof v==="number"&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):f;
const bool=(v,f)=>typeof v==="boolean"?v:f;
module.exports={readJson,writeJson,finite,bool};

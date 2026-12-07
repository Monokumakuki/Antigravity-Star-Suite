const fs=require("node:fs/promises");
const path=require("node:path");
const os=require("node:os");

async function installHostAddons(){
 const config=path.join(os.homedir(),".gemini","config");
 const plugins=path.join(config,"plugins");
 await fs.mkdir(plugins,{recursive:true});
 for(const name of ["office-viewer","agy-fast"]){
  const target=path.join(plugins,name);
  try{await fs.lstat(target);continue;}catch(error){if(error.code!=="ENOENT")throw error;}
  const temporary=await fs.mkdtemp(path.join(config,"star-office-addon-"));
  try{
   const payload=path.join(temporary,name);
   await fs.cp(path.join(__dirname,"../../assets",name),payload,{recursive:true});
   try{await fs.rename(payload,target);}catch(error){
    if(!["EEXIST","ENOTEMPTY"].includes(error.code))throw error;
   }
  }finally{await fs.rm(temporary,{force:true,recursive:true});}
 }
}
module.exports={installHostAddons};

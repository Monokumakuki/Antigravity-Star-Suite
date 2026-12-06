const releaseRoot="https://github.com/Monokumakuki/Antigravity-Star-Suite/releases";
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
 if(response.status<300||response.status>=400)return null;
 return newerRelease(current,response.headers.get("location"));
}
module.exports={checkRelease,newerRelease};

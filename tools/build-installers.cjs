// Build independent Windows x64 installers from this sanitized public checkout.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {copyRuntimeProject}=require('./copy-runtime-project.cjs');
const root=path.resolve(__dirname,'..'),version=require('../package.json').version;
const out=path.join(root,'dist/installers');
const runtime=path.dirname(require('electron')),csc=path.join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
fs.mkdirSync(out,{recursive:true});
const stageParent=fs.realpathSync(path.dirname(out));
const stage=fs.mkdtempSync(path.join(stageParent,'installer-stage-'));
try{
 for(const [kind,project,exe] of [['Widget','Antigravity-Cat-Widget','StarWidget.exe']]){
 const dir=path.join(stage,kind),app=path.join(dir,'resources/app');
 fs.cpSync(runtime,dir,{recursive:true,filter:f=>path.basename(f)!=='default_app.asar'});
 fs.renameSync(path.join(dir,'electron.exe'),path.join(dir,exe));fs.mkdirSync(app,{recursive:true});
 for(const name of ['shared','LICENSE','NOTICE.md','ASSETS.md'])fs.cpSync(path.join(root,name),path.join(app,name),{recursive:true});
 const projects=kind==='Widget'?[project,'Antigravity-Dream-Skin']:[project];
 for(const sourceProject of projects)copyRuntimeProject(path.join(root,sourceProject),path.join(app,sourceProject));
 // Public source assets only; no development references, user data, logs or runtime caches.
 for(const sourceProject of projects)if(fs.existsSync(path.join(app,sourceProject,'assets/references')))throw Error('Reference images must not enter installer');
 fs.writeFileSync(path.join(app,'package.json'),JSON.stringify({name:'star-suite-'+kind.toLowerCase(),version,main:project+'/src/main/index.cjs'}));
 const common=['/nologo','/target:winexe','/optimize+','/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:Microsoft.CSharp.dll','/r:System.Xml.Linq.dll',...(kind==='Widget'?['/define:WIDGET']:[])];
 const sources=path.join(__dirname,'installer'),icon=path.join(app,project,'assets/app-icon.ico');
 const versionFile=path.join(stage,'BuildVersion.cs');
 fs.writeFileSync(versionFile,`[assembly: System.Reflection.AssemblyInformationalVersion("${version}")]\n`);
 execFileSync(csc,[...common,'/win32icon:'+icon,'/out:'+path.join(dir,'StartupSettings.exe'),versionFile,path.join(sources,'StartupSettings.cs'),path.join(sources,'HostConnection.cs')],{stdio:'inherit'});
 if(kind==='Widget')execFileSync(csc,['/nologo','/target:exe','/optimize+','/out:'+path.join(app,project,'src/native/ForegroundHost.exe'),path.join(app,project,'src/native/ForegroundHost.cs')],{stdio:'inherit'});
 const zip=path.join(stage,kind+'.zip');
 execFileSync('powershell.exe',['-NoProfile','-Command',`Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory('${dir.replaceAll("'","''")}','${zip.replaceAll("'","''")}')`],{stdio:'inherit'});
 const target=path.join(out,(kind==='Widget'?'StarWidget':'DreamSkin')+'-Setup-'+version+'-x64.exe');
 const stagedInstaller=path.join(stage,path.basename(target));
 execFileSync(csc,[...common,'/r:System.IO.Compression.dll','/r:System.IO.Compression.FileSystem.dll','/win32icon:'+icon,'/main:SetupProgram','/resource:'+zip+',payload.zip','/out:'+stagedInstaller,versionFile,path.join(sources,'StartupSettings.cs'),path.join(sources,'HostConnection.cs'),path.join(sources,'SetupProgram.cs')],{stdio:'inherit'});
 fs.renameSync(stagedInstaller,target);
 console.log(target);
 }
}finally{
 const resolvedStage=fs.realpathSync(stage);
 if(path.dirname(resolvedStage)!==stageParent||!path.basename(resolvedStage).startsWith('installer-stage-'))throw Error('Unexpected installer staging directory: '+resolvedStage);
 fs.rmSync(resolvedStage,{recursive:true,force:true});
}

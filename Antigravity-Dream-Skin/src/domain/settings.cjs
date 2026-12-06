const os=require("node:os"),path=require("node:path"),{readJson,writeJson,finite,bool}=require("../../../shared/storage.cjs");
const {wallId,builtin}=require("./wallpaper-library.cjs");
const validId=value=>typeof value==="string"&&wallId.test(value);
const styles=["transparent","dark-tint","glass","liquid"];
const appearance={edgeInset:0,wallpaperBlur:0,glassBlur:18,cardOpacity:60,sidebarOpacity:76,sidebarTransparent:true,composerStyle:"glass"};
const DEFAULT_SETTINGS={enabled:false,outputMode:"transparent",positionX:50,positionY:50,zoom:1,fit:"adaptive",scrim:12,opacity:55,wallpaperId:builtin,fallbackWall:builtin,weOnlyWhenRunning:false,favorites:[],wallPresets:{},...appearance,protectEditor:true,protectTerminal:true};
class DreamSkinSettings{
 constructor(file=path.join(os.homedir(),".antigravity-dream-skin/settings.json")){this.filePath=file;this.data=this.sanitize(readJson(file,DEFAULT_SETTINGS));}
 sanitize(v){return{...DEFAULT_SETTINGS,outputMode:styles.includes(v.outputMode)?v.outputMode:"transparent",composerStyle:styles.includes(v.composerStyle)?v.composerStyle:"glass",wallpaperId:validId(v.wallpaperId)?v.wallpaperId:builtin,fallbackWall:validId(v.fallbackWall)&&!v.fallbackWall.startsWith("we:")?v.fallbackWall:builtin,weOnlyWhenRunning:bool(v.weOnlyWhenRunning,false),favorites:[...new Set(Array.isArray(v.favorites)?v.favorites.filter(validId).slice(0,500):[])],wallPresets:Object.fromEntries(Object.entries(v.wallPresets||{}).filter(([id,preset])=>validId(id)&&preset&&typeof preset==="object").slice(0,500)),edgeInset:finite(v.edgeInset,0,0,60),wallpaperBlur:finite(v.wallpaperBlur,0,0,24),glassBlur:finite(v.glassBlur,18,0,24),cardOpacity:finite(v.cardOpacity,60,10,95),sidebarOpacity:finite(v.sidebarOpacity,76,0,95),sidebarTransparent:bool(v.sidebarTransparent,true),enabled:bool(v.enabled,false),positionX:finite(v.positionX,50,0,100),positionY:finite(v.positionY,50,0,100),zoom:finite(v.zoom,1,.6,2.2),fit:["cover","contain","adaptive"].includes(v.fit)?v.fit:"adaptive",scrim:finite(v.scrim,12,0,75),opacity:finite(v.opacity,55,0,100),protectEditor:true,protectTerminal:true};}
 update(v){this.data=this.sanitize({...this.data,...v});writeJson(this.filePath,this.data);return this.getAll();}
 get(k){return this.data[k];}getAll(){return{...this.data};}
}
module.exports={DreamSkinSettings,DEFAULT_SETTINGS};

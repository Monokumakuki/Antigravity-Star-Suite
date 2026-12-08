const {EventEmitter}=require("node:events"),{spawn}=require("node:child_process"),path=require("node:path");
function validBounds(value){return value&&["x","y","width","height"].every(key=>Number.isSafeInteger(value[key])&&Math.abs(value[key])<100000)&&value.width>0&&value.height>0;}
function characterPlacement(area,size,dimensions,left,top){
 const gap=(dimensions.width-size)/2;
 const visualX=Math.max(area.x,Math.min(area.x+area.width-size,left));
 const x=Math.round(Math.max(area.x,Math.min(area.x+area.width-dimensions.width,visualX-gap)));
 const y=Math.round(Math.max(area.y,Math.min(area.y+area.height-dimensions.height,top)));
 return{bounds:{...dimensions,x,y},artShift:visualX-x-gap,visualX};
}
function snapToEdges(area,size,height,visualX,y){
 const left=visualX-area.x,right=area.x+area.width-visualX-size,bottom=area.y+area.height-y-height;
 if(bottom<=120&&Math.min(left,right)<=120)return{visualX:left<right?area.x:area.x+area.width-size,y:area.y+area.height-height};
 return{visualX:left<40?area.x:right<40?area.x+area.width-size:visualX,y:bottom<40?area.y+area.height-height:y};
}
function widgetWidth(size){return Math.max(420,Math.ceil(size*1.76));}
function widgetHeight(size){return Math.round(size*1146/1372+340+Math.max(0,(size-220)*.95));}
function captureDesktopAnchor(area,size,visualX,topY,height){
 const width=widgetWidth(size);
 const placed=characterPlacement(area,size,{width,height},visualX,topY);
 const dock=Math.abs(placed.visualX-area.x)<=2?"left":Math.abs(placed.visualX+size-area.x-area.width)<=2?"right":"";
 const edgeX=dock||(placed.visualX+size/2>=area.x+area.width/2?"right":"left");
 const offsetX=edgeX==="right"?Math.max(0,Math.round(area.x+area.width-placed.visualX-size)):Math.max(0,Math.round(placed.visualX-area.x));
 const edgeY=placed.bounds.y+height/2>=area.y+area.height/2?"bottom":"top";
 const offsetY=edgeY==="bottom"?Math.max(0,Math.round(area.y+area.height-placed.bounds.y-height)):Math.max(0,Math.round(placed.bounds.y-area.y));
 return{...placed,dockSide:dock,facing:placed.visualX+size/2<area.x+area.width/2?"left":"right",patch:{x:placed.bounds.x,y:placed.bounds.y,desktopDock:dock,desktopEdgeX:edgeX,desktopEdgeY:edgeY,desktopOffsetX:offsetX,desktopOffsetY:offsetY}};
}
function desktopPlacement(area,settings){
 const size=settings.scale||220,dimensions={width:widgetWidth(size),height:widgetHeight(size)};
 let visualX=area.x+area.width-size,topY=area.y+area.height-dimensions.height;
 if(["left","right"].includes(settings.desktopDock)||(["left","right"].includes(settings.desktopEdgeX)&&["top","bottom"].includes(settings.desktopEdgeY))){
  if(settings.desktopDock==="left")visualX=area.x;
  else if(settings.desktopDock==="right")visualX=area.x+area.width-size;
  else if(settings.desktopEdgeX==="right")visualX=area.x+area.width-size-(Number.isFinite(settings.desktopOffsetX)?Math.max(0,settings.desktopOffsetX):0);
  else visualX=area.x+(Number.isFinite(settings.desktopOffsetX)?Math.max(0,settings.desktopOffsetX):0);
  if(settings.desktopEdgeY==="bottom")topY=area.y+area.height-dimensions.height-(Number.isFinite(settings.desktopOffsetY)?Math.max(0,settings.desktopOffsetY):0);
  else topY=area.y+(Number.isFinite(settings.desktopOffsetY)?Math.max(0,settings.desktopOffsetY):0);
 }else if(Number.isFinite(settings.x)&&Number.isFinite(settings.y)){
  const gap=(dimensions.width-size)/2;
  const clampedX=Math.round(Math.max(area.x,Math.min(area.x+area.width-dimensions.width,settings.x)));
  const clampedY=Math.round(Math.max(area.y,Math.min(area.y+area.height-dimensions.height,settings.y)));
  if(Math.abs(clampedX-area.x)<=4)visualX=area.x;
  else if(Math.abs(clampedX+dimensions.width-area.x-area.width)<=4)visualX=area.x+area.width-size;
  else visualX=clampedX+gap;
  topY=Math.abs(clampedY+dimensions.height-area.y-area.height)<=4?area.y+area.height-dimensions.height:clampedY;
 }
 const placed=characterPlacement(area,size,dimensions,visualX,topY);
 const dockSide=Math.abs(placed.visualX-area.x)<=2?"left":Math.abs(placed.visualX+size-area.x-area.width)<=2?"right":"";
 const facing=placed.visualX+size/2<area.x+area.width/2?"left":"right";
 return{...placed,dockSide,facing};
}
function hostPlacement(state,scale,offsetX=18,offsetY=18,dock=""){
 if(!["host","self"].includes(state.kind)||!validBounds(state.bounds))return null;
 const area=state.bounds;
 const effectiveScale=Math.floor(Math.min(scale,area.width/1.76,(area.height-340)*1372/1146,(area.height-340+220*.95)/(1146/1372+.95)));
 if(effectiveScale<140||area.width<widgetWidth(140))return null;
 const width=widgetWidth(effectiveScale),height=widgetHeight(effectiveScale);
 return{scale:effectiveScale,...characterPlacement(area,effectiveScale,{width,height},dock==="left"?area.x:dock==="right"?area.x+area.width-effectiveScale:area.x+area.width-effectiveScale-offsetX,area.y+area.height-height-offsetY)};
}
class ForegroundMonitor extends EventEmitter{
 constructor(){super();this.state={kind:"unknown",bounds:null};this.lastReport=0;}
 start(handle){
  if(process.platform!=="win32")return;
  if(this.child&&Date.now()-this.lastReport>5000)this.stop();
  if(this.child)return;
  this.lastReport=Date.now();
  const child=spawn(path.join(__dirname,"../native/ForegroundHost.exe"),[String(process.pid),...(handle?[handle.readBigUInt64LE().toString()]:[])],{windowsHide:true,stdio:["pipe","pipe","ignore"]});this.child=child;this.bound=!!handle;
  let pending="";
  child.stdout.on("data",chunk=>{
   if(this.child!==child)return;
   this.lastReport=Date.now();pending+=chunk.toString();let index;
   while((index=pending.indexOf("\n"))>=0){const line=pending.slice(0,index);pending=pending.slice(index+1);try{const state=JSON.parse(line);if(["host","self","other","unknown"].includes(state.kind)&&(!state.bounds||validBounds(state.bounds))){this.state=state;this.emit("change",state);}}catch{}}
   if(pending.length>8192)pending="";
  });
  const ended=()=>{if(this.child!==child)return;this.child=null;this.state={kind:"unknown",bounds:null};this.emit("change",this.state);};
  child.on("error",ended);child.on("exit",ended);
 }
 stop(){const child=this.child;this.child=null;if(child&&!this.bound){child.kill();return;}if(child){child.stdin.end("detach\n");const timer=setTimeout(()=>child.kill(),1000);timer.unref();}this.state={kind:"unknown",bounds:null};}
}
module.exports={ForegroundMonitor,hostPlacement,validBounds,characterPlacement,snapToEdges,widgetWidth,widgetHeight,captureDesktopAnchor,desktopPlacement};

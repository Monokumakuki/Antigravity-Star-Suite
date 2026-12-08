(function(root){
 class Personality{
  constructor(lines,random=Math.random,now=Date.now){this.lines=lines;this.random=random;this.now=now;this.previous=new Map();this.nextEggAt=now()+60000;this.nextAmbientAt=now()+18000;}
  say(state){const choices=this.lines[state]||this.lines.idle||["哼，本喵在呢。"];const available=choices.filter(line=>line!==this.previous.get(state));const pool=available.length?available:choices;const line=pool[Math.floor(this.random()*pool.length)%pool.length];this.previous.set(state,line);return line;}
  reaction(context,manual=false,clicked=false){
   if(!context.enabled||context.hidden||context.busy||!["idle","offline"].includes(context.state))return null;
   const now=this.now();if(!manual&&((!clicked&&now<this.nextEggAt)||this.random()>=.15))return null;
   this.nextEggAt=now+180000;return this.random()<.5?"proud":"crying";
  }
  ambientCue(context){
   if(!context.enabled||context.hidden||context.busy||!["idle","offline","warning"].includes(context.state))return null;
   const now=this.now();
   if(now<this.nextAmbientAt)return null;
   if(this.random()>=.42)return null;
   this.nextAmbientAt=now+42000;
   const pool=["sweat","sweat","sticker-melt","sticker-yawn","sticker-question","sticker-idea","sticker-orbit","sticker-laugh","proud"];
   pool.push("sticker-question-drop","sticker-exclamation","sticker-catch-star","sticker-low-battery",
    "sticker-star-flag","sticker-pause","sticker-peek-note","sticker-firefighter","sticker-loading","sticker-tea");
   const filtered=pool.filter(item=>item!==this.lastAmbient);
   const pick=filtered[Math.floor(this.random()*filtered.length)%filtered.length]||"sweat";
   this.lastAmbient=pick;
   return pick;
  }
 }
 if(typeof module==="object"&&module.exports)module.exports={Personality};else root.StarPersonality=Personality;
})(typeof window==="object"?window:globalThis);

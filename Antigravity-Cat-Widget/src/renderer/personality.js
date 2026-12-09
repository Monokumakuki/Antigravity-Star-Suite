(function(root){
 const extraStickers=["question-drop","exclamation","catch-star","low-battery","star-flag","pause","peek-note","firefighter","loading","tea"];
 function approvedCues(reactions){
  return [...new Set([...Object.values(reactions||{}),...extraStickers.map(name=>"sticker-"+name),"proud"])];
 }
 class CueRotation{
  constructor(){this.used=new Set();this.last=null;}
  pick(pool,preferred=[],random=Math.random){
   let available=pool.filter(cue=>!this.used.has(cue));
   if(!available.length){this.used.clear();available=pool;}
   if(available.length>1)available=available.filter(cue=>cue!==this.last);
   const matching=preferred.filter(cue=>available.includes(cue));
   const choices=matching.length?matching:available;
   const cue=choices[Math.floor(random()*choices.length)%choices.length];
   if(cue){this.used.add(cue);this.last=cue;}
   return cue;
  }
 }
 class Personality{
  constructor(lines,random=Math.random,now=Date.now,reactions){this.lines=lines;this.random=random;this.now=now;this.previous=new Map();this.nextEggAt=now()+60000;this.nextAmbientAt=now()+18000;this.ambientPool=["sweat",...approvedCues(reactions)];this.ambientRotation=new CueRotation();}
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
   return this.ambientRotation.pick(this.ambientPool,[],this.random);
  }
 }
 if(typeof module==="object"&&module.exports)module.exports={Personality,CueRotation,approvedCues};else root.StarPersonality=Personality;
})(typeof window==="object"?window:globalThis);

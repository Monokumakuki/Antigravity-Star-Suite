function syncReplyStickers(assets) {
 const key="__starSuiteReplyStickers";
 if(window[key]) {
  if(assets)return true;
  window[key]();
 }
 if(!assets)return false;
 const feedback='button[aria-label="Good response"],button[aria-label*="helpful" i],button[aria-label*="Thumb" i],button[aria-label*="赞"]';
 const nativeSticker='img[alt^="agy-meme · "],img[src*="/agy-meme/assets/sticker/" i],img[src*="/agy-meme-data/images/" i]';
 const style=document.createElement("style");
 style.textContent=`
  :is(${nativeSticker}){width:auto!important;height:auto!important;max-width:70px!important;max-height:70px!important;object-fit:contain!important}
  [class~="group/media"]:has(> .border :is(${nativeSticker})){width:fit-content!important;max-width:70px!important}
  [class~="group/media"]:has(> .border :is(${nativeSticker})) > .italic{display:none!important}
 `;
 document.head.append(style);
 const scan=()=>{
  const actions=document.querySelectorAll('button[aria-label="Copy"],button[aria-label="复制"]');
  let index=0;
  for(const action of actions){
   if(action.closest('[class~="group/user-input-step"]'))continue;
   const footer=action.parentElement?.parentElement;
   if(!footer?.querySelector(feedback))continue;
   const source=assets[index++%assets.length];
   const fallback=footer.previousElementSibling?.matches('[data-star-reply-sticker]')?footer.previousElementSibling:null;
   let reply=footer.parentElement;
   let hasNativeSticker=false;
   const actionCount=footer.querySelectorAll(feedback).length;
   // The reply body and its action bar can be siblings several wrappers apart.
   for(let depth=0;reply&&depth<6;depth++,reply=reply.parentElement){
    if(reply.querySelectorAll(feedback).length!==actionCount)break;
    if([...reply.querySelectorAll(nativeSticker)].some(image=>!image.closest('[class~="group/user-input-step"]'))){hasNativeSticker=true;break;}
   }
   if(hasNativeSticker){fallback?.remove();continue;}
   if(fallback)continue;
   const sticker=document.createElement("img");
   sticker.dataset.starReplySticker="";
   sticker.alt="";
   sticker.src=source;
   sticker.style.cssText="display:block;width:70px;height:70px;object-fit:contain;margin:4px 0";
   footer.before(sticker);
  }
 };
 let timer;
 const observer=new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(scan,250);});
 observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["alt","src"]});
 window[key]=()=>{
  observer.disconnect();clearTimeout(timer);
  style.remove();
  document.querySelectorAll("[data-star-reply-sticker]").forEach(image=>image.remove());
  delete window[key];
 };
 scan();
 return true;
}
module.exports={syncReplyStickers};

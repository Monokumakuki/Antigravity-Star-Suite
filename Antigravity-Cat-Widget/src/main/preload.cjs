const{contextBridge,ipcRenderer}=require("electron");
contextBridge.exposeInMainWorld("widgetApi",{
 get:()=>ipcRenderer.invoke("widget:get"),save:v=>ipcRenderer.invoke("widget:settings",v),
 command:v=>ipcRenderer.send("widget:command",v),screenReply:text=>ipcRenderer.invoke("widget:screen-reply",text),pointer:v=>ipcRenderer.invoke("widget:pointer",v),
 hit:v=>ipcRenderer.send("widget:hit",v),hitRegions:regions=>ipcRenderer.send("widget:hit-regions",regions),audio:v=>ipcRenderer.invoke("widget:audio",v),
 onCursorHit:callback=>{const h=(_event,point)=>callback(point);ipcRenderer.on("widget:cursor-hit",h);return()=>ipcRenderer.removeListener("widget:cursor-hit",h);},
 onPointerReset:callback=>{const h=()=>callback();ipcRenderer.on("widget:pointer-reset",h);return()=>ipcRenderer.removeListener("widget:pointer-reset",h);},
 onSyncPointer:callback=>{const h=()=>callback();ipcRenderer.on("widget:sync-pointer",h);return()=>ipcRenderer.removeListener("widget:sync-pointer",h);},
 subscribe:callback=>{const h=(_e,data)=>callback(data);ipcRenderer.on("widget:snapshot",h);return()=>ipcRenderer.removeListener("widget:snapshot",h);},
 onStep:callback=>{const h=(_e,data)=>callback(data);ipcRenderer.on("widget:step",h);return()=>ipcRenderer.removeListener("widget:step",h);},
 onQuotaPopup:callback=>{const h=(_e,data)=>callback(data);ipcRenderer.on("widget:quota-popup",h);return()=>ipcRenderer.removeListener("widget:quota-popup",h);},
 onReaction:callback=>{const h=()=>callback();ipcRenderer.on("widget:reaction",h);return()=>ipcRenderer.removeListener("widget:reaction",h);}
});

contextBridge.exposeInMainWorld("dreamApi",{
 get:()=>ipcRenderer.invoke("dream:get"),save:value=>ipcRenderer.invoke("dream:save",value),
 wall:(action,value)=>ipcRenderer.invoke("dream:wall",action,value),previewOpacity:value=>ipcRenderer.send("dream:opacity",value),refresh:()=>ipcRenderer.invoke("dream:refresh"),
 quit:()=>ipcRenderer.send("dream:quit"),
 onPreviewVisibility:callback=>ipcRenderer.on("dream:preview-visible",(_event,visible)=>{callback(visible);}),
 subscribe:callback=>{const handler=(_event,data)=>callback(data);ipcRenderer.on("dream:state",handler);return()=>ipcRenderer.removeListener("dream:state",handler);}
});

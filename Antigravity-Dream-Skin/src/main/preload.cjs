const{contextBridge,ipcRenderer}=require("electron");
contextBridge.exposeInMainWorld("dreamApi",{
 wall:(action,value)=>ipcRenderer.invoke("dream:wall",action,value),
 get:()=>ipcRenderer.invoke("dream:get"),
 save:v=>ipcRenderer.invoke("dream:save",v),
 previewOpacity:value=>ipcRenderer.send("dream:opacity",value),
 refresh:()=>ipcRenderer.invoke("dream:refresh"),
 quit:()=>ipcRenderer.send("dream:quit"),
 onPreviewVisibility:callback=>{ipcRenderer.on("dream:preview-visible",(_event,visible)=>callback(visible));},
 subscribe:callback=>{const handler=(_event,data)=>callback(data);ipcRenderer.on("dream:state",handler);return()=>ipcRenderer.removeListener("dream:state",handler);}
});

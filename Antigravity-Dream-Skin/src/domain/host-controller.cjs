const fs = require("node:fs");
const { discover, Cdp } = require("../../../shared/host.cjs");
const { installTheme } = require("../host/theme.cjs");
class HostController {
  constructor(loader, onStatus, options = {}) {
    this.owner = require("node:crypto").randomUUID();
    this.loader = loader;
    this.resolveMedia = options.resolveMedia;
    this.onStatus = onStatus;
    this.discover = options.discover || discover;
    this.createClient = options.createClient || (url => new Cdp(url));
    this.hint = options.hint || (() => null);
    this.client = null;
    this.settings = { enabled: false };
    this.status = { connected: false, applied: false, message: "等待连接 Antigravity" };
    this.signature = null;
    this.revision = 0;
  }
  report(value) {
    this.status = { ...this.status, ...value };
    try { this.onStatus(this.status); } catch (error) {
      console.warn("皮肤状态通知失败：", error.message);
    }
  }
  tick() {
    if (this.stopping) return Promise.resolve();
    if (!this.inflight) {
      this.inflight = this.drain().finally(() => { this.inflight = null; });
    }
    return this.inflight;
  }
  async drain() {
    let revision;
    do {
      revision = this.revision;
      await this.runTick(revision);
    } while (!this.stopping && revision !== this.revision);
  }
  async runTick(revision) {
    const settings = { ...this.settings };
    try {
      if (!this.client || this.client.closed) {
        const found = await this.discover();
        if (!found) {
          this.report({ connected: false, applied: false, message: this.hint() || "请先打开 Antigravity，检测到后自动连接" });
          return;
        }
        this.client = this.createClient(found.target.webSocketDebuggerUrl);
        this.signature = null;
      }
      const current = await this.client.evaluate(
        "({ready:document.readyState,themed:!!window.__agyDreamSkinV2?.status().applied,mediaKey:window.__agyDreamSkinV2?.status().mediaKey,owner:window.__agyDreamSkinV2?.owner})"
      );
      if (revision !== this.revision || this.stopping) return;
      if (!settings.enabled) {
        if (current.themed && current.owner === this.owner) {
          await this.client.evaluate("window.__agyDreamSkinV2?.destroy()");
        }
        this.signature = null;
        this.report({
          connected: true, applied: false,
          message: current.themed && current.owner !== this.owner
            ? "已连接 · 当前实例未启用，另一个皮肤实例正在运行"
            : "已连接 · 皮肤已关闭，宿主恢复原样"
        });
        return;
      }
      if (current.themed && current.owner !== this.owner) {
        this.report({ connected: true, applied: false, message: "已连接 · 皮肤由另一个运行实例管理" });
        return;
      }
      const media = this.resolveMedia ? await this.resolveMedia(settings) : null;
      if (revision !== this.revision || this.stopping) return;
      const signature = JSON.stringify([settings, media?.id, media?.file, media?.stamp]);

      if (!current.themed || signature !== this.signature) {
        const paint=async (item,existing=false)=>{
          const payload={...this.loader.payload(settings,item),owner:this.owner};
          if(existing){delete payload.image;delete payload.video;}
          return this.client.evaluate("("+installTheme.toString()+")("+JSON.stringify(payload)+")");
        };
        let result,shown=media;
        try{
          if(media?.kind==="video"&&current.mediaKey===media.stamp&&current.themed){
            result=await paint({...media,staged:true},true);
          }else if(media?.kind==="video"&&media.size<=180*1024*1024){
            this.report({connected:true,applied:current.themed,message:"正在准备视频壁纸 · "+media.label});
            result=await this.stageVideo(media,paint);
          }else if(media?.kind==="video")throw Error("视频超过宿主播放上限");
          else result=await paint(media,current.themed&&current.mediaKey===media?.stamp);
        }catch(error){
          if(media?.kind!=="video"||!media.poster||media.poster===media.file)throw error;
          shown={...media,file:media.poster,stamp:media.stamp+"-poster",kind:"image",previewFallback:true};
          result=await paint(shown,current.themed&&current.mediaKey===shown.stamp);
        }
        this.signature = signature;
        this.report({
          connected: true, ...result,
          message: result.applied ? "已应用到 Antigravity"+(shown?" · "+shown.label+(shown.previewFallback?"（预览图）":""):"") : result.reason==="unsupported-root"
              ? "已连接 · 当前宿主布局未识别"+(result.build?" · "+result.build:"")+"，皮肤暂未应用"
              : "宿主布局已变化，等待重新应用"
        });
      }
    } catch (error) {
      this.client?.close();
      this.client = null;
      this.signature = null;
      this.report({ connected: false, applied: false, message: "暂未接入：" + error.message });
    }
  }
  async previewOpacity(value){
    this.pendingOpacity=value;
    if(this.previewingOpacity)return;
    this.previewingOpacity=true;
    try{
      while(this.pendingOpacity!==undefined&&!this.stopping){
        const next=this.pendingOpacity;
        this.pendingOpacity=undefined;
        const client=this.client;
        if(!this.settings.enabled||!client||client.closed)continue;
        await client.evaluate("window.__agyDreamSkinV2?.owner==="+JSON.stringify(this.owner)+"&&window.__agyDreamSkinV2.setOpacity("+next/100+")");
      }
    }catch{}finally{this.previewingOpacity=false;}
  }
  async stageVideo(media,paint){
    const owner=JSON.stringify(this.owner);
    await this.client.evaluate("window.__agyDreamStagedVideo={owner:"+owner+",parts:[]};true");
    try{
      for await(const chunk of fs.createReadStream(media.file,{highWaterMark:3*1024*1024})){
        if(this.stopping)throw Error("取消壁纸加载");
        const bytes=JSON.stringify(chunk.toString("base64"));
        await this.client.evaluate("window.__agyDreamStagedVideo.parts.push(Uint8Array.fromBase64("+bytes+"));true");
      }
      return await paint({...media,staged:true});
    }finally{
      try{await this.client.evaluate("if(window.__agyDreamStagedVideo?.owner==="+owner+")delete window.__agyDreamStagedVideo;true");}catch{}
    }
  }
  start(settings) {
    clearInterval(this.timer);
    this.stopping = false;
    this.update(settings);
    this.timer = setInterval(() => this.tick(), 2500);
  }
  update(settings) {
    this.settings = { ...settings };
    this.revision++;
    return this.tick();
  }
  async stop() {
    this.stopping = true;
    clearInterval(this.timer);
    try { await this.inflight; } catch {}
    try {
      if (this.client && !this.client.closed) {
        await this.client.evaluate("window.__agyDreamSkinV2?.owner===" + JSON.stringify(this.owner) + " ? window.__agyDreamSkinV2.destroy() : null");
      }
    } catch {}
    this.client?.close();
  }
}
module.exports = { HostController };

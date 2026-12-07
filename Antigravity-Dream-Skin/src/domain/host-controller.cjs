const fs = require("node:fs");
const { discover, Cdp } = require("../../../shared/host.cjs");
const { installTheme } = require("../host/theme.cjs");
const { syncReplyStickers } = require("../host/reply-stickers.cjs");
const path = require("node:path");
class HostController {
  constructor(loader, onStatus, options = {}) {
    this.owner = require("node:crypto").randomUUID();
    this.loader = loader;
    this.resolveMedia = options.resolveMedia;
    this.assistantStickers = options.assistantStickers;
    this.onStatus = onStatus;
    this.discover = options.discover || discover;
    this.createClient = options.createClient || (url => new Cdp(url));
    this.hint = options.hint || (() => null);
    this.connections = new Map();
    this.settings = { enabled: false };
    this.status = { connected: false, applied: false, message: "等待连接 Antigravity" };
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
    const found = await this.discover();
    if (revision !== this.revision || this.stopping) return;
    const targets = found?.targets || (found?.target ? [found.target] : []);
    const urls = new Set(targets.map(target => target.webSocketDebuggerUrl));
    for (const [url, connection] of this.connections) {
      if (!urls.has(url) || connection.client.closed) {
        connection.client.close();
        this.connections.delete(url);
      }
    }
    if (!urls.size) {
      this.report({connected:false,applied:false,message:this.hint() || "请先打开 Antigravity，检测到后自动连接"});
      return;
    }
    let media;
    try {
      media = settings.enabled && this.resolveMedia ? await this.resolveMedia(settings) : null;
    } catch (error) {
      if (revision === this.revision) this.report({connected:true,applied:false,message:"壁纸读取失败 · "+error.message});
      return;
    }
    if (revision !== this.revision || this.stopping) return;
    const statuses = await Promise.all([...urls].map(url => {
      if (!this.connections.has(url)) this.connections.set(url,{client:this.createClient(url),signature:null});
      return this.applyTarget(this.connections.get(url), settings, media, revision);
    }));
    if (revision !== this.revision || this.stopping) return;
    const applied = statuses.filter(status => status?.applied).length;
    const status = statuses.find(status => !status?.applied) || statuses[0];
    if (status) this.report({...status,applied:applied===urls.size,message:urls.size>1&&settings.enabled?
      `已应用 ${applied}/${urls.size} 个 Antigravity 窗口 · ${status.message}`:status.message});
  }
  async applyTarget(connection, settings, media, revision) {
    const {client}=connection;
    try {
      const current = await client.evaluate(
        "({ready:document.readyState,themed:!!window.__agyDreamSkinV2?.status().applied,mediaKey:window.__agyDreamSkinV2?.status().mediaKey,owner:window.__agyDreamSkinV2?.owner})"
      );
      if (revision !== this.revision || this.stopping) return;
      if(this.assistantStickers){
        const enabled=this.assistantStickers()===true;
        const installed=await client.evaluate("!!window.__starSuiteReplyStickers");
        if(enabled!==installed){
          if(enabled&&!this.stickerAssets){
            const dir=path.join(__dirname,"../../assets/reply-stickers");
            this.stickerAssets=fs.readdirSync(dir).filter(name=>/^\d{2}\.webp$/.test(name)).sort()
              .map(name=>"data:image/webp;base64,"+fs.readFileSync(path.join(dir,name)).toString("base64"));
            if(this.stickerAssets.length!==64)throw Error("内置表情包不完整");
          }
          await client.evaluate("("+syncReplyStickers.toString()+")("+JSON.stringify(enabled?this.stickerAssets:null)+")");
        }
      }
      if (!settings.enabled) {
        if (current.themed && current.owner === this.owner) {
          await client.evaluate("window.__agyDreamSkinV2?.destroy()");
        }
        connection.signature = null;
        return {
          connected: true, applied: false,
          message: current.themed && current.owner !== this.owner
            ? "已连接 · 当前实例未启用，另一个皮肤实例正在运行"
            : "已连接 · 皮肤已关闭，宿主恢复原样"
        };
      }
      if (current.themed && current.owner !== this.owner) {
        return { connected: true, applied: false, message: "已连接 · 皮肤由另一个运行实例管理" };
      }
      if (revision !== this.revision || this.stopping) return;
      const signature = JSON.stringify([settings, media?.id, media?.file, media?.stamp]);

      if (!current.themed || signature !== connection.signature || current.mediaKey!==connection.mediaKey) {
        const paint=async (item,existing=false)=>{
          const payload={...this.loader.payload(settings,item),owner:this.owner};
          if(existing){delete payload.image;delete payload.video;delete payload.html;delete payload.glassPoster;}
          return client.evaluate("("+installTheme.toString()+")("+JSON.stringify(payload)+")");
        };
        let result,shown=media;
        try{
          if(media?.kind==="video"&&current.mediaKey===media.stamp&&current.themed){
            result=await paint({...media,staged:true},true);
          }else if(media?.kind==="video"&&media.size<=180*1024*1024){
            result=await this.stageVideo(client,media,paint,revision);
          }else if(media?.kind==="video")throw Error("视频超过宿主播放上限");
          else result=await paint(media,current.themed&&current.mediaKey===media?.stamp);
        }catch(error){
          if(revision!==this.revision||this.stopping)return;
          if(media?.kind!=="video"||!media.poster||media.poster===media.file)throw error;
          if(current.themed){
            connection.signature=signature;
            connection.mediaKey=current.mediaKey;
            connection.status={connected:true,applied:true,message:"视频加载失败，已保留当前壁纸 · "+error.message};
            return connection.status;
          }
          shown={...media,file:media.poster,stamp:media.stamp+"-poster",kind:"image",previewFallback:true};
          result=await paint(shown,current.themed&&current.mediaKey===shown.stamp);
        }
        connection.signature = signature;
        connection.mediaKey = shown?.stamp;
        connection.status = {
          connected: true, ...result,
          message: result.applied ? "已应用到 Antigravity"+(shown?" · "+shown.label+(shown.previewFallback?"（预览图）":""):"") : result.reason==="unsupported-root"
              ? "已连接 · 当前宿主布局未识别"+(result.build?" · "+result.build:"")+"，皮肤暂未应用"
              : "宿主布局已变化，等待重新应用"
        };
      }
      return connection.status;
    } catch (error) {
      client.close();
      return { connected: false, applied: false, message: "暂未接入：" + error.message };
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
        if(!this.settings.enabled)continue;
        await Promise.allSettled([...this.connections.values()].filter(({client})=>!client.closed).map(({client})=>
          client.evaluate("window.__agyDreamSkinV2?.owner==="+JSON.stringify(this.owner)+"&&window.__agyDreamSkinV2.setOpacity("+next/100+")")));
      }
    }catch{}finally{this.previewingOpacity=false;}
  }
  async stageVideo(client,media,paint,revision){
    const owner=JSON.stringify(this.owner);
    await client.evaluate("window.__agyDreamStagedVideo={owner:"+owner+",parts:[]};true");
    try{
      let batch=[],index=0;
      for await(const chunk of fs.createReadStream(media.file,{highWaterMark:3*1024*1024})){
        if(this.stopping||revision!==this.revision)throw Error("取消壁纸加载");
        const bytes=JSON.stringify(chunk.toString("base64"));
        batch.push(client.evaluate("window.__agyDreamStagedVideo.parts["+index+"]=Uint8Array.fromBase64("+bytes+");true").catch(error=>error));
        index++;
        if(batch.length===3){
          const failure=(await Promise.all(batch)).find(result=>result instanceof Error);
          if(failure)throw failure;
          batch=[];
        }
      }
      const failure=(await Promise.all(batch)).find(result=>result instanceof Error);
      if(failure)throw failure;
      if(this.stopping||revision!==this.revision)throw Error("取消壁纸加载");
      return await paint({...media,staged:true});
    }finally{
      try{await client.evaluate("if(window.__agyDreamStagedVideo?.owner==="+owner+")delete window.__agyDreamStagedVideo;true");}catch{}
    }
  }
  start(settings) {
    clearTimeout(this.timer);
    this.stopping = false;
    const started=Date.now();
    const schedule=()=>{
      if(this.stopping)return;
      const starting=this.settings.enabled&&!this.status.applied&&Date.now()-started<20000;
      this.timer=setTimeout(()=>this.tick().finally(schedule),starting?300:2500);
    };
    this.update(settings).finally(schedule);
  }
  update(settings) {
    this.settings = { ...settings };
    this.revision++;
    return this.tick();
  }
  async stop() {
    this.stopping = true;
    clearTimeout(this.timer);
    try { await this.inflight; } catch {}
    await Promise.allSettled([...this.connections.values()].map(async ({client})=>{
      try {
        if (!client.closed) await client.evaluate((this.assistantStickers?"window.__starSuiteReplyStickers?.();":"")+"window.__agyDreamSkinV2?.owner===" + JSON.stringify(this.owner) + " ? window.__agyDreamSkinV2.destroy() : null");
      } finally {client.close();}
    }));
    this.connections.clear();
  }
}
module.exports = { HostController };

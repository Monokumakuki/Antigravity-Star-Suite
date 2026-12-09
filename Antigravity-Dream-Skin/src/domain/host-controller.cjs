const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { discover, Cdp } = require("../../../shared/host.cjs");
const { installTheme } = require("../host/theme.cjs");
const { syncReplyStickers } = require("../host/reply-stickers.cjs");
const { installFileLinks } = require("../host/file-links.cjs");
const { AssetServer } = require("./asset-server.cjs");

function defaultDevToolsDir() {
  if (process.platform === "darwin") return path.join(os.homedir(), "Library/Application Support/Antigravity");
  if (process.platform === "win32") return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData/Roaming"), "Antigravity");
  return path.join(os.homedir(), ".config/Antigravity");
}

class HostController {
  constructor(loader, onStatus, options = {}) {
    this.owner = require("node:crypto").randomUUID();
    this.loader = loader;
    this.resolveMedia = options.resolveMedia;
    this.assistantStickers = options.assistantStickers;
    this.fileAction = options.fileAction;
    this.onStatus = onStatus;
    this.discover = options.discover || discover;
    this.createClient = options.createClient || (url => new Cdp(url));
    this.hint = options.hint || (() => null);
    this.assetServer = options.assetServer !== undefined ? options.assetServer : (options.createClient ? null : new AssetServer());
    this.watchDir = !options.discover && !options.createClient ? defaultDevToolsDir() : null;
    this.watcher = null;
    this.watchDebounce = null;
    this.connections = new Map();
    this.settings = { enabled: false };
    this.status = { connected: false, applied: false, message: "等待连接 Antigravity" };
    this.revision = 0;
    this.fastUntil = 0;
    this.wasConnected = false;
    this.warming = null;
    this.warmedKey = "";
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
  wake(durationMs = 25000) {
    if (this.stopping) return Promise.resolve();
    this.fastUntil = Math.max(this.fastUntil, Date.now() + durationMs);
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    return this.tick().finally(() => {
      if (!this.timer && !this.stopping) this.scheduleNext();
    });
  }
  ensureWatcher() {
    if (this.watcher || !this.watchDir || this.stopping) return;
    try {
      if (!fs.existsSync(this.watchDir)) return;
      this.watcher = fs.watch(this.watchDir, { persistent: false }, (_event, filename) => {
        if (this.stopping || !this.settings.enabled || this.status.applied) return;
        if (filename && filename !== "DevToolsActivePort") return;
        clearTimeout(this.watchDebounce);
        this.watchDebounce = setTimeout(() => {
          this.watchDebounce = null;
          if (!this.stopping && this.settings.enabled && !this.status.applied) void this.wake(15000);
        }, 20);
        this.watchDebounce.unref?.();
      });
      this.watcher.on("error", () => {
        try { this.watcher?.close(); } catch {}
        this.watcher = null;
      });
      this.watcher.unref?.();
    } catch {}
  }
  prewarm(settings) {
    if (!settings.enabled || !this.resolveMedia || this.stopping) return;
    const key = JSON.stringify([settings.wallpaperId, settings.fallbackWall, settings.weOnlyWhenRunning, settings.outputMode]);
    if (this.warmedKey === key || this.warming) return;
    this.warming = (async () => {
      try {
        const media = await this.resolveMedia(settings);
        if (this.assetServer && media?.file) {
          await this.assetServer.ensureStarted();
          await this.buildPayload(settings, media, true);
        }
        this.warmedKey = key;
      } catch {} finally {
        this.warming = null;
      }
    })();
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
    this.ensureWatcher();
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
      if (this.wasConnected) {
        this.wasConnected = false;
        this.fastUntil = Math.max(this.fastUntil, Date.now() + 20000);
      }
      this.prewarm(settings);
      this.report({connected:false,applied:false,message:this.hint() || "请先打开 Antigravity，检测到后自动连接"});
      return;
    }
    this.wasConnected = true;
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
  async buildPayload(settings, media, useUrls) {
    if (!useUrls || !this.assetServer || !media?.file) {
      return this.loader.payload(settings, media);
    }
    await this.assetServer.ensureStarted();
    const base = this.loader.payload(settings, media, { inline: false });
    const stamp = media.stamp || base.mediaKey;
    if (media.kind === "html") {
      base.htmlUrl = this.assetServer.registerFile(media.file, stamp, "html", "text/html; charset=utf-8");
      if (media.poster && fs.existsSync(media.poster)) {
        base.posterUrl = this.assetServer.registerFile(media.poster, stamp + ":poster", "image");
      }
      return base;
    }
    if (media.kind === "video") {
      base.videoUrl = this.assetServer.registerFile(media.file, stamp, "video", media.mime);
      if (media.poster && fs.existsSync(media.poster)) {
        base.posterUrl = this.assetServer.registerFile(media.poster, stamp + ":poster", "image");
      }
      return base;
    }
    const size = media.size ?? (() => { try { return fs.statSync(media.file).size; } catch { return 0; } })();
    if (size > 128 * 1024) {
      base.imageUrl = this.assetServer.registerFile(media.file, stamp, "image", media.mime);
      return base;
    }
    return this.loader.payload(settings, media);
  }
  async syncStickers(client) {
    if (!this.assistantStickers) return;
    const enabled = this.assistantStickers() === true;
    const expectedOrigin = this.assetServer ? this.assetServer.urlFor("stickers/") : "inline";
    const state = await client.evaluate("({installed:!!window.__starSuiteReplyStickers,origin:window.__starSuiteStickerOrigin||null})");
    if (enabled && state.installed && state.origin === expectedOrigin) return;
    if (!enabled && !state.installed) return;
    let payload = null;
    if (enabled) {
      const dir = path.join(__dirname, "../../assets/reply-stickers");
      if (this.assetServer) {
        await this.assetServer.ensureStarted();
        payload = this.assetServer.registerStickers(dir);
      } else {
        if (!this.stickerAssets) {
          this.stickerAssets = fs.readdirSync(dir).filter(name => /^\d{2}\.webp$/.test(name)).sort()
            .map(name => "data:image/webp;base64," + fs.readFileSync(path.join(dir, name)).toString("base64"));
          if (this.stickerAssets.length !== 64) throw Error("内置表情包不完整");
        }
        payload = this.stickerAssets;
      }
    }
    await client.evaluate("window.__starSuiteStickerOrigin=" + (enabled ? JSON.stringify(expectedOrigin) : "null") + ";(" + syncReplyStickers.toString() + ")(" + JSON.stringify(payload) + ")");
  }
  async applyTarget(connection, settings, media, revision) {
    const {client}=connection;
    try {
      const current = await client.evaluate(
        "({ready:document.readyState,themed:!!window.__agyDreamSkinV2?.status().applied,mediaKey:window.__agyDreamSkinV2?.status().mediaKey,owner:window.__agyDreamSkinV2?.owner,hasRoot:!!((document.querySelector('#root,#app,#agy-app,main')?.getBoundingClientRect().height||0)>innerHeight*.4||[...(document.body?.children||[])].some(el=>!el.id.startsWith('agy-dream')&&el.getBoundingClientRect().height>innerHeight*.4))})"
      );
      if (revision !== this.revision || this.stopping) return;
      if(this.fileAction)await this.syncFileLinks(connection).catch(()=>{});
      if (!settings.enabled) {
        await this.syncStickers(client).catch(() => {});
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
      if (!current.themed && current.hasRoot === false) {
        return { connected: true, applied: false, reason: "unsupported-root", message: "已连接 · 等待宿主界面布局就绪" };
      }
      if (revision !== this.revision || this.stopping) return;
      const signature = JSON.stringify([settings, media?.id, media?.file, media?.stamp]);

      if (!current.themed || signature !== connection.signature || current.mediaKey!==connection.mediaKey) {
        const paint=async (item,existing=false,useUrls=!!this.assetServer)=>{
          const raw=existing
            ? this.loader.payload(settings,item,{inline:false})
            : await this.buildPayload(settings,item,useUrls);
          const payload={...raw,owner:this.owner};
          if(existing){delete payload.image;delete payload.imageUrl;delete payload.video;delete payload.videoUrl;delete payload.html;delete payload.htmlUrl;delete payload.posterUrl;delete payload.glassPoster;}
          return client.evaluate("("+installTheme.toString()+")("+JSON.stringify(payload)+")");
        };
        let result,shown=media;
        try{
          if(media?.kind==="video"&&current.mediaKey===media.stamp&&current.themed){
            result=await paint({...media,staged:true},true,false);
          }else if(media?.kind==="video"&&this.assetServer){
            try{
              result=await paint(media,false,true);
            }catch(error){
              if(revision!==this.revision||this.stopping||/解码失败/.test(error.message))throw error;
              if(media.size<=180*1024*1024)result=await this.stageVideo(client,media,(item,ex)=>paint(item,ex,false),revision);
              else throw Error("视频超过宿主播放上限");
            }
          }else if(media?.kind==="video"&&media.size<=180*1024*1024){
            result=await this.stageVideo(client,media,(item,ex)=>paint(item,ex,false),revision);
          }else if(media?.kind==="video")throw Error("视频超过宿主播放上限");
          else{
            const sameMedia=current.themed&&current.mediaKey===media?.stamp;
            try{
              result=await paint(media,sameMedia,!!this.assetServer);
            }catch(error){
              if(!this.assetServer||sameMedia||revision!==this.revision||this.stopping)throw error;
              result=await paint(media,false,false);
            }
          }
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
          result=await paint(shown,current.themed&&current.mediaKey===shown.stamp,!!this.assetServer);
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
      if (this.assistantStickers && revision === this.revision && !this.stopping) {
        void this.syncStickers(client).catch(() => {});
      }
      return connection.status;
    } catch (error) {
      client.close();
      return { connected: false, applied: false, message: "暂未接入：" + error.message };
    }
  }
  async syncFileLinks(connection){
    const {client}=connection;
    if(!connection.fileBinding){
      const name="__starFileAction_"+this.owner.replace(/-/g,"");
      client.onBinding=event=>{
        if(event.name!==name||typeof event.payload!=="string"||event.payload.length>8192)return;
        const input=JSON.parse(event.payload);
        if(!["preview","reveal"].includes(input.action)||typeof input.uri!=="string")return;
        void Promise.resolve(this.fileAction(input)).catch(()=>{});
      };
      await client.send("Runtime.addBinding",{name});
      connection.fileBinding=name;
    }
    await client.evaluate(`(${installFileLinks.toString()})(${JSON.stringify(connection.fileBinding)})`);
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
  scheduleNext() {
    if (this.stopping) return;
    let delay = 2500;
    if (this.settings.enabled && !this.status.applied) {
      if (this.status.connected) delay = 120;
      else if (Date.now() < this.fastUntil) delay = 180;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.tick().finally(() => this.scheduleNext());
    }, delay);
    this.timer.unref?.();
  }
  start(settings) {
    clearTimeout(this.timer);
    this.timer = null;
    this.stopping = false;
    this.fastUntil = Date.now() + 25000;
    this.ensureWatcher();
    this.update(settings).finally(() => this.scheduleNext());
  }
  update(settings) {
    this.settings = { ...settings };
    this.revision++;
    if (this.settings.enabled && !this.status.applied) {
      this.fastUntil = Math.max(this.fastUntil, Date.now() + 20000);
    }
    return this.tick();
  }
  async stop() {
    this.stopping = true;
    clearTimeout(this.timer);
    this.timer = null;
    clearTimeout(this.watchDebounce);
    this.watchDebounce = null;
    try { this.watcher?.close(); } catch {}
    this.watcher = null;
    try { await this.inflight; } catch {}
    await Promise.allSettled([...this.connections.values()].map(async ({client})=>{
      try {
        if (!client.closed) await client.evaluate((this.fileAction?"window.__starSuiteFileLinks?.();":"")+(this.assistantStickers?"window.__starSuiteReplyStickers?.();":"")+"window.__agyDreamSkinV2?.owner===" + JSON.stringify(this.owner) + " ? window.__agyDreamSkinV2.destroy() : null");
      } finally {client.close();}
    }));
    this.connections.clear();
    if (this.assetServer) await this.assetServer.close();
  }
}
module.exports = { HostController };

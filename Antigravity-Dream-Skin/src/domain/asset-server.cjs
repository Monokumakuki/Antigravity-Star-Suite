"use strict";
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");

const CSP_META =
  '<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; script-src &apos;unsafe-inline&apos;; style-src &apos;unsafe-inline&apos;; img-src data: blob:; media-src data: blob:; connect-src data:">';
const RELAY_SCRIPT =
  '<script>addEventListener("message",e=>{if(e.source===parent&&e.data?.type==="star-wallpaper-move")dispatchEvent(new MouseEvent("mousemove",{clientX:e.data.x,clientY:e.data.y}));});(()=>{const n=window.requestAnimationFrame.bind(window);let d=false;window.requestAnimationFrame=cb=>n(t=>{const r=cb(t);if(!d){d=true;window.requestAnimationFrame=n;try{parent.postMessage({type:"star-wallpaper-ready"},"*");}catch{}}return r;});})();<\/script>';

const MIME_BY_EXT = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".m4v": "video/mp4",
  ".ogv": "video/ogg",
  ".html": "text/html; charset=utf-8",
};

function injectHeadHtml(raw) {
  return raw.replace(/<head(?:\s[^>]*)?>/i, head => head + CSP_META + RELAY_SCRIPT);
}

class AssetServer {
  constructor() {
    this.token = crypto.randomBytes(16).toString("hex");
    this.entries = new Map();
    this.stickersDir = null;
    this.stickerFiles = null;
    this.port = 0;
    this.server = null;
    this.starting = null;
    this.closed = false;
  }

  async ensureStarted() {
    if (this.closed) throw new Error("资源服务已关闭");
    if (this.port) return this.port;
    if (!this.starting) {
      this.starting = new Promise((resolve, reject) => {
        const server = http.createServer((req, res) => this.handle(req, res));
        server.once("error", error => {
          this.starting = null;
          reject(error);
        });
        server.listen(0, "127.0.0.1", () => {
          this.server = server;
          this.port = server.address().port;
          server.unref?.();
          resolve(this.port);
        });
      });
    }
    return this.starting;
  }

  urlFor(subpath) {
    return `http://127.0.0.1:${this.port}/${this.token}/${subpath}`;
  }

  keyFor(stamp) {
    return crypto.createHash("sha256").update(String(stamp)).digest("hex").slice(0, 20);
  }

  registerFile(file, stamp, kind, mimeOverride) {
    const ext = path.extname(file).toLowerCase();
    const mime = mimeOverride || MIME_BY_EXT[ext] || "application/octet-stream";
    const key = this.keyFor(stamp || file) + ext;
    if (!this.entries.has(key)) {
      if (this.entries.size >= 10) {
        const oldest = this.entries.keys().next().value;
        this.entries.delete(oldest);
      }
      let htmlBuffer = null;
      if (kind === "html") {
        htmlBuffer = Buffer.from(injectHeadHtml(fs.readFileSync(file, "utf8")), "utf8");
      }
      this.entries.set(key, { file, mime, kind, key, htmlBuffer });
    }
    return this.urlFor("media/" + key);
  }

  registerStickers(dir) {
    if (this.stickersDir !== dir || !this.stickerFiles) {
      const files = fs
        .readdirSync(dir)
        .filter(name => /^\d{2}\.webp$/.test(name))
        .sort();
      if (files.length !== 64) throw new Error("内置表情包不完整");
      this.stickersDir = dir;
      this.stickerFiles = files;
    }
    return this.stickerFiles.map(name => this.urlFor("stickers/" + name));
  }

  handle(req, res) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405);
      res.end();
      return;
    }
    const rawPath = String(req.url || "").split("?")[0];
    const prefix = "/" + this.token + "/";
    if (!rawPath.startsWith(prefix)) {
      res.writeHead(404);
      res.end();
      return;
    }
    const rel = rawPath.slice(prefix.length);
    if (rel.startsWith("stickers/")) {
      const name = rel.slice("stickers/".length);
      if (!this.stickersDir || !/^\d{2}\.webp$/.test(name)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const target = path.join(this.stickersDir, name);
      this.sendFile(req, res, target, "image/webp", `"${name}"`, "private, max-age=86400");
      return;
    }
    if (rel.startsWith("media/")) {
      const key = rel.slice("media/".length);
      const entry = this.entries.get(key);
      if (!entry) {
        res.writeHead(404);
        res.end();
        return;
      }
      if (entry.htmlBuffer) {
        const etag = `"${entry.key}"`;
        const headers = {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Length": entry.htmlBuffer.length,
          "Cache-Control": "private, max-age=3600",
          "Access-Control-Allow-Origin": "*",
          ETag: etag,
        };
        if (req.headers["if-none-match"] === etag) {
          res.writeHead(304, headers);
          res.end();
          return;
        }
        res.writeHead(200, headers);
        res.end(req.method === "HEAD" ? undefined : entry.htmlBuffer);
        return;
      }
      this.sendFile(req, res, entry.file, entry.mime, `"${entry.key}"`, "private, max-age=3600");
      return;
    }
    res.writeHead(404);
    res.end();
  }

  sendFile(req, res, filePath, mime, etag, cacheControl) {
    let stat;
    try {
      stat = fs.statSync(filePath);
      if (!stat.isFile()) throw new Error("not-file");
    } catch {
      res.writeHead(404);
      res.end();
      return;
    }
    const baseHeaders = {
      "Content-Type": mime,
      "Accept-Ranges": "bytes",
      "Cache-Control": cacheControl,
      "Access-Control-Allow-Origin": "*",
      ETag: etag,
    };
    if (req.headers["if-none-match"] === etag && !req.headers.range) {
      res.writeHead(304, baseHeaders);
      res.end();
      return;
    }
    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (!m || (!m[1] && !m[2])) {
        res.writeHead(416, { ...baseHeaders, "Content-Range": `bytes */${stat.size}` });
        res.end();
        return;
      }
      let start = m[1] ? Number(m[1]) : Math.max(0, stat.size - Number(m[2]));
      let end = m[1] && m[2] ? Math.min(stat.size - 1, Number(m[2])) : Math.min(start + 4 * 1024 * 1024 - 1, stat.size - 1);
      if (!m[1] && m[2]) end = stat.size - 1;
      if (start < 0 || start >= stat.size || end < start) {
        res.writeHead(416, { ...baseHeaders, "Content-Range": `bytes */${stat.size}` });
        res.end();
        return;
      }
      res.writeHead(206, {
        ...baseHeaders,
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Content-Length": end - start + 1,
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      fs.createReadStream(filePath, { start, end }).on("error", () => res.destroy()).pipe(res);
      return;
    }
    res.writeHead(200, { ...baseHeaders, "Content-Length": stat.size });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath).on("error", () => res.destroy()).pipe(res);
  }

  close() {
    this.closed = true;
    this.entries.clear();
    if (!this.server) return Promise.resolve();
    const server = this.server;
    this.server = null;
    this.port = 0;
    return new Promise(resolve => {
      try {
        server.closeAllConnections?.();
        server.close(() => resolve());
      } catch {
        resolve();
      }
    });
  }
}

module.exports = { AssetServer, injectHeadHtml };

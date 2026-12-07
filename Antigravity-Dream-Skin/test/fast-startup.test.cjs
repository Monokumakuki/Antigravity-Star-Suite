"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { AssetServer } = require("../src/domain/asset-server.cjs");
const { HostController } = require("../src/domain/host-controller.cjs");
const { DreamSkinThemeLoader } = require("../src/domain/theme-loader.cjs");

const root = path.resolve(__dirname, "..");
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "dream-fast-"));

test("AssetServer enforces loopback token auth, injects HTML hook, streams HTTP ranges, and serves stickers", async () => {
  const dir = tmpDir();
  const htmlFile = path.join(dir, "wall.html");
  const binFile = path.join(dir, "video.mp4");
  fs.writeFileSync(htmlFile, "<!doctype html><html><head><title>H5</title></head><body><canvas></canvas></body></html>");
  fs.writeFileSync(binFile, Buffer.from("0123456789abcdef"));

  const server = new AssetServer();
  const port = await server.ensureStarted();
  assert(port > 0);

  try {
    const htmlUrl = server.registerFile(htmlFile, "v1", "html");
    const videoUrl = server.registerFile(binFile, "v2", "video", "video/mp4");
    assert(htmlUrl.startsWith(`http://127.0.0.1:${port}/${server.token}/media/`));

    const badRes = await fetch(`http://127.0.0.1:${port}/wrong/media/test.html`);
    assert.equal(badRes.status, 404);

    const htmlRes = await fetch(htmlUrl);
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers.get("access-control-allow-origin"), "*");
    const etag = htmlRes.headers.get("etag");
    assert(etag);
    const body = await htmlRes.text();
    assert(body.includes("Content-Security-Policy"));
    assert(body.includes("star-wallpaper-ready"));

    const notMod = await fetch(htmlUrl, { headers: { "if-none-match": etag } });
    assert.equal(notMod.status, 304);

    const part = await fetch(videoUrl, { headers: { Range: "bytes=2-5" } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-range"), "bytes 2-5/16");
    assert.equal(await part.text(), "2345");

    const invalidRange = await fetch(videoUrl, { headers: { Range: "bytes=99-100" } });
    assert.equal(invalidRange.status, 416);

    const stickerUrls = server.registerStickers(path.join(root, "assets/reply-stickers"));
    assert.equal(stickerUrls.length, 64);
    const stickerRes = await fetch(stickerUrls[0]);
    assert.equal(stickerRes.status, 200);
    assert.equal(stickerRes.headers.get("content-type"), "image/webp");
  } finally {
    await server.close();
  }
});

test("ThemeLoader supports inline:false and HostController skips empty root then delivers HTML over AssetServer with fallback", async () => {
  const loader = new DreamSkinThemeLoader({ rootDir: root });
  const h5File = path.join(root, "assets/wallpapers/h5-wallpapers/carbon-c06/index.html");
  const media = {
    id: "h5:carbon-c06",
    kind: "html",
    label: "Carbon C06",
    file: h5File,
    stamp: "h5:carbon-c06:test",
    size: fs.statSync(h5File).size,
  };
  const lightPayload = loader.payload({ enabled: true, outputMode: "glass", wallpaperId: media.id }, media, { inline: false });
  assert.equal(lightPayload.html, undefined);
  assert.equal(lightPayload.image, null);
  assert.equal(lightPayload.video, null);
  assert.equal(lightPayload.mediaKey, "h5:carbon-c06:test");

  const server = new AssetServer();
  let hasRoot = false;
  let failUrlOnce = true;
  const calls = [];
  const statuses = [];
  const fakeClient = {
    closed: false,
    close() { this.closed = true; },
    async evaluate(expression) {
      calls.push(expression);
      if (expression.startsWith("({ready:")) {
        return { ready: "complete", themed: false, hasRoot };
      }
      if (expression.includes("installTheme")) {
        if (expression.includes("htmlUrl") && failUrlOnce) {
          failUrlOnce = false;
          throw new Error("URL load blocked in mock");
        }
        return { applied: true, mediaKey: media.stamp };
      }
      return null;
    },
  };

  const controller = new HostController(loader, status => statuses.push(status), {
    assetServer: server,
    discover: async () => ({ targets: [{ webSocketDebuggerUrl: "ws://127.0.0.1:1/page" }] }),
    createClient: () => fakeClient,
    resolveMedia: async () => media,
  });

  try {
    await controller.update({ enabled: true, wallpaperId: media.id, outputMode: "glass" });
    assert.equal(statuses.at(-1).reason, "unsupported-root");
    assert(!calls.some(expr => expr.includes("installTheme")));

    hasRoot = true;
    await controller.wake(5000);
    assert(controller.fastUntil > Date.now());
    assert.equal(statuses.at(-1).applied, true);
    const installCalls = calls.filter(expr => expr.includes("installTheme"));
    assert.equal(installCalls.length, 2);
    assert(installCalls[0].includes('"htmlUrl":'));
    assert(!installCalls[1].includes('"htmlUrl":'));
    assert(installCalls[1].includes('"html":'));
  } finally {
    await controller.stop();
  }
});

test("carbon-c06 preserves deferred secondary asset initialization and full offline render path", () => {
  const html = fs.readFileSync(path.join(root, "assets/wallpapers/h5-wallpapers/carbon-c06/index.html"), "utf8");
  assert(/<head(?:\s[^>]*)?>/i.test(html));
  assert(html.includes("function getDiaBgCache()"));
  assert(html.includes("function ensureBuffers()"));
  assert(html.includes("function loadSecondaryAssets()"));
  assert(html.includes('location.search.includes("render=1")'));
});

const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");

const framesDir = path.resolve(__dirname, "../Antigravity-Cat-Widget/assets/character-packs/gemini-star-v1/frames");
const scaledDir = path.join(framesDir, "scaled");
const frames = ["idle", "proud-v3", "sad-v3", "blink", "bite-soft", "hiss-soft"];
const stickersDir = path.resolve(__dirname, "../Antigravity-Cat-Widget/assets/ui/sticker-reactions");

async function build() {
  await fs.mkdir(scaledDir, { recursive: true });
  for (const frame of frames) {
    for (const width of [480, 768]) {
      await sharp(path.join(framesDir, frame + ".png"))
        .resize({ width, kernel: "lanczos3" })
        .webp({ lossless: true })
        .toFile(path.join(scaledDir, frame + "-" + width + ".webp"));
    }
  }
  for (const name of await fs.readdir(stickersDir)) {
    if (path.extname(name) !== ".png") continue;
    await sharp(path.join(stickersDir, name))
      .webp({ lossless: true })
      .toFile(path.join(stickersDir, path.parse(name).name + ".webp"));
  }
}

build().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

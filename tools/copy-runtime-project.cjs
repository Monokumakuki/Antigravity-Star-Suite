const fs = require("node:fs");
const path = require("node:path");

function copyRuntimeProject(source, destination) {
  for (const folder of ["src", "assets"]) {
    fs.cpSync(path.join(source, folder), path.join(destination, folder), {
      recursive: true,
      filter: file => {
        const relative = path.relative(source, file).split(path.sep).join("/");
        if (/^assets\/character-packs\/gemini-star-v1\/frames\/(?:proud|sad)\.png$/.test(relative)) return false;
        if (/^assets\/ui\/sticker-reactions\/[^/]+\.png$/.test(relative)) {
          if (!fs.existsSync(file.slice(0, -4) + ".webp")) {
            throw Error("Missing WebP for " + relative + "; run tools/build-widget-frames.cjs");
          }
          return false;
        }
        return true;
      }
    });
  }
}

if (require.main === module) copyRuntimeProject(process.argv[2], process.argv[3]);
module.exports = { copyRuntimeProject };

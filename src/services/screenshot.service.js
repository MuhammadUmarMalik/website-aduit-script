const fs = require("fs");
const path = require("path");
const config = require("../config");

function sanitizeDomain(url) {
  return new URL(url).hostname
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function createScreenshotSaver(siteUrl) {
  const domain = sanitizeDomain(siteUrl);
  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const ts = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const dir = path.resolve(config.screenshotDir, domain, date);

  fs.mkdirSync(dir, { recursive: true });

  return {
    save(label, buffer) {
      const filename = `${ts}-${label}.png`;
      fs.writeFileSync(path.join(dir, filename), buffer);
      return `/screenshots/${domain}/${date}/${filename}`;
    },
    saveJson(label, data) {
      const filename = `${ts}-${label}.json`;
      fs.writeFileSync(path.join(dir, filename), JSON.stringify(data, null, 2));
      return `/screenshots/${domain}/${date}/${filename}`;
    }
  };
}

function toBase64(buffer) {
  return `data:image/png;base64,${buffer.toString("base64")}`;
}

module.exports = { createScreenshotSaver, toBase64 };

const fs = require("fs");
const path = require("path");

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), ".env");

  if (!fs.existsSync(envPath)) {
    return;
  }

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim().replace(/^["']|["']$/g, "");

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

loadDotEnv();

module.exports = {
  port: toInt(process.env.PORT, 3000),
  authToken: process.env.AUTH_TOKEN || "",
  maxPages: toInt(process.env.MAX_PAGES, 2),
  auditTimeout: toInt(process.env.AUDIT_TIMEOUT, 60000),
  logLevel: process.env.LOG_LEVEL || "info",
  nodeEnv: process.env.NODE_ENV || "development",
  screenshotDir: process.env.SCREENSHOT_DIR || "",
  screenshotBaseUrl: (process.env.SCREENSHOT_BASE_URL || "").replace(/\/$/, "")
};

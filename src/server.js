const fs = require("fs");
const path = require("path");
const express = require("express");
const config = require("./config");
const auditRouter = require("./routes/audit");
const healthRouter = require("./routes/health");
const errorHandler = require("./middleware/errorHandler");
const logger = require("./utils/logger");

function createApp() {
  const app = express();

  app.use(express.json({ limit: "2mb" }));

  if (config.screenshotDir) {
    const dir = path.resolve(config.screenshotDir);
    fs.mkdirSync(dir, { recursive: true });
    app.use("/screenshots", express.static(dir));
    logger.info(`Screenshot storage: ${dir}`);
  }

  app.use("/health", healthRouter);
  app.use("/audit", auditRouter);
  app.use(errorHandler);

  return app;
}

if (require.main === module) {
  createApp().listen(config.port, () => {
    logger.info(`Audit server listening on port ${config.port}`);
  });
}

module.exports = {
  createApp
};

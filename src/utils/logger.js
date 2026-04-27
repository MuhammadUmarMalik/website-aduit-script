const config = require("../config");

const levels = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
};

const currentLevel = levels[config.logLevel] || levels.info;

const log = (level, message, meta) => {
  if ((levels[level] || levels.info) < currentLevel) {
    return;
  }

  const payload = meta ? ` ${JSON.stringify(meta)}` : "";
  console[level === "debug" ? "log" : level](
    `${new Date().toISOString()} ${level.toUpperCase()} ${message}${payload}`
  );
};

module.exports = {
  debug: (message, meta) => log("debug", message, meta),
  info: (message, meta) => log("info", message, meta),
  warn: (message, meta) => log("warn", message, meta),
  error: (message, meta) => log("error", message, meta)
};

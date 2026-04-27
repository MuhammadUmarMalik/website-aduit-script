const logger = require("../utils/logger");

function errorHandler(err, _req, res, _next) {
  const statusCode = err.statusCode || 500;

  if (statusCode >= 500) {
    logger.error(err.message, { stack: err.stack });
  } else {
    logger.warn(err.message);
  }

  res.status(statusCode).json({
    error: err.message || "Unexpected server error."
  });
}

module.exports = errorHandler;

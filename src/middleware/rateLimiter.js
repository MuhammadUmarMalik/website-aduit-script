let isAuditRunning = false;

function auditMutex(req, res, next) {
  if (isAuditRunning) {
    res.set("Retry-After", "30");
    return res.status(429).json({ error: "Another audit is already running. Retry in 30 seconds." });
  }

  isAuditRunning = true;
  res.on("finish", () => {
    isAuditRunning = false;
  });

  return next();
}

function resetAuditMutex() {
  isAuditRunning = false;
}

module.exports = {
  auditMutex,
  resetAuditMutex
};

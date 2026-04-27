const express = require("express");
const config = require("../config");
const { auditMutex } = require("../middleware/rateLimiter");
const auth = require("../middleware/auth");
const { combineAuditResults } = require("../services/combiner.service");
const { runLighthouseAudit } = require("../services/lighthouse.service");
const { runPlaywrightAudit } = require("../services/playwright.service");
const { createScreenshotSaver } = require("../services/screenshot.service");
const { saveReports } = require("../services/report.service");
const validateUrl = require("../utils/validateUrl");
const { withTimeout } = require("../utils/timeout");
const logger = require("../utils/logger");

const router = express.Router();

router.post("/", auth, auditMutex, async (req, res, next) => {
  const startedAt  = new Date();
  const validation = validateUrl(req.body?.url);

  if (!validation.valid) {
    return res.status(400).json({ error: validation.error });
  }

  const wantScreenshots = req.body.screenshot !== false;
  const saver = (wantScreenshots && config.screenshotDir)
    ? createScreenshotSaver(validation.url)
    : null;

  const auditOptions = {
    url:        validation.url,
    pages:      Math.min(Number.parseInt(req.body.pages, 10) || config.maxPages, config.maxPages),
    screenshot: wantScreenshots,
    mobile:     Boolean(req.body.mobile),
    saver
  };

  try {
    const [visualResult, lighthouseResult] = await withTimeout(
      Promise.all([
        runPlaywrightAudit(auditOptions),
        runLighthouseAudit(auditOptions)
      ]),
      config.auditTimeout,
      "Audit timed out."
    );

    const result = combineAuditResults({ url: validation.url, startedAt, visualResult, lighthouseResult });

    if (saver) {
      try {
        saveReports(saver, result);
      } catch (saveErr) {
        logger.warn(`Report save failed: ${saveErr.message}`);
      }
    }

    res.json(result);
  } catch (error) {
    next(error);
  }
});

module.exports = router;

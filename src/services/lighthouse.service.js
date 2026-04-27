const chromeLauncher = require("chrome-launcher");

const VITAL_AUDIT_IDS = {
  lcp: "largest-contentful-paint",
  fcp: "first-contentful-paint",
  cls: "cumulative-layout-shift",
  tbt: "total-blocking-time",
  inp: "interaction-to-next-paint",
  si:  "speed-index",
  tti: "interactive"
};

// Chrome flags that produce results closest to running Lighthouse manually in Chrome.
// --headless=new uses the modern headless renderer (Chrome 112+), avoiding the
// rendering differences that make --headless scores diverge from headed Chrome.
// throttlingMethod "provided" disables CPU/network throttling simulation so scores
// reflect actual server conditions rather than a simulated low-end device.
const CHROME_FLAGS = [
  "--headless=new",
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--disable-background-networking",
  "--disable-default-apps",
  "--no-first-run",
  "--no-zygote"
];

async function runLighthouseAudit({ url, mobile = false }) {
  let chrome;

  try {
    chrome = await chromeLauncher.launch({ chromeFlags: CHROME_FLAGS });

    const lighthouse = await import("lighthouse");
    const result = await lighthouse.default(url, {
      port:       chrome.port,
      output:     "json",
      logLevel:   "error",
      onlyCategories: ["performance", "seo", "accessibility", "best-practices"],
      formFactor: mobile ? "mobile" : "desktop",

      // "provided" = use real network + CPU, no simulation.
      // Matches what you see when running Lighthouse in Chrome DevTools
      // with the Performance tab set to "No throttling".
      throttlingMethod: "provided",

      screenEmulation: mobile
        ? { mobile: true,  width: 390,  height: 844,  deviceScaleFactor: 3, disabled: false }
        : { mobile: false, width: 1366, height: 768,  deviceScaleFactor: 1, disabled: false }
    });

    const { categories, audits } = result.lhr;

    return {
      scores: {
        performance:   scoreToPercent(categories.performance.score),
        seo:           scoreToPercent(categories.seo.score),
        accessibility: scoreToPercent(categories.accessibility.score),
        bestPractices: scoreToPercent(categories["best-practices"].score)
      },
      coreWebVitals: extractCoreWebVitals(audits),
      issues:        extractTopIssues(audits)
    };
  } catch (error) {
    if (!error.statusCode) {
      error.statusCode = (
        error.message.includes("NO_FCP") || error.message.includes("net::")
      ) ? 422 : 500;
    }
    throw error;
  } finally {
    if (chrome) await chrome.kill();
  }
}

function extractCoreWebVitals(audits) {
  const vitals = {};
  for (const [key, auditId] of Object.entries(VITAL_AUDIT_IDS)) {
    const audit = audits[auditId];
    if (!audit || audit.numericValue == null) continue;
    vitals[key] = {
      value:        key === "cls" ? Math.round(audit.numericValue * 1000) / 1000 : Math.round(audit.numericValue),
      displayValue: audit.displayValue || null,
      rating:       scoreToRating(audit.score)
    };
  }
  return vitals;
}

function scoreToRating(score) {
  if (score === null || score === undefined) return "n/a";
  if (score >= 0.9) return "good";
  if (score >= 0.5) return "needs-improvement";
  return "poor";
}

function scoreToPercent(score) {
  return Math.round((score || 0) * 100);
}

function extractTopIssues(audits) {
  return Object.values(audits)
    .filter((a) => a.score !== null && a.score < 1)
    .sort((a, b) => (a.score || 0) - (b.score || 0))
    .slice(0, 5)
    .map((a) => ({
      id:           a.id,
      title:        a.title,
      description:  a.description,
      score:        a.score,
      displayValue: a.displayValue || null
    }));
}

module.exports = { runLighthouseAudit, extractTopIssues };

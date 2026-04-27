const LH_CATEGORY = {
  "largest-contentful-paint":  "performance",
  "first-contentful-paint":    "performance",
  "speed-index":               "performance",
  "total-blocking-time":       "performance",
  "cumulative-layout-shift":   "performance",
  "interactive":               "performance",
  "render-blocking-resources": "performance",
  "unused-javascript":         "performance",
  "unused-css-rules":          "performance",
  "uses-optimized-images":     "performance",
  "uses-webp-images":          "performance",
  "uses-text-compression":     "performance",
  "color-contrast":            "accessibility",
  "image-alt":                 "accessibility",
  "label":                     "accessibility",
  "link-name":                 "accessibility",
  "button-name":               "accessibility",
  "meta-description":          "seo",
  "document-title":            "seo",
  "robots-txt":                "seo",
  "crawlable-anchors":         "seo",
  "is-on-https":               "security",
  "no-vulnerable-libraries":   "security"
};

const PW_CATEGORY = {
  "missing-alt":            "accessibility",
  "non-descriptive-link":   "accessibility",
  "missing-h1":             "seo",
  "duplicate-h1":           "seo",
  "no-cta":                 "conversion",
  "cta-below-fold":         "conversion",
  "missing-img-dimensions": "performance",
  "horizontal-overflow":    "responsiveness",
  "element-overflow":       "responsiveness",
  "unresponsive-image":     "responsiveness",
  "no-viewport-meta":       "responsiveness",
  "small-touch-target":     "mobile-ux",
  "small-font":             "mobile-ux"
};

const PW_TITLE = {
  "missing-alt":            "Images missing alt text",
  "non-descriptive-link":   "Non-descriptive link text (hurts CTR)",
  "missing-h1":             "No H1 heading on page",
  "duplicate-h1":           "Multiple H1 headings (confuses crawlers)",
  "no-cta":                 "No call-to-action detected on page",
  "cta-below-fold":         "Primary CTA not visible above the fold",
  "missing-img-dimensions": "Images missing width/height (causes CLS)",
  "horizontal-overflow":    "Page has horizontal scroll overflow",
  "element-overflow":       "Elements overflowing viewport width",
  "unresponsive-image":     "Images without responsive max-width",
  "no-viewport-meta":       "Missing viewport meta tag",
  "small-touch-target":     "Touch targets below 44×44px minimum",
  "small-font":             "Text too small for mobile readability"
};

const SEVERITY_SCORE = { high: 3, medium: 2, low: 1 };

function buildTopIssues(lighthouseIssues = [], viewports = {}, maxIssues = 10) {
  const issues = [];

  for (const issue of lighthouseIssues) {
    issues.push({
      category:          LH_CATEGORY[issue.id] ?? "best-practices",
      severity:          (issue.score ?? 1) < 0.5 ? "high" : "medium",
      title:             issue.title,
      description:       issue.description ? issue.description.slice(0, 200) : null,
      displayValue:      issue.displayValue ?? null,
      impact:            "Performance & Loading Time",
      source:            "lighthouse",
      count:             null,
      affectedViewports: ["all"]
    });
  }

  // Merge playwright annotations across viewports
  const annMap = {};
  for (const [vpName, vp] of Object.entries(viewports)) {
    for (const ann of vp.annotations ?? []) {
      if (!annMap[ann.type]) {
        annMap[ann.type] = { ...ann, affectedViewports: [] };
      }
      if (!annMap[ann.type].affectedViewports.includes(vpName)) {
        annMap[ann.type].affectedViewports.push(vpName);
      }
      if (ann.count > annMap[ann.type].count) {
        annMap[ann.type].count = ann.count;
      }
    }
  }

  for (const ann of Object.values(annMap)) {
    issues.push({
      category:          PW_CATEGORY[ann.type]  ?? "ui-ux",
      severity:          ann.severity,
      title:             PW_TITLE[ann.type] ?? ann.type.replace(/-/g, " "),
      description:       ann.examples.join(" | "),
      displayValue:      `${ann.count} instance${ann.count !== 1 ? "s" : ""}`,
      impact:            ann.impact,
      source:            "playwright",
      count:             ann.count,
      affectedViewports: ann.affectedViewports
    });
  }

  issues.sort((a, b) => {
    const sd = (SEVERITY_SCORE[b.severity] ?? 0) - (SEVERITY_SCORE[a.severity] ?? 0);
    if (sd !== 0) return sd;
    const vd = (b.affectedViewports?.length ?? 0) - (a.affectedViewports?.length ?? 0);
    if (vd !== 0) return vd;
    return (b.count ?? 0) - (a.count ?? 0);
  });

  return issues.slice(0, maxIssues).map((issue, i) => ({ rank: i + 1, ...issue }));
}

function saveReports(saver, result) {
  saver.saveJson("report-full", result);

  for (const [vpName, vp] of Object.entries(result.viewports ?? {})) {
    saver.saveJson(`report-${vpName}`, {
      url:                 result.url,
      auditedAt:           result.auditedAt,
      viewport:            vpName,
      width:               vp.width,
      height:              vp.height,
      screenshot:          vp.screenshot,
      screenshotAnnotated: vp.screenshotAnnotated,
      annotations:         vp.annotations,
      ...(vpName === "desktop" ? { visual: result.visual, security: result.security } : {})
    });
  }

  saver.saveJson("report-issues", {
    url:       result.url,
    auditedAt: result.auditedAt,
    scores:    result.scores,
    topIssues: result.topIssues
  });
}

module.exports = { buildTopIssues, saveReports };

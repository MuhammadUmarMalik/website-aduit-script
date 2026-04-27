const { chromium } = require("playwright");
const config = require("../config");
const { toBase64 } = require("./screenshot.service");

const VIEWPORTS = [
  { name: "desktop", width: 1366, height: 768,  isMobile: false },
  { name: "tablet",  width: 768,  height: 1024, isMobile: true  },
  { name: "mobile",  width: 390,  height: 844,  isMobile: true  }
];

const MAX_SECTIONS = 6; // max viewport-height chunks captured per viewport

const ISSUE_META = {
  "missing-alt":            { severity: "high",   impact: "Accessibility & SEO"         },
  "non-descriptive-link":   { severity: "medium", impact: "CTR & Accessibility"          },
  "duplicate-h1":           { severity: "high",   impact: "SEO"                          },
  "missing-h1":             { severity: "high",   impact: "SEO"                          },
  "small-touch-target":     { severity: "medium", impact: "Mobile UX"                    },
  "small-font":             { severity: "medium", impact: "Readability & Mobile UX"       },
  "no-cta":                 { severity: "high",   impact: "Conversion Rate"               },
  "cta-below-fold":         { severity: "medium", impact: "CTR & Conversion"              },
  "missing-img-dimensions": { severity: "medium", impact: "Core Web Vitals (CLS)"         },
  "horizontal-overflow":    { severity: "high",   impact: "Responsiveness"               },
  "element-overflow":       { severity: "medium", impact: "Responsiveness"               },
  "unresponsive-image":     { severity: "medium", impact: "Responsiveness"               },
  "no-viewport-meta":       { severity: "high",   impact: "Mobile Responsiveness"        }
};

async function runPlaywrightAudit({ url, pages = 0, screenshot = false, saver = null }) {
  let browser;

  try {
    browser = await chromium.launch({ headless: true });

    const results = await Promise.all(
      VIEWPORTS.map((vp) => auditViewport(browser, url, vp, screenshot, saver, pages))
    );

    const viewports = {};
    VIEWPORTS.forEach((vp, i) => {
      const r = results[i];
      viewports[vp.name] = {
        width:               vp.width,
        height:              vp.height,
        screenshot:          r.screenshot,
        screenshotAnnotated: r.screenshotAnnotated,
        sections:            r.sections,
        annotations:         r.annotations
      };
    });

    return {
      visual:       results[0].visual,
      security:     results[0].security,
      viewports,
      pagesCrawled: results[0].pagesCrawled
    };
  } catch (error) {
    if (!error.statusCode) {
      error.statusCode = error.message.includes("net::") ? 422 : 500;
    }
    throw error;
  } finally {
    if (browser) await browser.close();
  }
}

async function auditViewport(browser, url, vp, screenshot, saver, pages = 0) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.isMobile
  });
  const page = await context.newPage();

  try {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    if (!response || !response.ok()) {
      const error = new Error(`URL unreachable. Status: ${response ? response.status() : "no response"}.`);
      error.statusCode = 422;
      throw error;
    }

    await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});

    const isDesktop = vp.name === "desktop";
    const visual      = isDesktop ? await extractVisual(page) : null;
    const security    = isDesktop ? extractSecurity(url, response) : null;
    const pagesCrawled = isDesktop
      ? await crawlInternalLinks(page, url, Math.min(pages, config.maxPages))
      : [];

    let screenshotData      = null;
    let screenshotAnnotated = null;
    let annotations         = [];
    let sections            = [];

    if (screenshot) {
      // 1. Full-page clean screenshot (entire scrollable content)
      const cleanBuffer = await page.screenshot({ fullPage: true });

      // 2. Section-by-section: viewport-sized shots at each scroll position
      sections = await captureViewportSections(page, vp, saver);

      // 3. Annotated full-page screenshot (issue overlays)
      const { annotatedBuffer, annotations: detected } = await captureAnnotatedScreenshot(page, vp);
      annotations = detected;

      if (saver) {
        screenshotData      = config.screenshotBaseUrl + saver.save(`${vp.name}-clean`, cleanBuffer);
        screenshotAnnotated = config.screenshotBaseUrl + saver.save(`${vp.name}-annotated`, annotatedBuffer);
      } else {
        screenshotData      = toBase64(cleanBuffer);
        screenshotAnnotated = toBase64(annotatedBuffer);
      }
    }

    return { visual, security, pagesCrawled, screenshot: screenshotData, screenshotAnnotated, sections, annotations };
  } finally {
    await context.close();
  }
}

async function extractVisual(page) {
  return page.evaluate(() => {
    const text      = document.body.innerText.toLowerCase();
    const ctaWords   = ["contact", "book", "buy", "get started", "sign up", "schedule", "quote"];
    const trustWords = ["testimonial", "reviews", "trusted", "certified", "guarantee", "clients"];
    const images     = Array.from(document.images);

    return {
      hasCTA:           ctaWords.some((w) => text.includes(w)),
      hasNavigation:    Boolean(document.querySelector("nav, header a, [role='navigation']")),
      hasTrustSignals:  trustWords.some((w) => text.includes(w)),
      hasMobileMenu:    Boolean(document.querySelector("[aria-label*='menu' i], button[class*='menu' i], .hamburger")),
      title:            document.title || "",
      metaDescription:  document.querySelector("meta[name='description']")?.content || "",
      h1Count:          document.querySelectorAll("h1").length,
      imagesMissingAlt: images.filter((img) => !img.getAttribute("alt")).length,
      pageLoadedOk:     true
    };
  });
}

function extractSecurity(url, response) {
  const h = response.headers();
  return {
    https: url.startsWith("https://"),
    headers: {
      contentSecurityPolicy:   Boolean(h["content-security-policy"]),
      xFrameOptions:           Boolean(h["x-frame-options"]),
      xContentTypeOptions:     Boolean(h["x-content-type-options"]),
      strictTransportSecurity: Boolean(h["strict-transport-security"]),
      referrerPolicy:          Boolean(h["referrer-policy"]),
      permissionsPolicy:       Boolean(h["permissions-policy"])
    }
  };
}

async function captureViewportSections(page, vp, saver) {
  const pageHeight = await page.evaluate(() =>
    Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)
  );

  const sectionCount = Math.min(Math.ceil(pageHeight / vp.height), MAX_SECTIONS);
  const sections = [];

  for (let i = 0; i < sectionCount; i++) {
    const scrollY = i * vp.height;

    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), scrollY);
    // Let lazy-loaded images and animations settle
    await new Promise((r) => setTimeout(r, 250));

    const buffer = await page.screenshot({ fullPage: false });
    const label  = `${vp.name}-section-${String(i + 1).padStart(2, "0")}`;

    if (saver) {
      sections.push({
        section:    i + 1,
        scrollY,
        screenshot: config.screenshotBaseUrl + saver.save(label, buffer)
      });
    } else {
      sections.push({ section: i + 1, scrollY, screenshot: toBase64(buffer) });
    }
  }

  // Restore scroll position for annotated screenshot pass
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  return sections;
}

async function captureAnnotatedScreenshot(page, vp) {
  await page.evaluate(() => window.scrollTo(0, 0));

  const { rawIssues, pageHeight, pageWidth } = await page.evaluate((isMobileVp) => {
    const rawIssues = [];
    const { scrollX, scrollY } = window;
    const vpW = window.innerWidth;
    const vpH = window.innerHeight;

    function toPageRect(el) {
      const r = el.getBoundingClientRect();
      return {
        x: Math.round(r.left + scrollX),
        y: Math.round(r.top  + scrollY),
        w: Math.max(Math.round(r.width),  20),
        h: Math.max(Math.round(r.height), 20)
      };
    }

    function isVisible(el) {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }

    // ── ACCESSIBILITY & SEO ──────────────────────────────────────────────────

    document.querySelectorAll("img").forEach((img) => {
      if (!img.getAttribute("alt") && isVisible(img)) {
        rawIssues.push({ type: "missing-alt", color: "#ef4444", message: "Missing alt text", rect: toPageRect(img) });
      }
    });

    const BAD_LINK_TEXT = new Set(["click here", "read more", "here", "more", "link", "learn more", "details"]);
    document.querySelectorAll("a").forEach((a) => {
      const text = (a.innerText || "").trim().toLowerCase();
      if (BAD_LINK_TEXT.has(text) && isVisible(a)) {
        rawIssues.push({ type: "non-descriptive-link", color: "#eab308", message: `Bad link text: "${text}"`, rect: toPageRect(a) });
      }
    });

    const h1s = document.querySelectorAll("h1");
    if (h1s.length === 0) {
      rawIssues.push({ type: "missing-h1", color: "#8b5cf6", message: "No H1 tag on page", rect: null });
    }
    h1s.forEach((h1, i) => {
      if (i > 0 && isVisible(h1)) {
        rawIssues.push({ type: "duplicate-h1", color: "#8b5cf6", message: `Duplicate H1: "${(h1.innerText || "").slice(0, 25)}"`, rect: toPageRect(h1) });
      }
    });

    // ── CTA & CONVERSION ────────────────────────────────────────────────────

    const CTA_WORDS = ["contact", "book", "buy", "get started", "sign up", "schedule", "quote", "try free", "start now", "order now"];
    const bodyText  = document.body.innerText.toLowerCase();
    if (!CTA_WORDS.some((w) => bodyText.includes(w))) {
      rawIssues.push({ type: "no-cta", color: "#ec4899", message: "No CTA detected on page", rect: null });
    }

    // CTA visible above fold?
    const ctaEl = document.querySelector('button, .btn, .cta, [class*="cta" i], a[href*="contact"], a[href*="book"]');
    if (ctaEl && isVisible(ctaEl) && ctaEl.getBoundingClientRect().top > vpH) {
      rawIssues.push({ type: "cta-below-fold", color: "#f43f5e", message: "Primary CTA is below the fold", rect: toPageRect(ctaEl) });
    }

    // ── PERFORMANCE (CLS) ────────────────────────────────────────────────────

    document.querySelectorAll("img").forEach((img) => {
      if (img.getAttribute("width") || img.getAttribute("height") || !isVisible(img)) return;
      const r = img.getBoundingClientRect();
      if (r.width > 50 && r.height > 50) {
        rawIssues.push({ type: "missing-img-dimensions", color: "#14b8a6", message: "No width/height attr → causes CLS", rect: toPageRect(img) });
      }
    });

    // ── RESPONSIVENESS ───────────────────────────────────────────────────────

    if (document.documentElement.scrollWidth > vpW + 5) {
      rawIssues.push({
        type: "horizontal-overflow",
        color: "#dc2626",
        message: `Layout wider than viewport (${document.documentElement.scrollWidth}px > ${vpW}px)`,
        rect: null
      });
    }

    document.querySelectorAll("img, table, pre, iframe, video").forEach((el) => {
      if (!isVisible(el)) return;
      const r = el.getBoundingClientRect();
      if (r.right > vpW + 10) {
        rawIssues.push({ type: "element-overflow", color: "#b91c1c", message: `<${el.tagName.toLowerCase()}> overflows viewport`, rect: toPageRect(el) });
      }
    });

    document.querySelectorAll("img").forEach((img) => {
      if (!isVisible(img)) return;
      if (window.getComputedStyle(img).maxWidth === "none") {
        const r = img.getBoundingClientRect();
        if (r.width > vpW * 0.95) {
          rawIssues.push({ type: "unresponsive-image", color: "#0ea5e9", message: "Image has no max-width constraint", rect: toPageRect(img) });
        }
      }
    });

    // ── MOBILE / TABLET ONLY ─────────────────────────────────────────────────

    if (isMobileVp) {
      if (!document.querySelector("meta[name='viewport']")) {
        rawIssues.push({ type: "no-viewport-meta", color: "#7c3aed", message: "Missing <meta name='viewport'>", rect: null });
      }

      document.querySelectorAll("a, button, [role='button'], input[type='submit']").forEach((el) => {
        if (!isVisible(el)) return;
        const r = el.getBoundingClientRect();
        if (r.width < 44 || r.height < 44) {
          rawIssues.push({
            type: "small-touch-target",
            color: "#f97316",
            message: `Touch target ${Math.round(r.width)}×${Math.round(r.height)}px (min 44×44)`,
            rect: toPageRect(el)
          });
        }
      });

      const seenFonts = new WeakSet();
      document.querySelectorAll("p, li, span, td, label").forEach((el) => {
        if (seenFonts.has(el) || !isVisible(el)) return;
        if ((el.innerText || "").trim().length < 3) return;
        const fontSize = parseFloat(window.getComputedStyle(el).fontSize);
        if (fontSize > 0 && fontSize < 12) {
          seenFonts.add(el);
          rawIssues.push({ type: "small-font", color: "#06b6d4", message: `Text ${Math.round(fontSize)}px — Google min is 12px`, rect: toPageRect(el) });
        }
      });
    }

    return {
      rawIssues,
      pageHeight: Math.max(document.body.scrollHeight, document.documentElement.scrollHeight),
      pageWidth:  Math.max(document.body.scrollWidth,  document.documentElement.scrollWidth)
    };
  }, vp.isMobile);

  // ── CANVAS OVERLAY ─────────────────────────────────────────────────────────

  await page.evaluate(
    ({ rawIssues, pageHeight, pageWidth, vpName }) => {
      const canvas = document.createElement("canvas");
      canvas.id = "__audit-canvas__";
      canvas.width  = pageWidth;
      canvas.height = pageHeight;
      canvas.style.cssText = `position:absolute;top:0;left:0;width:${pageWidth}px;height:${pageHeight}px;pointer-events:none;z-index:2147483647;`;
      document.documentElement.appendChild(canvas);

      const ctx = canvas.getContext("2d");

      // Draw per-element highlights
      rawIssues.forEach((issue) => {
        if (!issue.rect) return;
        const { x, y, w, h } = issue.rect;

        ctx.strokeStyle = issue.color;
        ctx.lineWidth   = 2.5;
        ctx.strokeRect(x, y, w, h);

        ctx.fillStyle = issue.color + "22";
        ctx.fillRect(x, y, w, h);

        ctx.font = "bold 11px 'Courier New', monospace";
        const textW = ctx.measureText(issue.message).width + 12;
        const labelY = y > 22 ? y - 20 : y + h + 2;
        ctx.fillStyle = issue.color;
        ctx.fillRect(x, labelY, textW, 18);
        ctx.fillStyle = "#fff";
        ctx.fillText(issue.message, x + 6, labelY + 13);
      });

      // Build summary panel
      const groups    = {};
      const pageLevel = [];
      rawIssues.forEach((issue) => {
        if (!issue.rect) {
          pageLevel.push(issue);
        } else {
          if (!groups[issue.type]) groups[issue.type] = { color: issue.color, count: 0 };
          groups[issue.type].count++;
        }
      });

      const entries = [
        ...Object.entries(groups).map(([type, g]) => ({ color: g.color, text: `${type.replace(/-/g, " ")}: ${g.count}` })),
        ...pageLevel.map((i) => ({ color: i.color, text: i.message }))
      ];

      const PX = 10, PY = 10, PW = 310, ROW = 20;
      const PH = 42 + entries.length * ROW + 8;

      ctx.fillStyle = "rgba(8,8,12,0.90)";
      ctx.fillRect(PX, PY, PW, PH);

      ctx.font      = "bold 13px 'Courier New', monospace";
      ctx.fillStyle = "#fff";
      ctx.fillText(`[${vpName.toUpperCase()}]  Issues: ${rawIssues.length}`, PX + 12, PY + 24);

      ctx.font = "11px 'Courier New', monospace";
      entries.forEach((entry, i) => {
        const ry = PY + 40 + i * ROW;
        ctx.fillStyle = entry.color;
        ctx.fillRect(PX + 12, ry - 9, 10, 10);
        ctx.fillStyle = "#e5e7eb";
        ctx.fillText(entry.text, PX + 28, ry);
      });
    },
    { rawIssues, pageHeight, pageWidth, vpName: vp.name }
  );

  const annotatedBuffer = await page.screenshot({ fullPage: true });
  await page.evaluate(() => document.getElementById("__audit-canvas__")?.remove());

  // Aggregate annotation summary (returned in JSON, not screenshot)
  const grouped = {};
  rawIssues.forEach((issue) => {
    if (!grouped[issue.type]) grouped[issue.type] = { type: issue.type, count: 0, examples: [] };
    grouped[issue.type].count++;
    if (grouped[issue.type].examples.length < 3) grouped[issue.type].examples.push(issue.message);
  });

  const annotations = Object.values(grouped).map((g) => ({
    type:     g.type,
    count:    g.count,
    severity: ISSUE_META[g.type]?.severity ?? "medium",
    impact:   ISSUE_META[g.type]?.impact   ?? "General",
    examples: g.examples
  }));

  return { annotatedBuffer, annotations };
}

async function crawlInternalLinks(page, startUrl, maxPages) {
  const origin = new URL(startUrl).origin;
  const links  = await page.$$eval("a[href]", (anchors) => anchors.map((a) => a.href).filter(Boolean));

  return [
    startUrl,
    ...[...new Set(links)]
      .filter((href) => { try { return new URL(href).origin === origin; } catch { return false; } })
      .slice(0, maxPages)
  ];
}

module.exports = { runPlaywrightAudit };

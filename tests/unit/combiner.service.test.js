const { combineAuditResults } = require("../../src/services/combiner.service");

describe("combineAuditResults", () => {
  test("returns the final API JSON shape with topIssues", () => {
    const result = combineAuditResults({
      url: "https://example.com/",
      startedAt: new Date(Date.now() - 10),
      visualResult: {
        visual:   { hasCTA: true },
        security: { https: true, headers: {} },
        viewports: {
          desktop: { width: 1366, height: 768,  screenshot: null, screenshotAnnotated: null, sections: [], annotations: [] },
          tablet:  { width: 768,  height: 1024, screenshot: null, screenshotAnnotated: null, sections: [], annotations: [] },
          mobile:  { width: 390,  height: 844,  screenshot: null, screenshotAnnotated: null, sections: [], annotations: [] }
        },
        pagesCrawled: ["https://example.com/"]
      },
      lighthouseResult: {
        scores:        { performance: 90 },
        coreWebVitals: { lcp: { value: 2400, displayValue: "2.4 s", rating: "needs-improvement" } },
        issues:        []
      }
    });

    expect(result).toMatchObject({
      url:           "https://example.com/",
      scores:        { performance: 90 },
      coreWebVitals: { lcp: { value: 2400, rating: "needs-improvement" } },
      topIssues:     [],
      issues:        [],
      security:      { https: true },
      visual:        { hasCTA: true },
      viewports:     { desktop: { width: 1366 }, tablet: { width: 768 }, mobile: { width: 390 } },
      pagesCrawled:  ["https://example.com/"]
    });
    expect(typeof result.durationMs).toBe("number");
    expect(new Date(result.auditedAt).toString()).not.toBe("Invalid Date");
  });
});

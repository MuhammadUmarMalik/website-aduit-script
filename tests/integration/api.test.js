jest.mock("../../src/services/playwright.service", () => ({
  runPlaywrightAudit: jest.fn()
}));

jest.mock("../../src/services/lighthouse.service", () => ({
  runLighthouseAudit: jest.fn()
}));

describe("API", () => {
  const originalToken = process.env.AUTH_TOKEN;
  let request;
  let createApp;
  let runPlaywrightAudit;
  let runLighthouseAudit;
  let resetAuditMutex;

  beforeEach(() => {
    jest.resetModules();
    process.env.AUTH_TOKEN = "secret";
    request = require("supertest");
    ({ createApp } = require("../../src/server"));
    ({ runPlaywrightAudit } = require("../../src/services/playwright.service"));
    ({ runLighthouseAudit } = require("../../src/services/lighthouse.service"));
    ({ resetAuditMutex } = require("../../src/middleware/rateLimiter"));
    resetAuditMutex();

    runPlaywrightAudit.mockResolvedValue({
      visual:   { hasCTA: true, pageLoadedOk: true },
      security: { https: true, headers: { contentSecurityPolicy: false, xFrameOptions: true, xContentTypeOptions: true, strictTransportSecurity: false, referrerPolicy: false, permissionsPolicy: false } },
      viewports: {
        desktop: { width: 1366, height: 768,  screenshot: null, screenshotAnnotated: null, sections: [], annotations: [] },
        tablet:  { width: 768,  height: 1024, screenshot: null, screenshotAnnotated: null, sections: [], annotations: [] },
        mobile:  { width: 390,  height: 844,  screenshot: null, screenshotAnnotated: null, sections: [], annotations: [] }
      },
      pagesCrawled: ["https://example.com/"]
    });
    runLighthouseAudit.mockResolvedValue({
      scores:        { performance: 90, seo: 95, accessibility: 88, bestPractices: 92 },
      coreWebVitals: { lcp: { value: 2400, displayValue: "2.4 s", rating: "needs-improvement" } },
      issues:        []
    });
  });

  afterEach(() => {
    process.env.AUTH_TOKEN = originalToken;
  });

  test("GET /health returns ok", async () => {
    const response = await request(createApp()).get("/health");

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
  });

  test("POST /audit requires auth", async () => {
    const response = await request(createApp())
      .post("/audit")
      .send({ url: "https://example.com" });

    expect(response.status).toBe(401);
  });

  test("POST /audit returns a combined report", async () => {
    const response = await request(createApp())
      .post("/audit")
      .set("Authorization", "Bearer secret")
      .send({ url: "https://example.com", screenshot: false });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      url:           "https://example.com/",
      scores:        { performance: 90 },
      coreWebVitals: { lcp: { value: 2400, rating: "needs-improvement" } },
      topIssues:     expect.any(Array),
      security:      { https: true },
      visual:        { hasCTA: true },
      viewports:     { desktop: { width: 1366 }, tablet: { width: 768 }, mobile: { width: 390 } },
      pagesCrawled:  ["https://example.com/"]
    });
  });

  test("POST /audit rejects invalid URLs", async () => {
    const response = await request(createApp())
      .post("/audit")
      .set("Authorization", "Bearer secret")
      .send({ url: "not-a-url" });

    expect(response.status).toBe(400);
  });
});

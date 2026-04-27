const { buildTopIssues } = require("./report.service");

function combineAuditResults({ url, startedAt, visualResult, lighthouseResult }) {
  return {
    url,
    auditedAt:     startedAt.toISOString(),
    durationMs:    Date.now() - startedAt.getTime(),
    scores:        lighthouseResult.scores,
    coreWebVitals: lighthouseResult.coreWebVitals,
    topIssues:     buildTopIssues(lighthouseResult.issues, visualResult.viewports),
    issues:        lighthouseResult.issues,
    security:      visualResult.security,
    visual:        visualResult.visual,
    viewports:     visualResult.viewports,
    pagesCrawled:  visualResult.pagesCrawled
  };
}

module.exports = { combineAuditResults };

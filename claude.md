# CLAUDE.md — Playwright + Lighthouse Audit Server

## Project Overview

A lightweight Node.js REST API that accepts a website URL, runs a full Playwright visual audit + Lighthouse performance audit in parallel, and returns a structured JSON report. This server is called by n8n as part of an AI-powered LinkedIn outreach pipeline.

## Tech Stack

* **Runtime:** Node.js 20
* **HTTP Framework:** Express.js
* **Browser Automation:** Playwright (Chromium, headless)
* **Performance Auditing:** Lighthouse npm package + chrome-launcher
* **Auth:** Bearer token (single shared secret via env var)
* **Concurrency:** Single-audit mutex (returns 429 when busy)
* **Deployment:** Railway / Render / Fly.io (Docker)

## Key Commands

```bash
npm start          # production server
npm run dev        # development with nodemon auto-reload
npm test           # run all unit + integration tests (jest)
npm run lint       # ESLint on src/
```

## Folder Structure

```
playwright-lighthouse-audit/
├── src/
│   ├── server.js                    # Entry point — boots Express, mounts routes
│   ├── config/index.js              # All process.env reads centralized here
│   ├── routes/
│   │   ├── audit.js                 # POST /audit — main orchestrator
│   │   └── health.js                # GET /health — uptime check
│   ├── services/
│   │   ├── playwright.service.js    # Chromium browser checks, screenshots, crawl
│   │   ├── lighthouse.service.js    # Scores + top-5 issues extraction
│   │   └── combiner.service.js      # Merges both results into final JSON shape
│   ├── middleware/
│   │   ├── auth.js                  # Bearer token validation (401 if wrong)
│   │   ├── rateLimiter.js           # isAuditRunning flag (429 if busy)
│   │   └── errorHandler.js          # Global Express error → JSON formatter
│   └── utils/
│       ├── validateUrl.js           # Pure function: checks URL format + protocol
│       ├── logger.js                # Console logger with timestamps
│       └── timeout.js               # Promise.race timeout wrapper
├── tests/
│   ├── unit/                        # validateUrl, combiner, auth tests
│   └── integration/                 # api.test.js using supertest
├── Dockerfile                       # Multi-stage build with Chromium
├── .env.example
└── package.json
```

## API Endpoints

### GET /health

No auth required. Returns `{ "status": "ok", "uptime": 123.4 }`.

### POST /audit

Requires `Authorization: Bearer <AUTH_TOKEN>` header.

**Request body:**

```json
{
  "url": "https://example.com",
  "pages": 2,
  "screenshot": true,
  "mobile": true
}
```

**Response (200):**

```json
{
  "url": "https://example.com",
  "auditedAt": "2025-01-01T12:00:00.000Z",
  "durationMs": 18400,
  "scores": {
    "performance": 72,
    "seo": 91,
    "accessibility": 88,
    "bestPractices": 95
  },
  "issues": [...],
  "visual": {
    "hasCTA": true,
    "hasNavigation": true,
    "hasTrustSignals": false,
    "hasMobileMenu": true,
    "title": "Example Site",
    "metaDescription": "...",
    "h1Count": 1,
    "imagesMissingAlt": 3,
    "pageLoadedOk": true
  },
  "screenshot": "data:image/png;base64,...",
  "pagesCrawled": ["https://example.com", "https://example.com/about"]
}
```

**Error codes:**

* `400` — invalid or missing URL
* `401` — wrong/missing Bearer token
* `408` — audit timed out (AUDIT\_TIMEOUT exceeded)
* `422` — URL unreachable (net error)
* `429` — another audit already running, retry in 30s
* `500` — unexpected server error

## Environment Variables

```bash
PORT=3000                     # Server port (Railway sets this automatically)
AUTH_TOKEN=your-secret-here   # Required. Bearer token for /audit endpoint.
MAX_PAGES=2                   # Max extra pages to crawl beyond homepage
AUDIT_TIMEOUT=60000           # Max ms before returning 408 (default 60s)
LOG_LEVEL=info                # debug | info | warn | error
NODE_ENV=development          # Set to production in deployment
```

Copy `.env.example` to `.env` and fill in real values. Never commit `.env` to git.

## Architecture Notes

### Why services are separated

`playwright.service.js` and `lighthouse.service.js` are completely independent modules. Each can be unit-tested in isolation, each can be swapped independently, and errors in one do NOT affect the other's code path.

### Why stateless

This server has no database. n8n handles all persistence (Google Docs + Sheets). Adding state would make deployment harder with no benefit.

### Why single-audit lock

Playwright + Lighthouse together use \~500MB RAM and heavy CPU. Running two audits in parallel would crash a small cloud instance. The 429 response lets n8n retry automatically after a delay.

### Config centralization

All `process.env` reads happen ONLY in `src/config/index.js`. All other files import from there. This makes unit testing easy — mock one config object instead of patching `process.env` everywhere.

### Browser cleanup (critical)

Both services use `try/finally` blocks to guarantee `browser.close()` (Playwright) and `chrome.kill()` (Lighthouse) always run, even on errors. Skipping this leaks Chrome processes and crashes the server.

## Running Locally

```bash
# 1. Install dependencies
npm install
npx playwright install chromium

# 2. Set up env
cp .env.example .env
# Edit .env: set AUTH_TOKEN to any strong random string

# 3. Start dev server
npm run dev

# 4. Test it
curl http://localhost:3000/health

curl -X POST http://localhost:3000/audit \
  -H "Authorization: Bearer your-token-here" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com","screenshot":false}'
```

## Deployment (Railway)

```bash
# Push to GitHub, then in Railway dashboard:
# New Project → Deploy from GitHub → select repo
# Variables tab: AUTH_TOKEN, MAX_PAGES, AUDIT_TIMEOUT, LOG_LEVEL
# Railway sets PORT automatically
```

## n8n Integration

This server is called by **n8n Node 2 (HTTP Request)** in the LinkedIn outreach workflow:

* URL: `https://your-app.railway.app/audit`
* Method: POST
* Auth header: `Bearer {{ $env.AUDIT_SERVER_TOKEN }}`
* Body: `{ "url": "{{ $json.website_url }}", "screenshot": false }`

The JSON response is then passed to **n8n Node 4 (OpenAI)** to generate the audit report, which is stored as a Google Doc by **n8n Node 6**.

## Related Files

* `AI_LinkedIn_Outreach_PRD_v2.docx` — Full system PRD (v2.0 with n8n automation)
* `Architecture_Diagrams_v2.html` — System architecture diagrams (6 tabs)
* `Playwright_Lighthouse_PRD.docx` — This server's standalone PRD
* `PW_LH_Implementation_Guide.html` — Folder structure, architect view, all code, step-by-step plan

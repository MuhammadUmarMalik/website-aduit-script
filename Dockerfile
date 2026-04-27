# ─── Stage 1: Install production dependencies ─────────────────────────────────
FROM node:20-bookworm-slim AS deps

WORKDIR /app

COPY package*.json ./
# npm ci is reproducible and fails on lockfile mismatch
RUN npm ci --omit=dev --ignore-scripts

# ─── Stage 2: Runtime ─────────────────────────────────────────────────────────
FROM node:20-bookworm-slim AS runtime

LABEL org.opencontainers.image.title="playwright-lighthouse-audit"
LABEL org.opencontainers.image.description="REST API for Playwright visual + Lighthouse performance audits"
LABEL org.opencontainers.image.source="https://github.com/$GITHUB_REPOSITORY"

# tini: proper PID 1 — forwards signals to Node and reaps zombies
# All packages required by Chromium on Debian 12 Bookworm
RUN apt-get update && apt-get install -y --no-install-recommends \
    tini \
    ca-certificates \
    fonts-liberation \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libatspi2.0-0 \
    libcairo2 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libgbm1 \
    libglib2.0-0 \
    libgtk-3-0 \
    libnspr4 \
    libnss3 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libx11-6 \
    libxcb1 \
    libxcomposite1 \
    libxcursor1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxi6 \
    libxkbcommon0 \
    libxrandr2 \
    libxrender1 \
    libxss1 \
    libxtst6 \
    xdg-utils \
  && rm -rf /var/lib/apt/lists/*

# Create a non-root user before writing any app files
RUN groupadd --gid 1001 nodeapp \
  && useradd --uid 1001 --gid nodeapp --shell /bin/bash --create-home nodeapp

WORKDIR /app

# Copy production node_modules from deps stage
COPY --from=deps /app/node_modules ./node_modules
COPY package*.json ./

# Store Playwright browsers inside /app so they survive the chown below
ENV PLAYWRIGHT_BROWSERS_PATH=/app/.playwright
# Download Chromium binary (uses the playwright version already in node_modules)
RUN npx playwright install chromium \
  && chown -R nodeapp:nodeapp /app

USER nodeapp

# Healthcheck hits the /health endpoint; start-period covers browser download on cold start
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
  CMD node -e "\
    require('http').get(\`http://localhost:\${process.env.PORT||3000}/health\`, r => \
      r.statusCode === 200 ? process.exit(0) : process.exit(1) \
    ).on('error', () => process.exit(1))"

COPY src ./src

EXPOSE 3000

# tini as PID 1 ensures SIGTERM reaches node and zombie processes are reaped
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "src/server.js"]

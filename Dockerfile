# Burstpoint video factory — runs the production worker unattended.
#   docker compose up -d --build        (see docs/operations/PRODUCTION.md)
FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive
# Chromium renders the canvas, ffmpeg encodes, tini forwards SIGTERM so the worker can finish its video.
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium ffmpeg ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    CHROME_BIN=/usr/bin/chromium \
    DATA_DIR=/app/data \
    OUTPUT_DIR=/app/output/production

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY . .
RUN mkdir -p /app/data /app/output/production && chown -R node:node /app/data /app/output

USER node
# Healthy while the worker keeps writing its heartbeat (stage changes at least every ~15 min).
HEALTHCHECK --interval=5m --timeout=15s --start-period=15m --retries=2 CMD ["node", "scripts/healthcheck.js"]
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "scripts/production-worker.js"]

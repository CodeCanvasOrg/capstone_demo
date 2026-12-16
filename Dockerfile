# syntax=docker/dockerfile:1.7
#
# One image, three roles (same build, different command); any container runtime can run it:
#   web    : node bin/server.js                         (default CMD)
#   worker : APP_ROLE=worker runs `queue:work --queue=documents,mail` plus a dedicated `--queue=renders` process (docker/entrypoint.sh)
#   migrate: node ace migration:run --force             (one-off; RUN_MIGRATIONS=true also works)
# See docker/entrypoint.sh. Self-hosted example: deploy/compose/. Managed examples: terraform/.

ARG NODE_VERSION=24

# ---------------------------------------------------------------- build
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /app

# bun.lock is the lockfile of record for this repo.
RUN npm install -g bun@1.4.4

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
# `node ace build` compiles the server + Vite assets into /app/build.
# Env vars are not validated by the build, so no secrets are needed here.
RUN node ace build

# Production-only dependencies for the compiled app.
WORKDIR /app/build
RUN bun install --frozen-lockfile --production

# ---------------------------------------------------------------- runtime
FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3333 \
    TZ=UTC \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    UV_PYTHON_INSTALL_DIR=/opt/python \
    UV_PROJECT_ENVIRONMENT=/app/python/pdf_worker/.venv \
    PDF_WORKER_PYTHON=/app/python/pdf_worker/.venv/bin/python
WORKDIR /app

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl tini \
 && rm -rf /var/lib/apt/lists/*

COPY --from=build /app/build ./

# Playwright Chromium (PDF export) and its system libraries, using the exact
# version resolved in the lockfile.
RUN npx --no-install playwright install --with-deps chromium \
 && rm -rf /var/lib/apt/lists/*

# PyMuPDF worker: reproducible venv from uv.lock (Python 3.13 is fetched by uv).
COPY --from=ghcr.io/astral-sh/uv:0.5.31 /uv /usr/local/bin/uv
COPY python/pdf_worker ./python/pdf_worker
RUN uv sync --project python/pdf_worker --frozen --no-dev --compile-bytecode \
 && chmod -R a+rX /opt/python

# OCR language data (tesseract.js reads it from the app root).
COPY eng.traineddata ./eng.traineddata

COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh \
 && mkdir -p /app/tmp && chown -R node:node /app/tmp /app/python/pdf_worker

USER node
# Fail the build if the Python venv cannot import PyMuPDF as the runtime user.
RUN /app/python/pdf_worker/.venv/bin/python -I -c "import pymupdf; print(pymupdf.__doc__)"
EXPOSE 3333
# The worker role has no HTTP server, so its healthcheck is a no-op (shell form so $APP_ROLE expands).
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD [ "$APP_ROLE" = "worker" ] || curl -fsS -o /dev/null "http://127.0.0.1:${PORT}/health/live" || exit 1

ENTRYPOINT ["/usr/bin/tini", "-g", "--", "/usr/local/bin/entrypoint.sh"]
CMD ["node", "bin/server.js"]

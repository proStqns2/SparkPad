# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────────────────────
# infra/devops/docker/api.Dockerfile — production image for apps/api.
#
# The engine is the only tier that speaks Socket.io and runs untrusted code
# submissions, so it gets:
#   • a non-root user,
#   • a pinned toolchain for the *local* execution fallback (python3, g++,
#     node, bash) so `engine=local` actually works inside the container,
#   • a read-only-where-possible runtime posture (see docker-compose.yml).
#
# Build context is the MONOREPO ROOT:
#   docker build -f infra/devops/docker/api.Dockerfile -t sparkforge/api .
# ─────────────────────────────────────────────────────────────────────────────
ARG NODE_VERSION=20.18.1

# ── Stage 1: dependencies ───────────────────────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/
COPY apps/api/package.json ./apps/api/
COPY packages/shared-types/package.json ./packages/shared-types/
COPY packages/database/package.json ./packages/database/
# Production deps only — the engine needs no bundler at runtime.
RUN npm ci --omit=dev --no-audit --no-fund

# ── Stage 2: runtime ────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS runtime

# Local execution fallback toolchain. If JUDGE0_URL or PISTON_URL is set these
# compilers are only a safety net; if they are not set, this is the whole
# execution story, so they are installed unconditionally.
RUN apt-get update \
 && apt-get install --no-install-recommends -y \
      python3 \
      gcc \
      g++ \
      default-jdk-headless \
      bash \
      ca-certificates \
      curl \
 && rm -rf /var/lib/apt/lists/*

# `timeout` and `nproc` are used by the executor to bound a runaway submission.
RUN apt-get update \
 && apt-get install --no-install-recommends -y coreutils procps \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production \
    ENGINE_PORT=4000 \
    NODE_OPTIONS=--max-old-space-size=1024

COPY --from=deps /repo/node_modules ./node_modules
COPY package.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/api/server ./apps/api/server
COPY packages/shared-types ./packages/shared-types

# The engine resolves `sparkpad-shared` through node_modules; recreate the
# workspace symlink that `npm ci` would have created in a full install.
#
# The link lives in /app/node_modules and the target in /app/packages, so the
# path is `../packages/shared-types` — one level up. (An earlier revision used
# `../../`, which points outside /app entirely and resolves to nothing; the
# engine then died on `ERR_MODULE_NOT_FOUND` at boot. The `test -d` below turns
# that class of mistake into a build failure instead of a runtime one.)
RUN mkdir -p node_modules \
 && ln -sfn ../packages/shared-types node_modules/sparkpad-shared \
 && test -d node_modules/sparkpad-shared/ \
 && chown -R node:node /app

# uid 1000 is the built-in `node` user.
USER node
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.ENGINE_PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# cwd must be apps/api: server/config.js walks up from its own file location to
# find the repo root, and the engine expects ./server/index.js relative to here.
WORKDIR /app/apps/api
CMD ["node", "server/index.js"]

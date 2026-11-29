# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────────────────────
# infra/devops/docker/web.Dockerfile — production image for apps/web.
#
# Multi-stage: deps → build → runtime. The runtime layer contains the Next.js
# standalone server bundle only, so the final image carries no toolchain and no
# dev dependencies.
#
# Build context is the MONOREPO ROOT, not apps/web:
#   docker build -f infra/devops/docker/web.Dockerfile -t sparkforge/web .
# ─────────────────────────────────────────────────────────────────────────────
ARG NODE_VERSION=20.18.1

# ── Stage 1: install every workspace dependency (cached on manifests only) ───
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1

# Copy only the manifests first. A source edit then cannot bust the npm layer.
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/
COPY apps/api/package.json ./apps/api/
COPY packages/shared-types/package.json ./packages/shared-types/
# The API workspace's sibling package must exist for npm to resolve the graph.
COPY packages/database/package.json ./packages/database/
COPY packages/ai/package.json ./packages/ai/
RUN npm ci --include=dev --no-audit --no-fund

# ── Stage 2: compile the Next.js app ────────────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_OUTPUT=standalone \
    NODE_OPTIONS=--max-old-space-size=4096

COPY --from=deps /repo/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY apps ./apps
COPY packages ./packages

# Next inlines NEXT_PUBLIC_* at build time; they must be present *here*, not at
# runtime. Passing them as --build-arg keeps them out of the image history of
# the runtime stage.
ARG NEXT_PUBLIC_SUPABASE_URL=""
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY=""
ARG NEXT_PUBLIC_SOCKET_URL=""
ARG NEXT_PUBLIC_STUN_URLS=""
ARG NEXT_PUBLIC_TURN_URL=""
ENV NEXT_PUBLIC_SUPABASE_URL=${NEXT_PUBLIC_SUPABASE_URL} \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=${NEXT_PUBLIC_SUPABASE_ANON_KEY} \
    NEXT_PUBLIC_SOCKET_URL=${NEXT_PUBLIC_SOCKET_URL} \
    NEXT_PUBLIC_STUN_URLS=${NEXT_PUBLIC_STUN_URLS} \
    NEXT_PUBLIC_TURN_URL=${NEXT_PUBLIC_TURN_URL}

RUN npm run build --workspace @sparkpad/web

# ── Stage 3: runtime ────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# `node` (uid 1000) ships with the official image. Never run the web tier as
# root: it serves user-uploaded avatars and arbitrary room content.
RUN groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs nextjs

# Next's standalone output mirrors the monorepo layout:
#   apps/web/.next/standalone/  → server.js + traced node_modules
#   apps/web/.next/static/      → hashed JS/CSS chunks
#   apps/web/public/            → icons, favicon
COPY --from=build --chown=nextjs:nodejs /repo/apps/web/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=nextjs:nodejs /repo/apps/web/public ./apps/web/public

USER nextjs
EXPOSE 3000

# Next standalone warns if this is missing; the container must serve on 0.0.0.0
# to be reachable through the platform's preview proxy.
ENV HOSTNAME=0.0.0.0

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/web/server.js"]

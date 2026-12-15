# syntax=docker/dockerfile:1
# apps/landing (Next.js standalone, static marketing site, no DB). Build context: repo root.
#   docker build -f docker/landing.Dockerfile -t arquita-landing .
ARG NODE_IMAGE=node:26-slim

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN npm install -g pnpm@12.15.0 turbo@2.11.13 && npm cache clean --force
WORKDIR /repo

# 1. Prune the monorepo down to what apps/landing needs.
FROM base AS prune
COPY . .
RUN turbo prune @arquita/landing --docker

# 2. Install dependencies (cached while manifests/lockfile are unchanged), then build.
FROM base AS build
COPY --from=prune /repo/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY --from=prune /repo/out/full/ .
# NEXT_PUBLIC_* values are inlined at build time: pass the real public URLs.
ARG NEXT_PUBLIC_APP_URL=http://localhost:3001
ARG NEXT_PUBLIC_LANDING_URL=http://localhost:3000
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_LANDING_URL=$NEXT_PUBLIC_LANDING_URL \
    NEXT_TELEMETRY_DISABLED=1
RUN mkdir -p apps/landing/public \
 && pnpm --filter @arquita/landing build

# 3. Minimal runtime: standalone server + static assets, non-root.
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/landing/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/landing/.next/static ./apps/landing/.next/static
COPY --from=build --chown=node:node /repo/apps/landing/public ./apps/landing/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/landing/server.js"]

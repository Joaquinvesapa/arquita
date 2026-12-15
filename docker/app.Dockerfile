# syntax=docker/dockerfile:1
# apps/app (Next.js standalone). Build context: repo root.
#   docker build -f docker/app.Dockerfile -t arquita-app .
# Node 26 has no bundled corepack, so pnpm is pinned via npm (same as packageManager).
ARG NODE_IMAGE=node:26-slim

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN npm install -g pnpm@12.15.0 turbo@2.11.13 && npm cache clean --force
WORKDIR /repo

# 1. Prune the monorepo down to what apps/app needs.
FROM base AS prune
COPY . .
RUN turbo prune @arquita/app --docker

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
RUN pnpm --filter @arquita/db db:generate \
 && mkdir -p apps/app/public \
 && pnpm --filter @arquita/app build

# 3. Operator CLI to create accountant accounts (there is no public sign-up).
#    Not part of the running stack; used via the compose `tools` profile:
#    docker compose ... run --rm user-create --username <usuario> [--name <nombre>]
FROM build AS cli
ENV NODE_ENV=production
USER node
WORKDIR /repo/apps/app
ENTRYPOINT ["node", "--conditions=react-server", "src/scripts/create-user.ts"]

# 4. Minimal runtime (default target): standalone server + static assets, non-root.
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3001 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/app/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/app/.next/static ./apps/app/.next/static
COPY --from=build --chown=node:node /repo/apps/app/public ./apps/app/public
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/app/server.js"]

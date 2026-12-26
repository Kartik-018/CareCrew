# syntax=docker/dockerfile:1
# One image for the web app, the worker and the commands (see docker-compose.yml for how each one starts).

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1 TURBO_TELEMETRY_DISABLED=1 CARECREW_STANDALONE=true
RUN corepack enable
# The packages are fetched first, so that a change to the code does not download them again.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .
# Not "--offline": pnpm asks the registry whether every package in the lockfile is old enough to be trusted.
RUN pnpm install --frozen-lockfile && pnpm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/apps/worker/dist ./apps/worker/dist
COPY --from=build /app/packages/store/migrations ./packages/store/migrations
# Marks the project folder, next to which the app looks for its data and migrations.
COPY --from=build /app/pnpm-workspace.yaml ./
# Only the demo keeps data here. A real clinic uses PostgreSQL.
RUN mkdir data && chown node:node data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health`).then((answer) => process.exit(answer.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/web/server.js"]

# syntax=docker/dockerfile:1
# npmrungame api + worker (aynı imaj, farklı komut). Bağlam repo kökü: docker compose -f docker/compose.yml build api

FROM node:24-bookworm-slim AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,target=/root/.npm npm ci -w @npmrungame/api -w @npmrungame/db -w @npmrungame/shared --ignore-scripts --no-audit --no-fund
COPY packages/db packages/db
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @npmrungame/db && npm run build -w @npmrungame/shared && npm run build -w @npmrungame/api \
    && find apps/api/dist -name "*.spec.*" -delete

# Veritabanı şemasını günceller, sonra kapanır (docker compose run --rm migrate)
FROM build AS migrate
WORKDIR /repo/packages/db
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
# Şema motoru derlerken insin, canlıda internete muhtaç olmasın
RUN node /repo/node_modules/@prisma/engines/dist/scripts/postinstall.js
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

FROM build AS prod-deps
RUN npm prune --omit=dev --ignore-scripts --no-audit --no-fund -w @npmrungame/api -w @npmrungame/db -w @npmrungame/shared

FROM node:24-bookworm-slim AS api
WORKDIR /repo
ENV NODE_ENV=production PORT=3001
COPY --from=prod-deps /repo/package.json ./
COPY --from=prod-deps /repo/node_modules ./node_modules
COPY --from=prod-deps /repo/packages/db/package.json packages/db/
COPY --from=prod-deps /repo/packages/db/dist packages/db/dist
COPY --from=prod-deps /repo/packages/shared/package.json packages/shared/
COPY --from=prod-deps /repo/packages/shared/dist packages/shared/dist
COPY --from=prod-deps /repo/apps/api/package.json apps/api/
COPY --from=prod-deps /repo/apps/api/dist apps/api/dist
USER node
WORKDIR /repo/apps/api
EXPOSE 3001
CMD ["node", "dist/main.js"]

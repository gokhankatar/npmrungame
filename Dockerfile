# syntax=docker/dockerfile:1
# npmrungame web (Nuxt). Derleme gizli anahtar İSTEMEZ; hepsi çalışırken docker/start.mjs ile verilir.

FROM node:24-bookworm-slim AS build
WORKDIR /app
# Nuxt'ın postinstall'ı (nuxt prepare) kaynak ister; kaynak aşağıda geldiği için betikler atlanır
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY . .
ENV NODE_OPTIONS=--max-old-space-size=4096 \
    NUXT_TELEMETRY_DISABLED=1 \
    NITRO_PRESET=node-server
# .env'den yalnızca Sentry DSN okunur (tarayıcı paketine girer, gizli değildir); dosya imajda kalmaz
RUN --mount=type=secret,id=app_env \
    NUXT_PUBLIC_SENTRY_DSN="$(node -e 'try{process.loadEnvFile("/run/secrets/app_env")}catch{};process.stdout.write(process.env.NUXT_PUBLIC_SENTRY_DSN||"")')" \
    npx nuxt build \
    && find .output/public -name "*.map" -delete   # kaynak haritaları herkese açık kalmasın

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.output ./.output
COPY --chown=node:node docker/start.mjs ./start.mjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "start.mjs"]

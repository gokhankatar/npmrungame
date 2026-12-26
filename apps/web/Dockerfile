# syntax=docker/dockerfile:1
# npmrungame web (Nuxt). Derleme bağlamı repo köküdür: docker compose -f docker/compose.yml build web
# Derleme gizli anahtar İSTEMEZ; hepsi çalışırken apps/web/start.mjs ile verilir.

FROM node:24-bookworm-slim AS build
WORKDIR /repo
# Nuxt'ın postinstall'ı (nuxt prepare) kaynak ister; kaynak aşağıda geldiği için betikler atlanır
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,target=/root/.npm npm ci -w @npmrungame/web --ignore-scripts --no-audit --no-fund
COPY packages/shared packages/shared
COPY apps/web apps/web
WORKDIR /repo/apps/web
ENV NODE_OPTIONS=--max-old-space-size=4096 \
    NUXT_TELEMETRY_DISABLED=1 \
    NITRO_PRESET=node-server
# .env'den yalnızca Sentry DSN okunur (tarayıcı paketine girer, gizli değildir); dosya imajda kalmaz
RUN --mount=type=secret,id=app_env \
    NUXT_PUBLIC_SENTRY_DSN="$(node -e 'try{process.loadEnvFile("/run/secrets/app_env")}catch{};process.stdout.write(process.env.NUXT_PUBLIC_SENTRY_DSN||"")')" \
    npx nuxt build \
    && find .output/public -name "*.map" -delete   # kaynak haritaları herkese açık kalmasın
# Nitro, sharp'ın platforma özel ikili paketlerini (@img/*) çıktıya almıyor; yoksa Piksel Avı 500 verir.
# Paket yoksa cp hata verir ve derleme durur (sessizce bozuk imaj çıkmasın).
RUN mkdir -p .output/server/node_modules/@img \
    && cp -r /repo/node_modules/@img/sharp-linux-x64 /repo/node_modules/@img/sharp-libvips-linux-x64 .output/server/node_modules/@img/
# Aynı sebeple onnxruntime-node (sahne aramasının çalıştırıcısı) da elle gelir; yalnızca Linux x64 CPU ikilisi kalır
RUN rm -rf .output/server/node_modules/onnxruntime-common \
    && cp -r /repo/node_modules/onnxruntime-node /repo/node_modules/onnxruntime-common .output/server/node_modules/ \
    && cd .output/server/node_modules/onnxruntime-node/bin/napi-v* \
    && rm -rf darwin win32 linux/arm64 linux/x64/*cuda* linux/x64/*tensorrt* \
    && ls linux/x64/onnxruntime_binding.node
# Sahne araması için yerel dil modeli (~120 MB) imaja gömülür: çalışırken internetten indirilmez
RUN cd /repo && node --input-type=module -e 'import { env, pipeline } from "@huggingface/transformers"; env.cacheDir = "/repo/models"; const p = await pipeline("feature-extraction", "Xenova/multilingual-e5-small", { dtype: "q8" }); const o = await p("query: deneme", { pooling: "mean", normalize: true }); if (o.dims.at(-1) !== 384) process.exit(1);'

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /repo/apps/web/.output ./.output
COPY --from=build --chown=node:node /repo/models ./models
ENV MODEL_DIR=/app/models
COPY --chown=node:node apps/web/start.mjs ./start.mjs
# ASR fallback (altyazısız videolar): sesi indirmek için yt-dlp (standalone) + ffmpeg.
# Yalnızca YOUTUBE_ASR=1 iken kullanılır; kurulu olması zarar vermez.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg curl ca-certificates \
    && curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp \
    && rm -rf /var/lib/apt/lists/*
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "start.mjs"]

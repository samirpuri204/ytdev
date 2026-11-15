# yt-dlp + ffmpeg worker, container-friendly (Railway, Fly, any Docker host).
FROM node:20-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npx tsc -p tsconfig.json

FROM node:20-slim
# yt-dlp: the plain `yt-dlp` release asset is a Python zipapp and this image has
# no python3, so it installs fine but exits non-zero ("engine_missing"). The
# platform-specific `yt-dlp_linux*` assets are self-contained binaries. The
# --version call makes a broken install fail the build instead of the first job.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg curl ca-certificates \
 && ARCH="$(dpkg --print-architecture)" \
 && case "$ARCH" in \
      arm64) YT_ASSET=yt-dlp_linux_aarch64 ;; \
      *)     YT_ASSET=yt-dlp_linux ;; \
    esac \
 && curl -fsSL "https://github.com/yt-dlp/yt-dlp/releases/latest/download/${YT_ASSET}" -o /usr/local/bin/yt-dlp \
 && chmod +x /usr/local/bin/yt-dlp \
 && /usr/local/bin/yt-dlp --version \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build /app/dist ./dist
COPY package.json ./

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    ALLOW_PUBLIC_BIND=1 \
    PORT=8787

EXPOSE 8787
CMD ["node", "dist/server.js"]

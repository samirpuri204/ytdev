#!/usr/bin/env bash
# YTDEV Mac worker — one-time setup.
set -euo pipefail

cd "$(dirname "$0")"
BOLD="$(tput bold 2>/dev/null || true)"; DIM="$(tput dim 2>/dev/null || true)"; OFF="$(tput sgr0 2>/dev/null || true)"
ok()   { echo "  ✓ $*"; }
warn() { echo "  ! $*"; }
die()  { echo "  ✖ $*" >&2; exit 1; }

echo
echo "${BOLD}YTDEV Mac worker — install${OFF}"
echo "────────────────────────────────────────────"

# --- Node -------------------------------------------------------------------
command -v node >/dev/null 2>&1 || die "Node.js is not installed. Install it: brew install node"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 20 ] || die "Node ${NODE_MAJOR} is too old — the worker needs Node 20 or newer."
ok "node $(node -v)"

# --- Engine -----------------------------------------------------------------
if command -v yt-dlp >/dev/null 2>&1; then
  ok "yt-dlp $(yt-dlp --version)"
else
  warn "yt-dlp not found."
  echo "      Install it with:  brew install yt-dlp"
  echo "      Then re-run this script."
fi

if command -v ffmpeg >/dev/null 2>&1; then
  ok "ffmpeg $(ffmpeg -version | head -1 | cut -d' ' -f3)"
else
  warn "ffmpeg not found — separate video/audio streams cannot be merged."
  echo "      Install it with:  brew install ffmpeg"
fi

if command -v cloudflared >/dev/null 2>&1; then
  ok "cloudflared $(cloudflared --version 2>&1 | awk '{print $3}')"
else
  warn "cloudflared not found — the worker cannot be reached from Vercel without it."
  echo "      Install it with:  brew install cloudflared"
fi

# --- Dependencies -----------------------------------------------------------
echo
echo "  Installing build dependencies…"
npm install --no-audit --no-fund >/dev/null
npm run build >/dev/null
ok "TypeScript built into dist/"

# --- Secret -----------------------------------------------------------------
if [ -f .env ]; then
  ok ".env already exists — leaving it alone"
else
  SECRET="$(openssl rand -hex 32)"
  sed "s|^WORKER_SECRET=.*|WORKER_SECRET=${SECRET}|" .env.example > .env
  chmod 600 .env
  ok ".env created with a fresh WORKER_SECRET"
  echo
  echo "${BOLD}  Copy this into Vercel as MAC_WORKER_SECRET:${OFF}"
  echo "  ${SECRET}"
fi

echo
echo "────────────────────────────────────────────"
echo "  Next:"
echo "    1. ./start.sh --tunnel      # starts the worker + a temporary HTTPS tunnel"
echo "    2. Copy the trycloudflare.com URL into MAC_WORKER_URL on Vercel"
echo "    3. Set PUBLIC_BASE_URL in .env to that same URL, then restart"
echo "    4. ./health-check.sh"
echo

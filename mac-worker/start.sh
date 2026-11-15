#!/usr/bin/env bash
# Start the YTDEV worker (and optionally a Cloudflare tunnel).
#   ./start.sh                 worker only
#   ./start.sh --tunnel        worker + quick trycloudflare tunnel (testing)
#   ./start.sh --named-tunnel  worker + named tunnel from cloudflared/config.yml
#   ./start.sh --pm2           run under PM2 if installed
set -euo pipefail

cd "$(dirname "$0")"
BOLD="$(tput bold 2>/dev/null || true)"; OFF="$(tput sgr0 2>/dev/null || true)"

[ -f .env ] || { echo "  ✖ .env missing. Run ./install.sh first."; exit 1; }
[ -f dist/server.js ] || npm run build

# Load env without exporting comments or empty values.
set -a
# shellcheck disable=SC1091
. ./.env
set +a

PORT="${PORT:-8787}"
HOST="${HOST:-127.0.0.1}"

if [ -f .pid ] && kill -0 "$(cat .pid)" 2>/dev/null; then
  echo "  ! Worker already running (pid $(cat .pid)). Use ./stop.sh first."
  exit 1
fi

MODE="node"
for arg in "$@"; do
  case "$arg" in
    --pm2) MODE="pm2" ;;
  esac
done

if [ "$MODE" = "pm2" ] && command -v pm2 >/dev/null 2>&1; then
  pm2 start ecosystem.config.cjs --update-env
  pm2 save
  echo "  ✓ worker started under PM2"
else
  nohup node dist/server.js >> worker.log 2>&1 &
  echo $! > .pid
  echo "  ✓ worker started (pid $(cat .pid)) → http://${HOST}:${PORT}"
fi

# Wait for readiness.
for _ in $(seq 1 30); do
  if curl -fsS "http://${HOST}:${PORT}/health" -H "x-worker-secret: ${WORKER_SECRET}" >/dev/null 2>&1; then
    echo "  ✓ health check passed"
    break
  fi
  sleep 0.4
done

TUNNEL_MODE=""
for arg in "$@"; do
  case "$arg" in
    --tunnel) TUNNEL_MODE="quick" ;;
    --named-tunnel) TUNNEL_MODE="named" ;;
  esac
done

if [ "$TUNNEL_MODE" = "quick" ]; then
  command -v cloudflared >/dev/null 2>&1 || { echo "  ✖ cloudflared not installed."; exit 1; }
  echo
  echo "${BOLD}  Starting a temporary tunnel — copy the https://*.trycloudflare.com URL it prints.${OFF}"
  echo "  (Ctrl-C stops the tunnel; the worker keeps running.)"
  cloudflared tunnel --url "http://${HOST}:${PORT}" --no-autoupdate 2>&1 \
    | tee tunnel.log \
    | grep --line-buffered -Eo 'https://[a-z0-9-]+\.trycloudflare\.com'
elif [ "$TUNNEL_MODE" = "named" ]; then
  command -v cloudflared >/dev/null 2>&1 || { echo "  ✖ cloudflared not installed."; exit 1; }
  [ -f cloudflared/config.yml ] || { echo "  ✖ cloudflared/config.yml missing (copy the example)."; exit 1; }
  echo "  Starting named tunnel…"
  cloudflared tunnel --config cloudflared/config.yml run
fi

echo
echo "  Stop with: ./stop.sh"

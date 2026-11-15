#!/usr/bin/env bash
# Probe the worker locally, and the public tunnel if PUBLIC_BASE_URL is set.
set -uo pipefail

cd "$(dirname "$0")"
set -a; . ./.env 2>/dev/null || true; set +a
PORT="${PORT:-8787}"; HOST="${HOST:-127.0.0.1}"

pretty() {
  if command -v python3 >/dev/null 2>&1; then python3 -m json.tool; else cat; fi
}

echo
echo "── local: http://${HOST}:${PORT}/health ──────────────────"
LOCAL="$(curl -sS -m 10 -H "x-worker-secret: ${WORKER_SECRET}" "http://${HOST}:${PORT}/health" || true)"
if [ -z "$LOCAL" ]; then
  echo "  ✖ worker is not answering on ${HOST}:${PORT}"
  echo "    start it with ./start.sh"
else
  echo "$LOCAL" | pretty
fi

if [ -n "${PUBLIC_BASE_URL:-}" ]; then
  echo
  echo "── public: ${PUBLIC_BASE_URL}/health ─────────────────────"
  PUBLIC="$(curl -sS -m 15 -H "x-worker-secret: ${WORKER_SECRET}" "${PUBLIC_BASE_URL}/health" || true)"
  if [ -z "$PUBLIC" ]; then
    echo "  ✖ tunnel is not reachable — check cloudflared and the URL"
  else
    echo "$PUBLIC" | pretty
  fi

  echo
  echo "── auth rejection (must be 401) ──────────────────────────"
  CODE="$(curl -s -o /dev/null -w '%{http_code}' -m 15 "${PUBLIC_BASE_URL}/health")"
  echo "  HTTP ${CODE}$([ "$CODE" = "401" ] && echo '  ✓' || echo '  ✖ expected 401')"
fi

echo
echo "Reminder: a reachable worker does not prove YouTube extraction works."
echo "Run ../api/info against a YouTube URL, or node tests/run.mjs."
echo

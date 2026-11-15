#!/usr/bin/env bash
# Stop the worker, any tunnel it started, and clean its temp workspace.
set -euo pipefail

cd "$(dirname "$0")"

if command -v pm2 >/dev/null 2>&1 && pm2 describe ytdev-worker >/dev/null 2>&1; then
  pm2 stop ytdev-worker >/dev/null 2>&1 || true
  pm2 delete ytdev-worker >/dev/null 2>&1 || true
  echo "  ✓ PM2 process stopped"
fi

if [ -f .pid ]; then
  PID="$(cat .pid)"
  if kill -0 "$PID" 2>/dev/null; then
    kill "$PID"
    for _ in $(seq 1 20); do
      kill -0 "$PID" 2>/dev/null || break
      sleep 0.2
    done
    kill -9 "$PID" 2>/dev/null || true
    echo "  ✓ worker stopped (pid $PID)"
  else
    echo "  ! stale pid file, worker was not running"
  fi
  rm -f .pid
else
  echo "  ! no pid file — nothing to stop"
fi

# Tunnels are separate processes.
pkill -f "cloudflared tunnel --url http://127.0.0.1" 2>/dev/null && echo "  ✓ quick tunnel stopped" || true

# Leave no temp media behind.
set -a; . ./.env 2>/dev/null || true; set +a
TMP="${WORKER_TMP_DIR:-${TMPDIR:-/tmp}/ytdev-worker}"
if [ -d "$TMP" ]; then
  rm -rf "$TMP"
  echo "  ✓ temp workspace cleared ($TMP)"
fi

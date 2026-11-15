#!/bin/sh
# YTDEV installer — https://samirpuri.com.np
# Installs the ytdev command. Safe to re-run; it upgrades in place.

set -eu

VERSION="1.3.1"
WHEEL_URL="${YTDEV_WHEEL_URL:-https://ytdev-three.vercel.app/ytdev-${VERSION}-py3-none-any.whl}"
TMP="${TMPDIR:-/tmp}/ytdev-install.$$"

say() { printf '  %s\n' "$1"; }
fail() {
  printf '\n  ytdev: %s\n\n' "$1" >&2
  exit 1
}

say "YTDEV ${VERSION} · Samir Puri · https://samirpuri.com.np"
say ""

# ---- python -----------------------------------------------------------------
if ! command -v python3 >/dev/null 2>&1; then
  fail "python3 is required. macOS: brew install python · Debian: sudo apt install python3"
fi

PY_OK=$(python3 -c 'import sys; print(1 if sys.version_info >= (3, 9) else 0)' 2>/dev/null || echo 0)
[ "$PY_OK" = "1" ] || fail "python 3.9 or newer is required (found $(python3 -V 2>&1))"

# ---- download ---------------------------------------------------------------
mkdir -p "$TMP"
trap 'rm -rf "$TMP"' EXIT
# The filename must stay a valid wheel name: pipx/uv reject "ytdev.whl".
WHEEL="$TMP/ytdev-${VERSION}-py3-none-any.whl"

if command -v curl >/dev/null 2>&1; then
  curl -fsSL "$WHEEL_URL" -o "$WHEEL" || fail "could not download $WHEEL_URL"
elif command -v wget >/dev/null 2>&1; then
  wget -q "$WHEEL_URL" -O "$WHEEL" || fail "could not download $WHEEL_URL"
else
  fail "curl or wget is required to download the package"
fi

# ---- install ----------------------------------------------------------------
if command -v pipx >/dev/null 2>&1; then
  say "installing with pipx …"
  pipx install --force "$WHEEL" >/dev/null 2>&1 || fail "pipx could not install the package"
  BIN="$(pipx environment --value PIPX_BIN_DIR 2>/dev/null || echo "$HOME/.local/bin")"
else
  # A private venv works on every Python, including the ones that refuse
  # `pip install --user` because the OS manages them.
  say "installing into ~/.ytdev (pipx not found) …"
  VENV="$HOME/.ytdev/venv"
  python3 -m venv "$VENV" >/dev/null 2>&1 || fail "could not create a virtual environment"
  "$VENV/bin/python" -m pip install --quiet --upgrade pip >/dev/null 2>&1 || true
  "$VENV/bin/python" -m pip install --quiet --force-reinstall "$WHEEL" >/dev/null 2>&1 ||
    fail "pip could not install the package"
  BIN="$HOME/.local/bin"
  mkdir -p "$BIN"
  ln -sf "$VENV/bin/ytdev" "$BIN/ytdev"
fi

# ---- ffmpeg -----------------------------------------------------------------
if ! command -v ffmpeg >/dev/null 2>&1; then
  say ""
  say "ffmpeg is missing — needed to merge video + audio into one mp4."
  say "  macOS:   brew install ffmpeg"
  say "  Debian:  sudo apt install -y ffmpeg"
  say "  Windows: winget install Gyan.FFmpeg"
fi

# ---- path -------------------------------------------------------------------
case ":$PATH:" in
  *":$BIN:"*) ;;
  *)
    say ""
    say "add this line to your shell profile (~/.zshrc or ~/.bashrc):"
    say "  export PATH=\"$BIN:\$PATH\""
    say "then open a new terminal."
    ;;
esac

say ""
if command -v ytdev >/dev/null 2>&1; then
  say "installed. run:"
else
  say "installed to $BIN/ytdev. run:"
fi
say "  ytdev              open the app"
say "  ytdev --platforms  what it can read"
say "  ytdev --about      credits"
say ""

"""Shared pieces: the engine, the selectors, the messages.

Kept separate so the one-shot CLI and the interactive app cannot drift apart.
"""

from __future__ import annotations

import os
from typing import Any, Optional

APP = "YTDEV"
TAGLINE = "pull any link from the open web"
DEFAULT_TEMPLATE = "%(title)s [%(id)s].%(ext)s"

# yt-dlp is the engine; it stays a named dependency rather than being copied,
# so extractor updates keep coming from upstream.
try:
    import yt_dlp
    from yt_dlp.utils import DownloadError
except ImportError:  # pragma: no cover - only when the dep is missing
    yt_dlp = None  # type: ignore[assignment]
    DownloadError = Exception  # type: ignore[misc,assignment]


def build_selector(quality: Optional[int]) -> str:
    """H.264 first: VP9/AV1 in mp4 opens but plays audio-only on Apple players."""
    if not quality:
        return "bv*[vcodec^=avc1]+ba[ext=m4a]/bv*+ba/b"
    return (
        f"bv*[height<={quality}][vcodec^=avc1]+ba[ext=m4a]"
        f"/bv*[height<={quality}]+ba"
        f"/b[height<={quality}]/b"
    )


def human_size(value: Optional[float]) -> str:
    if not value:
        return "?"
    units = ["B", "KB", "MB", "GB", "TB"]
    i = 0
    v = float(value)
    while v >= 1024 and i < len(units) - 1:
        v /= 1024
        i += 1
    return f"{v:.1f} {units[i]}" if v < 100 else f"{v:.0f} {units[i]}"


def human_rate(value: Optional[float]) -> str:
    if not value:
        return "?"
    return human_size(value).replace("B", "B/s", 1) if value < 1024 else human_size(value) + "/s"


def human_duration(seconds: Optional[float]) -> str:
    if not seconds:
        return "?"
    total = int(seconds)
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def friendly_error(message: Any) -> Optional[str]:
    """A short, actionable hint, or None when yt-dlp already said it better."""
    text = str(message)
    low = text.lower()
    if "not a bot" in low or "sign in to confirm" in low:
        return (
            "This network looks like a datacenter or VPN, so the site wants proof of life.\n"
            "  Try:  ytdev -c chrome <url>   (reads your signed-in cookies locally)\n"
            "  Or drop the VPN and rerun."
        )
    if "requested format is not available" in low:
        return (
            "That selector matched nothing on this source.\n"
            "  See what exists:  ytdev --list <url>\n"
            "  Then loosen it:   ytdev -q 480 <url>"
        )
    if "ffmpeg" in low or "ffprobe" in low:
        return (
            "ffmpeg is missing, so separate video and audio tracks cannot be merged.\n"
            "  macOS: brew install ffmpeg   ·   Debian: sudo apt install ffmpeg"
        )
    if "commonmistakes" in low and "doesn't make any sense" in low:
        return "That does not look like a link. Paste the full https:// address."
    return None


def params_for(
    *,
    quality: Optional[int] = None,
    audio: bool = False,
    fmt: Optional[str] = None,
    output: Optional[str] = None,
    paths: Optional[str] = None,
    playlist: bool = False,
    subtitles: bool = False,
    cookies: Optional[str] = None,
    noplaylist_default: bool = True,
    progress_hook: Optional[Any] = None,
) -> dict[str, Any]:
    params: dict[str, Any] = {
        "outtmpl": {"default": output or DEFAULT_TEMPLATE},
        "noplaylist": noplaylist_default and not playlist,
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "consoletitle": False,
    }
    if paths:
        params["paths"] = {"home": paths}
    if cookies:
        params["cookiesfrombrowser"] = (cookies,)
    if progress_hook:
        params["progress_hooks"] = [progress_hook]

    if audio:
        params["format"] = "bestaudio/best"
        params["postprocessors"] = [
            {"key": "FFmpegExtractAudio", "preferredcodec": "mp3", "preferredquality": "0"}
        ]
    else:
        params["format"] = fmt or build_selector(quality)
        params["merge_output_format"] = "mp4"

    if subtitles:
        params["writesubtitles"] = True
        params["writeautomaticsub"] = True
        params["subtitleslangs"] = ["en.*"]

    return params


def resolve_output_path(prepared: str, audio: bool) -> str:
    """prepare_filename reports the pre-postprocessor name; prefer what exists."""
    stem, _ = os.path.splitext(prepared)
    candidates = [prepared]
    candidates.append(f"{stem}.mp3" if audio else f"{stem}.mp4")
    candidates += [f"{stem}.mp4", f"{stem}.mkv", f"{stem}.webm"]
    for candidate in candidates:
        if os.path.exists(candidate):
            return candidate
    return prepared

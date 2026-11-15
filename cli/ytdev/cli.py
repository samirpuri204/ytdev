"""ytdev — command line front end.

    ytdev                     open the app (interactive)
    ytdev <url>               one-shot download, best mp4 that plays everywhere
    ytdev -q 720 <url>        cap the resolution
    ytdev -a <url>            audio only, mp3
    ytdev --list <url>        what the source actually serves
    ytdev --about             who made this

Developed by Samir Puri · https://samirpuri.com.np
"""

from __future__ import annotations

import argparse
import os
import shutil
import sys
from pathlib import Path
from typing import Any, Optional, Sequence

from . import __author__, __author_url__, __version__
from .core import (
    APP,
    TAGLINE,
    DownloadError,
    friendly_error,
    human_rate,
    human_size,
    params_for,
    resolve_output_path,
    yt_dlp,
)


def banner(stream=sys.stderr) -> None:
    if not stream.isatty():
        return
    print(f"  {APP} {__version__}  ·  {TAGLINE}", file=stream)
    print(f"  {__author_url__}", file=stream)
    print("", file=stream)


def make_hook():
    last = {"pct": -1}

    def hook(status: dict[str, Any]) -> None:
        if status.get("status") != "downloading":
            return
        total = status.get("total_bytes") or status.get("total_bytes_estimate")
        done = status.get("downloaded_bytes") or 0
        if not total:
            return
        pct = min(100.0, done / total * 100)
        # Throttle so a fast download does not reprint hundreds of lines.
        if pct - last["pct"] < 2 and pct < 100:
            return
        last["pct"] = pct
        eta = status.get("_eta_str", "").strip()
        line = f"\r  {APP}  {pct:5.1f}%  {human_rate(status.get('speed')):>10}"
        if eta and eta not in ("N/A", "Unknown"):
            line += f"  eta {eta}"
        sys.stderr.write(line + "   ")
        sys.stderr.flush()

    return hook


def run(urls: Sequence[str], args: argparse.Namespace) -> int:
    if yt_dlp is None:
        print(f"{APP}: the engine is missing. Install it with:  pip install -U yt-dlp", file=sys.stderr)
        return 2

    status = 0
    for url in urls:
        params = params_for(
            quality=args.quality,
            audio=args.audio,
            fmt=args.format,
            output=args.output,
            paths=args.paths,
            playlist=args.playlist,
            subtitles=args.subtitles,
            cookies=args.cookies_from_browser,
            progress_hook=None if args.list_formats else make_hook(),
        )
        if args.list_formats:
            params["listformats"] = True

        try:
            with yt_dlp.YoutubeDL(params) as ydl:
                info = ydl.extract_info(url, download=not args.list_formats)
                if not info or args.list_formats:
                    continue
                prepared = ydl.prepare_filename(info)
        except DownloadError as err:
            sys.stderr.write("\n")
            hint = friendly_error(err)
            if hint:
                print(f"  {APP}: that did not work.", file=sys.stderr)
                print("  " + hint.replace("\n", "\n  "), file=sys.stderr)
            status = 1
            continue
        except KeyboardInterrupt:
            sys.stderr.write("\n")
            print(f"  {APP}: cancelled.", file=sys.stderr)
            return 130

        sys.stderr.write("\n")

        if info.get("_type") == "playlist":
            entries = info.get("entries") or []
            print(f"  {APP}  {len(entries)} item(s) → {args.paths or '.'}")
            continue

        path = resolve_output_path(prepared, args.audio)
        size: Optional[float] = None
        if os.path.exists(path):
            size = float(os.path.getsize(path))
        else:
            candidate = info.get("filesize") or info.get("filesize_approx")
            size = float(candidate) if isinstance(candidate, (int, float)) else None
        size_txt = f" · {human_size(size)}" if size else ""
        print(f"  {APP}  saved  {path}{size_txt}")

    if not args.list_formats and status == 0:
        print(f"  {APP}  done · {__author__} · {__author_url__}", file=sys.stderr)
    return status


PLATFORM_GROUPS: list[tuple[str, str]] = [
    ("video", "youtube · vimeo · dailymotion · twitch · rumble · odysee · streamable · bitchute"),
    ("social", "instagram · tiktok · x / twitter · reddit · facebook · threads · snapchat · pinterest"),
    ("audio", "soundcloud · bandcamp · mixcloud · archive.org · audiomack · radiojavan"),
    ("live", "youtube live · twitch · kick · nicolive"),
    ("regional", "bilibili · weibo · youku · naver · vk · rutube"),
]

# Generated from yt-dlp's supportedsites.md, shipped with the package so the
# list is available offline and does not depend on a network call.
DATA = Path(__file__).with_name("data") / "supported_sites.txt"


def supported_rows() -> list[tuple[str, str]]:
    rows: list[tuple[str, str]] = []
    if not DATA.exists():
        return rows
    for line in DATA.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        name, _, desc = line.partition("\t")
        rows.append((name.strip(), desc.strip()))
    return rows


def _columns(items: list[str], cell: int = 27) -> None:
    width = shutil.get_terminal_size((100, 24)).columns
    cols = max(1, min(6, width // cell))
    if cols == 1:
        for item in items:
            print(f"    {item}")
        return
    rows = (len(items) + cols - 1) // cols
    for r in range(rows):
        line = "".join(
            f"{items[r + c * rows]:<{cell - 1}} " for c in range(cols) if r + c * rows < len(items)
        )
        print("  " + line.rstrip())


def platforms(term: str = "", full: bool = True, header: bool = True, in_app: bool = False) -> int:
    """Print what this install can read: summary, then the real extractor list."""
    rows = supported_rows()
    count = "?"
    engine_version = "not installed"
    if yt_dlp is not None:
        try:
            from yt_dlp.extractor import gen_extractors

            count = f"{len(gen_extractors()):,}"
        except Exception:  # noqa: BLE001 - the count is a nicety, not essential
            pass
        engine_version = getattr(getattr(yt_dlp, "version", None), "__version__", None) or "unknown"

    if term:
        q = term.lower()
        hits = [(n, d) for n, d in rows if q in n.lower() or q in d.lower()]
        if not hits:
            print(f"  no extractor matches {term!r}")
            print("  try:  ytdev --platforms    (full list)")
            return 1
        print(f"{APP} — {len(hits)} extractor(s) matching {term!r}")
        print("")
        for name, desc in hits[:200]:
            print(f"  {name:<34}{desc[:70]}")
        if len(hits) > 200:
            print(f"  … {len(hits) - 200} more")
        return 0

    if header:
        print(f"{APP} {__version__}")
        print(f"  engine   yt-dlp {engine_version} · {count} extractors installed")
        print(f"  sites    {len(rows):,} services in the shipped list (yt-dlp supportedsites.md)")
        print("")
        print("  by kind")
        for kind, sites in PLATFORM_GROUPS:
            print(f"    {kind:<9} {sites}")

    if not full:
        print("")
        print("  type all below for the full list" if in_app else "  full list:  ytdev --platforms")
        print(f"  {__author__} · {__author_url__}")
        return 0

    print("")
    print(f"  every service ({len(rows):,}, alphabetical) — filter with: ytdev --platforms <term>")
    print("")
    _columns([n for n, _ in rows])
    print("")
    print(f"  {__author__} · {__author_url__}")
    return 0


def parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="ytdev",
        description=f"{APP} {__version__} — {TAGLINE}. Run `ytdev` with no arguments to open the app.",
        epilog=f"Developed by {__author__} · {__author_url__}",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    p.add_argument("urls", nargs="*", metavar="URL", help="one or more links (omit to open the app)")
    p.add_argument("--app", action="store_true", help="open the interactive app")

    q = p.add_argument_group("quality")
    q.add_argument(
        "-q", "--quality", type=int, choices=[2160, 1440, 1080, 720, 480, 360],
        help="cap the resolution (default: best available)",
    )
    q.add_argument("-a", "--audio", action="store_true", help="audio only, converted to mp3")
    q.add_argument("--format", help="raw yt-dlp format selector, overrides -q")

    o = p.add_argument_group("output")
    o.add_argument("-o", "--output", help="filename template (default: %%(title)s [%%(id)s].%%(ext)s)")
    o.add_argument("-P", "--paths", help="download directory")
    o.add_argument("-p", "--playlist", action="store_true", help="download the whole playlist")
    o.add_argument("-s", "--subtitles", action="store_true", help="also fetch subtitles")
    o.add_argument(
        "-c", "--cookies-from-browser", metavar="BROWSER",
        help="read cookies from chrome / safari / firefox (only when a site asks for a login)",
    )

    i = p.add_argument_group("inspect")
    i.add_argument("--list", dest="list_formats", action="store_true", help="list available formats and exit")
    i.add_argument(
        "--platforms",
        nargs="?",
        const="",
        metavar="TERM",
        help="list the sites this install can read (optionally filter by a word)",
    )
    i.add_argument("--about", action="store_true", help="who made this")
    i.add_argument("--version", action="version", version=f"{APP} {__version__} · {__author__} · {__author_url__}")
    return p


def about() -> int:
    engine = getattr(yt_dlp, "version", None)
    engine_version = getattr(engine, "__version__", "not installed") if engine else "not installed"
    ffmpeg = shutil.which("ffmpeg") or "not found on PATH"
    print(f"{APP} {__version__}")
    print(f"  {TAGLINE}")
    print("")
    print(f"  developed by   {__author__}")
    print(f"  website        {__author_url__}")
    print(f"  engine         yt-dlp {engine_version}")
    print(f"  ffmpeg         {ffmpeg}")
    print("")
    print("  MIT licensed. yt-dlp is a separate project by its own authors and is")
    print("  used here as the extraction engine, with thanks.")
    return 0


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = parser().parse_args(argv)

    if args.about:
        return about()

    if args.platforms is not None:
        return platforms(args.platforms)

    if args.app or not args.urls:
        # A terminal gets the app; a pipe or cron job gets the help text so it
        # can never hang waiting for input that will not arrive.
        if args.app or (sys.stdin.isatty() and sys.stdout.isatty()):
            from .app import run_app

            return run_app()
        parser().print_help()
        print(f"\n  {APP} {__version__} · {__author__} · {__author_url__}")
        return 0

    banner()
    return run(args.urls, args)


if __name__ == "__main__":
    raise SystemExit(main())

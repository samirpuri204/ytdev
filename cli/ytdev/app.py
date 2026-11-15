"""The interactive app you get when you just type `ytdev`.

Paste one link or several, pick from the qualities the source actually serves,
watch it download, then choose what to do next. Everything is a numbered
prompt so it behaves the same in Terminal, iTerm, SSH or a tmux pane.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
from typing import Any, Optional

from . import __version__
from .core import (
    APP,
    TAGLINE,
    DownloadError,
    friendly_error,
    human_duration,
    human_rate,
    human_size,
    params_for,
    resolve_output_path,
    yt_dlp,
)

DIM = "\033[2m"
BOLD = "\033[1m"
GREEN = "\033[92m"
RED = "\033[91m"
YELLOW = "\033[93m"
RESET = "\033[0m"

OUT = sys.stdout
ERR = sys.stderr


def _colour(enabled: bool, code: str, text: str) -> str:
    return f"{code}{text}{RESET}" if enabled else text


class App:
    def __init__(self) -> None:
        self.tty = OUT.isatty()
        self.width = min(76, shutil.get_terminal_size((80, 24)).columns)
        self.output_dir = os.getcwd()
        self.last_links: list[str] = []

    # ---------------------------------------------------------------- chrome
    def c(self, code: str, text: str) -> str:
        return _colour(self.tty, code, text)

    def rule(self, char: str = "─") -> None:
        print(self.c(DIM, char * self.width))

    def clear(self) -> None:
        if self.tty:
            print("\033[2J\033[H", end="")

    def header(self) -> None:
        from .cli import supported_rows

        print("")
        print(f"  {self.c(BOLD, APP)} {self.c(DIM, __version__)}  ·  {TAGLINE}")
        print(f"  {self.c(DIM, 'https://samirpuri.com.np')}")
        print(
            f"  {self.c(DIM, f'{len(supported_rows()):,} supported services · type ')}"
            f"{self.c(GREEN, 'p')}{self.c(DIM, ' to list them')}"
        )
        print("")

    # ---------------------------------------------------------------- input
    def ask(self, prompt: str) -> Optional[str]:
        try:
            raw = input(f"  {self.c(GREEN, prompt)} ")
        except (EOFError, KeyboardInterrupt):
            return None
        # Arrow keys and other control sequences arrive in the input buffer as
        # ESC[...X. Strip them, or a choice like "3" reads as "\x1b[C3".
        raw = re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", raw)
        raw = re.sub(r"[\x00-\x1f\x7f]", "", raw)
        return raw.strip()

    def pause(self) -> None:
        self.ask("press enter to continue")

    # ---------------------------------------------------------------- links
    def platforms_screen(self, term: str = "") -> None:
        """Browse supported services without leaving the app."""
        from .cli import platforms

        print("")
        if term:
            platforms(term=term, header=False)
        else:
            platforms(full=False, in_app=True)

        while True:
            raw = self.ask("filter › (word, all, enter = back)")
            if not raw:
                print("")
                return
            low = raw.lower()
            if low in {"all", "*", "list", "everything"}:
                platforms(full=True, header=False)
                continue
            platforms(term=raw, header=False)

    def parse_links(self, raw: str) -> list[str]:
        parts = [p.strip().strip('"').strip("'") for p in raw.replace(",", " ").split()]
        return [p for p in parts if p]

    def read_links(self, prompt: str = "paste a link (or several) · p = platforms") -> Optional[list[str]]:
        while True:
            raw = self.ask(prompt)
            if raw is None:
                return None
            if raw.lower() in {"q", "quit", "exit"}:
                return None
            if raw.lower() in {"p", "platforms", "sites"} or raw.lower().startswith("p "):
                term = raw[2:].strip() if raw.lower().startswith("p ") else ""
                self.platforms_screen(term)
                continue
            links = self.parse_links(raw)
            if links:
                return links
            if raw == "":
                print(self.c(DIM, "  nothing pasted — try again, or type q to quit"))
                continue
            print(self.c(YELLOW, "  that does not look like a link"))

    # ---------------------------------------------------------------- probe
    def probe(self, links: list[str]) -> list[dict[str, Any]]:
        """Pull metadata for every link. Bad links are dropped, not fatal."""
        found: list[dict[str, Any]] = []
        if yt_dlp is None:
            print(self.c(RED, "  the engine is missing — pip install -U yt-dlp"))
            return found

        for link in links:
            print(self.c(DIM, f"  reading {link}"))
            try:
                with yt_dlp.YoutubeDL(
                    {"quiet": True, "no_warnings": True, "noplaylist": True, "noprogress": True}
                ) as ydl:
                    info = ydl.extract_info(link, download=False)
            except DownloadError as err:
                hint = friendly_error(err)
                print(self.c(RED, f"  ✗ {link}"))
                print("    " + (hint if hint else str(err).split("\n")[0]).replace("\n", "\n    "))
                continue
            except Exception as err:  # noqa: BLE001 - never let one link kill the app
                print(self.c(RED, f"  ✗ {link} — {err}"))
                continue

            if not info:
                continue
            if info.get("_type") == "playlist":
                entries = [e for e in (info.get("entries") or []) if e]
                if not entries:
                    print(self.c(RED, "  ✗ that link is an empty playlist"))
                    continue
                info = entries[0]

            heights = sorted(
                {
                    int(f["height"])
                    for f in info.get("formats", [])
                    if f.get("vcodec") not in (None, "none") and f.get("height")
                },
                reverse=True,
            )
            audio_size = None
            for f in info.get("formats", []):
                if f.get("acodec") not in (None, "none") and f.get("vcodec") in (None, "none"):
                    size = f.get("filesize") or f.get("filesize_approx")
                    if size and (audio_size is None or size > audio_size):
                        audio_size = size

            found.append(
                {
                    "url": link,
                    "title": info.get("title") or "untitled",
                    "duration": info.get("duration"),
                    "uploader": info.get("uploader"),
                    "heights": heights,
                    "audio_size": audio_size,
                    "sizes": self._sizes_by_height(info),
                }
            )
            label = found[-1]["title"]
            print(self.c(GREEN, f"  ✓ {label[:self.width - 24]}"))
            meta = []
            if found[-1]["duration"]:
                meta.append(human_duration(found[-1]["duration"]))
            if found[-1]["uploader"]:
                meta.append(str(found[-1]["uploader"]))
            if meta:
                print(self.c(DIM, "    " + " · ".join(meta)))
        return found

    @staticmethod
    def _sizes_by_height(info: dict[str, Any]) -> dict[int, float]:
        """Video-only size per height, best codec first — an estimate, not exact."""
        best: dict[int, float] = {}
        for f in info.get("formats", []):
            height = f.get("height")
            if f.get("vcodec") in (None, "none") or not height:
                continue
            size = f.get("filesize") or f.get("filesize_approx")
            if not size:
                continue
            h = int(height)
            preferred = str(f.get("vcodec", "")).startswith("avc1")
            if h not in best or preferred:
                best[h] = float(size)
        return best

    # ---------------------------------------------------------------- quality
    def choose_quality(self, item: dict[str, Any]) -> Optional[tuple[str, Optional[int], bool]]:
        """Returns (label, height_cap, audio_only)."""
        heights = item["heights"]
        options: list[tuple[str, Optional[int], bool]] = []

        top = heights[0] if heights else None
        options.append((f"best available{' · ' + str(top) + 'p' if top else ''}", None, False))
        for h in heights[:6]:
            options.append((f"{h}p", h, False))
        options.append(("audio only · mp3", None, True))

        print("")
        print(f"  {self.c(BOLD, 'choose a quality')}")
        for i, (label, height, audio) in enumerate(options, start=1):
            size = ""
            if audio:
                size = item["audio_size"] and f"~{human_size(item['audio_size'])}"
            elif height:
                size = item["sizes"].get(height) and f"~{human_size(item['sizes'][height])} video"
            print(f"   {self.c(GREEN, str(i))}  {label}" + (self.c(DIM, f"   {size}") if size else ""))
        print(f"   {self.c(DIM, '0')}  {self.c(DIM, 'back')}")

        while True:
            raw = self.ask(">")
            if raw is None:
                return None
            if raw in {"q", "quit"}:
                return None
            if raw in {"0", ""}:
                return None
            if raw.isdigit() and 1 <= int(raw) <= len(options):
                return options[int(raw) - 1]
            print(self.c(YELLOW, "  pick a number from the list"))

    # ---------------------------------------------------------------- download
    def progress_hook(self):
        state = {"last": -1}

        def hook(status: dict[str, Any]) -> None:
            if not ERR.isatty() or status.get("status") != "downloading":
                return
            total = status.get("total_bytes") or status.get("total_bytes_estimate") or 0
            done = status.get("downloaded_bytes") or 0
            if not total:
                return
            pct = min(100.0, done / total * 100)
            if pct - state["last"] < 1 and pct < 100:
                return
            state["last"] = pct
            bar_width = max(10, self.width - 38)
            filled = int(bar_width * pct / 100)
            bar = "█" * filled + "░" * (bar_width - filled)
            line = (
                f"\r  {self.c(GREEN, bar)} {pct:5.1f}%  "
                f"{human_rate(status.get('speed')):>10}  "
                f"eta {status.get('_eta_str', '?').strip():>5}"
            )
            ERR.write(line)
            ERR.flush()

        return hook

    def download(self, item: dict[str, Any], label: str, height: Optional[int], audio: bool) -> bool:
        if yt_dlp is None:
            print(self.c(RED, "  the engine is missing — pip install -U yt-dlp"))
            return False
        if ERR.isatty():
            ERR.write("\n")
        print(f"  {self.c(DIM, '↓')} {label}  ·  {item['title'][: self.width - 30]}")

        params = params_for(
            quality=height,
            audio=audio,
            paths=self.output_dir,
            progress_hook=self.progress_hook(),
        )
        try:
            with yt_dlp.YoutubeDL(params) as ydl:
                info = ydl.extract_info(item["url"], download=True)
                if not info:
                    print(self.c(RED, "  ✗ nothing came back"))
                    return False
                prepared = ydl.prepare_filename(info)
        except DownloadError as err:
            if ERR.isatty():
                ERR.write("\n")
            hint = friendly_error(err)
            print(self.c(RED, "  ✗ that did not work"))
            print("    " + (hint if hint else str(err).split("\n")[0]).replace("\n", "\n    "))
            return False
        except KeyboardInterrupt:
            if ERR.isatty():
                ERR.write("\n")
            print(self.c(YELLOW, "  cancelled"))
            return False

        if ERR.isatty():
            # Clear the bar's own line so the result prints over it instead of
            # leaving a half-drawn row (and stray cursor codes) behind.
            ERR.write("\r\033[K")
            ERR.flush()
        path = resolve_output_path(prepared, audio)
        size = os.path.getsize(path) if os.path.exists(path) else None
        print(
            "  "
            + self.c(GREEN, "✓ saved")
            + f"  {os.path.basename(path)}"
            + self.c(DIM, f"  ·  {human_size(size)}")
        )
        return True

    # ---------------------------------------------------------------- loop
    def run_batch(self, items: list[dict[str, Any]], label: str, height, audio) -> tuple[int, int]:
        ok = 0
        for item in items:
            if self.download(item, label, height, audio):
                ok += 1
        return ok, len(items)

    def after_menu(self) -> Optional[str]:
        """Returns "1" (new link), "2" (same link, new quality), "4"/None (quit).

        "open the folder" is handled here and returns to this same menu instead
        of falling through into the quality picker or ending the session.
        """
        print("")
        print(f"  {self.c(BOLD, 'what next?')}")
        print(f"   {self.c(GREEN, '1')}  another link")
        print(f"   {self.c(GREEN, '2')}  same link, different quality")
        print(f"   {self.c(GREEN, '3')}  open the folder")
        print(f"   {self.c(GREEN, '4')}  {self.c(DIM, 'quit')}")
        while True:
            raw = self.ask(">")
            if raw is None:
                return None
            if raw == "3":
                self.reveal()
                continue
            if raw in {"1", "2", "4"}:
                return raw
            if raw.lower() in {"q", "quit", "exit"}:
                return "4"
            if raw == "":
                continue
            print(self.c(YELLOW, "  pick 1, 2, 3 or 4"))

    def main(self) -> int:
        self.clear()
        self.header()

        links = self.read_links()
        if not links:
            return self.finish()
        items = self.probe(links)
        if not items:
            print(self.c(YELLOW, "  nothing to download from those links"))
            return self.finish()

        while items:
            choice = self.choose_quality(items[0])
            if choice is None:
                break
            label, height, audio = choice
            ok, total = self.run_batch(items, label, height, audio)
            if total > 1:
                print(self.c(DIM, f"  {ok}/{total} finished"))

            action = self.after_menu()
            if action == "2":
                continue                      # keep items, pick another quality
            if action != "1":
                break                         # quit / ctrl-c / eof
            links = self.read_links()
            if not links:
                break
            items = self.probe(links)
            if not items:
                print(self.c(YELLOW, "  nothing to download from those links"))
                break

        return self.finish()

    def finish(self) -> int:
        print("")
        self.rule()
        print(f"  {self.c(DIM, 'done · Samir Puri · https://samirpuri.com.np')}")
        print("")
        return 0

    def reveal(self) -> None:
        """Open the download folder. Never fatal if the OS says no."""
        opener = None
        if sys.platform == "darwin":
            opener = "open"
        elif os.name == "nt":
            opener = "explorer"
        else:
            opener = shutil.which("xdg-open")

        if opener:
            try:
                result = subprocess.run(
                    [opener, self.output_dir], check=False, capture_output=True, timeout=15
                )
                if result.returncode == 0:
                    print(self.c(GREEN, f"  ✓ opened  {self.output_dir}"))
                    return
            except Exception:  # noqa: BLE001 - fall through to printing the path
                pass
        print(self.c(DIM, f"  folder  {self.output_dir}"))

def run_app() -> int:
    try:
        return App().main()
    except KeyboardInterrupt:
        print("\n" + _colour(sys.stdout.isatty(), DIM, "  bye"))
        return 130

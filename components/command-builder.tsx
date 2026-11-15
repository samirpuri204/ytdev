"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CodeBlock } from "./code";
import { CLI_INSTALL } from "@/lib/site";
import { ArrowDown, Bolt, Check, Close, Terminal } from "./ui";

type PresetId = "best" | "1080" | "720" | "480" | "audio";

type Preset = {
  id: PresetId;
  label: string;
  hint: string;
  /** ytdev flag: -q <height>. Absent means "best available". */
  q?: number;
  /** raw yt-dlp selector, used only in plain-yt-dlp mode */
  format?: string;
};

/**
 * H.264 first everywhere: VP9/AV1 inside mp4 opens but plays audio only in
 * QuickTime, Safari and iOS, which is the most common "it downloaded but is
 * broken" report. These selectors fall back to whatever the source has.
 */
const PRESETS: Preset[] = [
  {
    id: "best",
    label: "best",
    hint: "highest the source has",
    format: "bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b",
  },
  {
    id: "1080",
    label: "1080p",
    hint: "capped at 1080",
    q: 1080,
    format:
      "bv*[height<=1080][vcodec^=avc1]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]/b",
  },
  {
    id: "720",
    label: "720p",
    hint: "smaller file",
    q: 720,
    format:
      "bv*[height<=720][vcodec^=avc1]+ba[ext=m4a]/bv*[height<=720]+ba/b[height<=720]/b",
  },
  {
    id: "480",
    label: "480p",
    hint: "smallest video",
    q: 480,
    format:
      "bv*[height<=480][vcodec^=avc1]+ba[ext=m4a]/bv*[height<=480]+ba/b[height<=480]/b",
  },
  { id: "audio", label: "mp3", hint: "audio only" },
];

const FFMPEG: Record<string, { label: string; command: string; note: string }> = {
  macos: {
    label: "macOS",
    command: "brew install ffmpeg",
    note: "without it, separate video and audio tracks cannot be merged — you only get single-file formats.",
  },
  windows: {
    label: "Windows",
    command: "winget install Gyan.FFmpeg",
    note: "inside WSL, install ffmpeg with your distro's package manager instead.",
  },
  linux: {
    label: "Linux",
    command: "sudo apt install -y ffmpeg",
    note: "ffmpeg is what muxes the tracks into one mp4.",
  },
};

function quote(value: string) {
  return `"${value.replace(/"/g, '\\"')}"`;
}

function buildCommand(
  url: string,
  preset: Preset,
  opts: { playlist: boolean; subtitles: boolean; cookies: boolean; raw: boolean },
) {
  const target = url.trim() ? quote(url.trim()) : quote("PASTE-YOUR-LINK-HERE");

  // Default output is the YTDEV CLI: it already defaults to H.264 mp4, no
  // playlist, and the right filename, so the command stays short.
  if (!opts.raw) {
    const argv: string[] = ["ytdev"];
    if (preset.id === "audio") argv.push("-a");
    else if (preset.q) argv.push("-q", String(preset.q));
    if (opts.playlist) argv.push("-p");
    if (opts.subtitles) argv.push("-s");
    if (opts.cookies) argv.push("-c", "chrome");
    argv.push(target);
    return argv.join(" ");
  }

  // Plain yt-dlp for anyone who already has it and would rather not install.
  const parts: string[] = ["yt-dlp"];
  if (preset.id === "audio") {
    parts.push("-x", "--audio-format", "mp3", "--audio-quality", "0");
  } else {
    parts.push("-f", quote(preset.format ?? "b"), "--merge-output-format", "mp4");
  }
  if (!opts.playlist) parts.push("--no-playlist");
  if (opts.subtitles) parts.push("--write-subs", "--write-auto-subs", "--sub-langs", "en.*");
  if (opts.cookies) parts.push("--cookies-from-browser", "chrome");
  parts.push("-o", quote("%(title)s [%(id)s].%(ext)s"));
  parts.push(target);
  return parts.join(" ");
}

export function CommandBuilder() {
  const [url, setUrl] = useState("");
  const [preset, setPreset] = useState<PresetId>("best");
  const [playlist, setPlaylist] = useState(false);
  const [subtitles, setSubtitles] = useState(false);
  const [cookies, setCookies] = useState(false);
  const [raw, setRaw] = useState(false);
  const [os, setOs] = useState<keyof typeof FFMPEG>("macos");
  const [copied, setCopied] = useState(false);

  // Detected after mount so the server HTML and the first client render match.
  useEffect(() => {
    const ua = navigator.userAgent;
    if (/Windows/i.test(ua)) setOs("windows");
    else if (/Linux|X11/i.test(ua) && !/Android/i.test(ua)) setOs("linux");
    else setOs("macos");

    // The hero sends people here with ?url=…; read it from the location rather
    // than useSearchParams so the page stays statically renderable.
    const incoming = new URLSearchParams(window.location.search).get("url");
    if (incoming && incoming.trim().length > 8) setUrl(incoming.trim());
  }, []);

  const active = useMemo(() => PRESETS.find((p) => p.id === preset) ?? PRESETS[0], [preset]);

  const command = useMemo(
    () => buildCommand(url, active, { playlist, subtitles, cookies, raw }),
    [url, active, playlist, subtitles, cookies, raw],
  );

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked — the block is still selectable */
    }
  }, [command]);

  const ready = url.trim().length > 8;

  return (
    <div className="w-full">
      {/* ---------------- url bar ---------------- */}
      <div className="group relative border border-line bg-void-2/60 transition-colors focus-within:border-acid/60">
        <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:gap-2 sm:p-2">
          <div className="flex min-w-0 flex-1 items-center gap-3 px-2">
            <Terminal className="shrink-0 text-acid" size={16} />
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="paste any link — youtube, instagram, tiktok, x…"
              aria-label="Media URL"
              spellCheck={false}
              autoComplete="off"
              className="mono w-full min-w-0 bg-transparent py-3 text-[13px] text-ink placeholder:text-ash/60 focus:outline-none sm:text-sm"
            />
            {url ? (
              <button
                type="button"
                onClick={() => setUrl("")}
                aria-label="Clear"
                className="grid h-7 w-7 shrink-0 place-items-center text-ash transition-colors hover:text-ink"
              >
                <Close size={12} />
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const text = await navigator.clipboard.readText();
                    if (text) setUrl(text);
                  } catch {
                    /* no clipboard permission */
                  }
                }}
                className="label shrink-0 border border-line px-2 py-1 transition-colors hover:border-acid hover:text-acid"
              >
                paste
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={copy}
            disabled={!ready}
            className="flex items-center justify-center gap-2 bg-ink px-6 py-3.5 text-[#07070a] transition-colors hover:bg-acid disabled:cursor-not-allowed disabled:bg-line disabled:text-ash"
          >
            {copied ? <Check size={14} /> : <ArrowDown size={14} />}
            <span className="mono text-[10px] font-bold uppercase tracking-[0.16em]">
              {copied ? "copied" : "copy command"}
            </span>
          </button>
        </div>
      </div>

      {/* ---------------- presets ---------------- */}
      <div className="mt-4 flex flex-wrap items-stretch gap-px border border-line bg-line">
        {PRESETS.map((p) => {
          const on = p.id === preset;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              aria-pressed={on}
              className={`flex min-w-[92px] flex-1 flex-col items-start gap-0.5 px-3 py-2.5 text-left transition-colors ${
                on ? "bg-acid text-[#07070a]" : "bg-void-2/40 text-ink hover:bg-void-2"
              }`}
            >
              <span className="mono text-[10px] font-bold uppercase tracking-[0.16em]">{p.label}</span>
              <span className={`mono text-[9px] uppercase tracking-[0.12em] ${on ? "text-[#07070a]/70" : "text-ash/70"}`}>
                {p.hint}
              </span>
            </button>
          );
        })}
      </div>

      {/* ---------------- toggles ---------------- */}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        {[
          { on: playlist, set: setPlaylist, label: "whole playlist" },
          { on: subtitles, set: setSubtitles, label: "subtitles" },
          { on: cookies, set: setCookies, label: "use my browser cookies" },
          { on: raw, set: setRaw, label: "plain yt-dlp instead" },
        ].map((t) => (
          <button
            key={t.label}
            type="button"
            onClick={() => t.set((v) => !v)}
            className="flex items-center gap-2"
          >
            <span
              className={`grid h-3.5 w-3.5 place-items-center border text-[7px] transition-colors ${
                t.on ? "border-acid bg-acid text-[#07070a]" : "border-line text-transparent"
              }`}
            >
              {t.on ? <Check size={10} /> : null}
            </span>
            <span className={`label ${t.on ? "text-ink/80" : ""}`}>{t.label}</span>
          </button>
        ))}
      </div>

      {/* ---------------- command ---------------- */}
      <div className="mt-6">
        <CodeBlock code={command} label={raw ? "plain yt-dlp · run this in your terminal" : "ytdev · run this in your terminal"} />
        <p className="mt-2 flex items-start gap-2 text-[12px] leading-relaxed text-ash/80">
          <Bolt size={12} className="mt-0.5 shrink-0 text-acid" />
          {ready
            ? raw
              ? "Nothing is uploaded. The file is fetched by your machine, straight from the source, into the folder you ran the command in."
              : "Needs the ytdev CLI — install it in one line below. Nothing is uploaded: your machine fetches the file straight from the source."
            : "Paste a link first — the command updates as you change the options."}
        </p>
      </div>

      {/* ---------------- run steps ---------------- */}
      <div className="mt-10 grid gap-px border border-line bg-line md:grid-cols-3">
        {[
          ["01", "install once", "Get yt-dlp and ffmpeg on your machine. One command, one time — nothing to keep running."],
          ["02", "copy the command", "Pick a quality, hit copy. The command is plain yt-dlp, so you can edit it freely."],
          ["03", "paste and run", "Open Terminal (or PowerShell), paste, enter. The file lands in the folder you're in."],
        ].map(([n, title, body]) => (
          <div key={n} className="bg-void p-5">
            <div className="flex items-center justify-between">
              <span className="label text-acid">{title}</span>
              <span className="mono text-[10px] text-ash/40">{n}</span>
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-ash">{body}</p>
          </div>
        ))}
      </div>

      {/* ---------------- install ---------------- */}
      <div className="mt-8 border border-line bg-void-2/40">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <span className="label">step 01 — install ytdev</span>
          <span className="mono text-[10px] uppercase tracking-[0.14em] text-ash/60">
            one line · one time
          </span>
        </div>
        <div className="p-4">
          <CodeBlock code={CLI_INSTALL} label="macos & linux" />
          <p className="mt-3 text-[12px] leading-relaxed text-ash/80">
            Installs the CLI with pipx, or a private venv when pipx is missing. On Windows, use WSL and run the
            same line. Everything above already works with plain yt-dlp if you tick{" "}
            <span className="text-ink">plain yt-dlp instead</span>.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <span className="label">ffmpeg — merges video and audio</span>
            <div className="flex items-center gap-1">
              {(Object.keys(FFMPEG) as Array<keyof typeof FFMPEG>).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setOs(key)}
                  className={`mono px-2 py-1 text-[10px] uppercase tracking-[0.14em] transition-colors ${
                    os === key ? "bg-acid text-[#07070a]" : "text-ash hover:text-ink"
                  }`}
                >
                  {FFMPEG[key].label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3">
            <CodeBlock code={FFMPEG[os].command} label={`${FFMPEG[os].label} shell`} />
            <p className="mt-2 text-[12px] leading-relaxed text-ash/70">{FFMPEG[os].note}</p>
          </div>
        </div>
      </div>

      {/* ---------------- notes ---------------- */}
      <div className="mt-8 grid gap-px border border-line bg-line sm:grid-cols-2">
        <div className="bg-void p-5">
          <p className="label text-acid">if youtube says “sign in to confirm”</p>
          <p className="mt-3 text-[13px] leading-relaxed text-ash">
            That check only appears for datacenter and VPN addresses. On a normal home connection it does
            not fire. If it does, switch on <span className="text-ink">use my browser cookies</span> above —
            yt-dlp reads them locally, nothing is sent anywhere.
          </p>
        </div>
        <div className="bg-void p-5">
          <p className="label text-acid">what this page does not do</p>
          <p className="mt-3 text-[13px] leading-relaxed text-ash">
            It does not download anything for you. No server sits in the middle, so there is no size cap,
            no time limit, and no queue — and nothing of yours passes through this site.
          </p>
        </div>
      </div>
    </div>
  );
}

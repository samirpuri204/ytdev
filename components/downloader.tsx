"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUpRight, Check, Close, Spinner, Terminal, Waveform } from "./ui";

type FormatRow = {
  id: string;
  label: string;
  ext: string;
  height: number | null;
  fps: number | null;
  vcodec: string | null;
  acodec: string | null;
  filesize: number | null;
  tbr: number | null;
  note: string;
  needsMerge: boolean;
};

type Media = {
  id: string;
  title: string;
  thumbnail: string | null;
  duration: number | null;
  uploader: string | null;
  webpageUrl: string;
  extractor: string;
  viewCount: number | null;
  uploadDate: string | null;
  live: boolean;
  formats: FormatRow[];
  audioFormats: FormatRow[];
  subtitles: string[];
};

type Phase = "idle" | "probing" | "ready" | "error";

const STEPS = ["parse url", "handshake", "extract formats", "ready"];

function fmtBytes(n: number | null) {
  if (!n || n <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

/** "300M" -> bytes, so a stream can be checked against the worker's cap. */
function parseSize(value: string | null | undefined) {
  if (!value) return null;
  const m = /^(\d+(?:\.\d+)?)\s*([kmgt]?)i?b?$/i.exec(value.trim());
  if (!m) return null;
  const mult: Record<string, number> = { "": 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 };
  return Math.round(Number(m[1]) * (mult[m[2].toLowerCase()] ?? 1));
}

function fmtDuration(s: number | null) {
  if (!s) return "—";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
}

function fmtViews(n: number | null) {
  if (!n) return "—";
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function Downloader() {
  const params = useSearchParams();
  const [url, setUrl] = useState(params.get("url") ?? "");
  const [phase, setPhase] = useState<Phase>("idle");
  const [step, setStep] = useState(0);
  const [media, setMedia] = useState<Media | null>(null);
  const [error, setError] = useState<{
    message: string;
    detail: string | null;
    code: string | null;
  } | null>(null);
  const [tab, setTab] = useState<"video" | "audio">("video");
  const [selected, setSelected] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [localCap, setLocalCap] = useState<number | null>(null);
  // Visitor-supplied YouTube cookies. Held in memory only, never persisted.
  const [cookies, setCookies] = useState<string | null>(null);
  const [cookieDraft, setCookieDraft] = useState("");
  const [showCookies, setShowCookies] = useState(false);
  const [workerCap, setWorkerCap] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // The size ceiling lives on the server. Read it once so a stream that cannot
  // finish is labelled instead of failing after the user has clicked it.
  useEffect(() => {
    let alive = true;
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !j) return;
        setLocalCap(parseSize(j.maxFilesize));
        setWorkerCap(parseSize(j.worker?.maxFilesize));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const capBytes = useMemo(() => {
    if (!media) return workerCap ?? localCap;
    const onWorker = /youtu/i.test(media.extractor);
    return (onWorker ? workerCap : localCap) ?? workerCap ?? localCap;
  }, [media, workerCap, localCap]);

  const overCap = useCallback(
    (row: FormatRow) => {
      if (!capBytes || !row.filesize) return false;
      const effective = row.needsMerge ? Math.floor(capBytes * 0.92) : capBytes;
      return row.filesize > effective;
    },
    [capBytes],
  );

  const probe = useCallback(async (target: string, withCookies?: string | null) => {
    const value = target.trim();
    if (!value) return;
    setPhase("probing");
    setStep(0);
    setError(null);
    setMedia(null);
    setSelected(null);

    const timers = [1, 2].map((i) => window.setTimeout(() => setStep(i), 260 * i + 120));

    try {
      const res = await fetch("/api/info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withCookies ? { url: value, cookies: withCookies } : { url: value }),
      });
      const json = await res.json();

      if (!res.ok || !json.ok) {
        setError({
          message: json?.error ?? "The engine could not read that link.",
          detail: json?.detail ?? null,
          code: json?.code ?? null,
        });
        setPhase("error");
        return;
      }

      setMedia(json.data as Media);
      setStep(3);
      setPhase("ready");
    } catch {
      setError({ message: "Network error — the engine did not answer.", detail: null, code: null });
      setPhase("error");
    } finally {
      timers.forEach((t) => window.clearTimeout(t));
    }
  }, []);

  useEffect(() => {
    const initial = params.get("url");
    if (initial && initial.length > 8) probe(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const best = useMemo(() => {
    if (!media) return null;
    const rows = tab === "video" ? media.formats : media.audioFormats;
    return rows[0] ?? null;
  }, [media, tab]);

  const download = useCallback(
    (opts: {
      format?: string | null;
      kind: "video" | "audio";
      height?: number | null;
      merge?: boolean;
      filesize?: number | null;
    }) => {
      if (!media) return;
      const qs = new URLSearchParams({
        url: media.webpageUrl,
        kind: opts.kind,
        title: media.title.slice(0, 80),
      });
      if (opts.format) qs.set("format", opts.format);
      if (opts.height) qs.set("height", String(opts.height));
      if (opts.merge) qs.set("merge", "1");
      // Lets the worker refuse an oversized pick before spending bandwidth.
      if (opts.filesize) qs.set("filesize", String(opts.filesize));

      setPreparing(true);

      // Cookies must never ride in a URL (they would hit access logs), so the
      // authenticated attempt is a POST whose response is streamed to a blob.
      if (cookies) {
        (async () => {
          try {
            const res = await fetch("/api/download", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                url: media.webpageUrl,
                kind: opts.kind,
                title: media.title.slice(0, 80),
                format: opts.format ?? null,
                height: opts.height ?? null,
                merge: Boolean(opts.merge),
                filesize: opts.filesize ?? null,
                cookies,
              }),
            });
            if (!res.ok) {
              const j = await res.json().catch(() => ({}));
              setError({
                message: j?.error ?? "The download did not start.",
                detail: j?.detail ?? null,
                code: j?.code ?? null,
              });
              return;
            }
            const blob = await res.blob();
            const href = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = href;
            anchor.download = `${media.title.slice(0, 70).replace(/[\\/:*?"<>|]+/g, " ").trim()}.${opts.kind === "audio" ? "mp3" : "mp4"}`;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
          } catch {
            setError({ message: "The download did not start.", detail: null, code: null });
          } finally {
            setPreparing(false);
          }
        })();
        return;
      }

      const a = document.createElement("a");
      a.href = `/api/download?${qs.toString()}`;
      a.rel = "noopener";
      a.target = "_blank";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => setPreparing(false), 4200);
    },
    [media, cookies],
  );

  const activeRows = tab === "video" ? media?.formats ?? [] : media?.audioFormats ?? [];

  return (
    <div className="w-full">
      {/* ---------------- command bar ---------------- */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          probe(url);
        }}
        className="group relative border border-line bg-void-2/60 transition-colors focus-within:border-acid/60"
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px overflow-hidden">
          <div className="h-px w-1/3 bg-acid/70 opacity-0 transition-opacity group-focus-within:opacity-100" />
        </div>
        <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:gap-2 sm:p-2">
          <div className="flex min-w-0 flex-1 items-center gap-3 px-2">
            <Terminal className="shrink-0 text-acid" size={16} />
            <input
              ref={inputRef}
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
                onClick={() => {
                  setUrl("");
                  setPhase("idle");
                  setMedia(null);
                  setError(null);
                  inputRef.current?.focus();
                }}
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
                    if (text) {
                      setUrl(text);
                      probe(text);
                    }
                  } catch {
                    inputRef.current?.focus();
                  }
                }}
                className="label shrink-0 border border-line px-2 py-1 transition-colors hover:border-acid hover:text-acid"
              >
                paste
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={phase === "probing" || url.trim().length < 6}
            className="group/btn flex items-center justify-center gap-2 bg-ink px-6 py-3.5 text-[#07070a] transition-colors hover:bg-acid disabled:cursor-not-allowed disabled:bg-line disabled:text-ash"
          >
            {phase === "probing" ? <Spinner size={14} /> : <ArrowDown size={14} />}
            <span className="mono text-[10px] font-bold uppercase tracking-[0.16em]">
              {phase === "probing" ? "resolving" : "rip it"}
            </span>
          </button>
        </div>
      </form>

      {/* ---------------- pipeline ---------------- */}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        {STEPS.map((label, i) => {
          const done = phase === "ready" || (phase === "probing" && i < step);
          const active = phase === "probing" && i === step;
          return (
            <div key={label} className="flex items-center gap-2">
              <span
                className={`grid h-3.5 w-3.5 place-items-center border text-[7px] ${
                  done
                    ? "border-acid bg-acid text-[#07070a]"
                    : active
                      ? "border-acid text-acid"
                      : "border-line text-ash"
                }`}
              >
                {done ? <Check size={10} /> : active ? <span className="h-1 w-1 animate-pulse bg-acid" /> : null}
              </span>
              <span className={`label ${done || active ? "text-ink/80" : ""}`}>{label}</span>
            </div>
          );
        })}
      </div>

      {/* ---------------- error ---------------- */}
      {phase === "error" && error && (
        <div className="mt-6 flex items-start gap-4 border border-flame/40 bg-flame/[0.06] p-4">
          <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center border border-flame/50 text-flame">
            <Close size={11} />
          </span>
          <div className="min-w-0">
            <p className="mono text-[11px] uppercase tracking-[0.14em] text-flame">
              {error.code === "bot_check" ? "human check required" : "extraction failed"}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink/80">{error.message}</p>

            {error.code === "bot_check" && (
              <div className="mt-3 border-t border-flame/20 pt-3">
                <p className="text-sm leading-relaxed text-ink/70">
                  YouTube wants a human, and this server&apos;s address is flagged. Either open the
                  link and download it yourself, or prove it&apos;s you: sign in on youtube.com, copy
                  your cookies, and paste them below. They are used for this one download and then
                  deleted — never stored, never logged.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <a
                    href={url.trim()}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="mono inline-flex items-center gap-1.5 border border-line-strong px-3 py-1.5 text-[10px] uppercase tracking-[0.14em] text-ink transition-colors hover:border-acid hover:text-acid"
                  >
                    open on youtube
                    <ArrowUpRight size={10} />
                  </a>
                  <button
                    type="button"
                    onClick={() => setShowCookies((v) => !v)}
                    className="mono inline-flex items-center gap-1.5 border border-line px-3 py-1.5 text-[10px] uppercase tracking-[0.14em] text-ash transition-colors hover:text-ink"
                  >
                    {showCookies ? "hide cookies" : "use my cookies"}
                  </button>
                </div>

                {showCookies && (
                  <div className="mt-3">
                    <label
                      htmlFor="yt-cookies"
                      className="mono block text-[10px] uppercase tracking-[0.14em] text-ash"
                    >
                      paste cookies — netscape file or a=b; c=d header
                    </label>
                    <textarea
                      id="yt-cookies"
                      value={cookieDraft}
                      onChange={(e) => setCookieDraft(e.target.value)}
                      spellCheck={false}
                      rows={4}
                      placeholder="SID=...; HSID=...; SSID=..."
                      className="mono mt-2 w-full resize-y border border-line bg-void px-3 py-2 text-[11px] leading-relaxed text-ink outline-none transition-colors focus:border-acid/60"
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={!cookieDraft.trim()}
                        onClick={() => {
                          const value = cookieDraft.trim();
                          if (!value) return;
                          setCookies(value);
                          setShowCookies(false);
                          probe(url, value);
                        }}
                        className="mono inline-flex items-center gap-1.5 border border-acid bg-acid px-3 py-1.5 text-[10px] uppercase tracking-[0.14em] text-void transition-opacity disabled:opacity-40"
                      >
                        unlock download
                      </button>
                      <span className="mono text-[10px] uppercase tracking-[0.14em] text-ash/70">
                        discarded after this file
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
            {error.detail && (
              <details className="mt-3 group">
                <summary className="mono cursor-pointer list-none text-[10px] uppercase tracking-[0.14em] text-ash transition-colors hover:text-acid">
                  engine output +
                </summary>
                <p className="mono mt-2 max-w-[80ch] break-words border-l border-line pl-3 text-[10.5px] leading-relaxed text-ash/80">
                  {error.detail}
                </p>
              </details>
            )}
          </div>
        </div>
      )}

      {/* ---------------- result ---------------- */}
      {media && (
        <div className="mt-8 border border-line bg-void-2/40">
          <div className="grid grid-cols-1 gap-0 md:grid-cols-[320px_1fr]">
            {/* thumbnail */}
            <div className="relative aspect-video overflow-hidden border-b border-line bg-black md:aspect-auto md:border-b-0 md:border-r">
              {media.thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={media.thumbnail}
                  alt=""
                  className="h-full w-full object-cover opacity-90"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="grid h-full place-items-center">
                  <Waveform size={40} className="text-ash/40" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
              <div className="absolute bottom-3 left-3 flex items-center gap-2">
                <span className="mono bg-black/70 px-2 py-1 text-[9px] uppercase tracking-[0.14em] text-ink backdrop-blur">
                  {fmtDuration(media.duration)}
                </span>
                {media.live && (
                  <span className="mono flex items-center gap-1.5 bg-flame px-2 py-1 text-[9px] uppercase tracking-[0.14em] text-black">
                    <span className="h-1 w-1 rounded-full bg-black" /> live
                  </span>
                )}
              </div>
            </div>

            {/* meta */}
            <div className="flex flex-col justify-between p-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="label border border-acid/40 px-1.5 py-0.5 text-acid">{media.extractor}</span>
                  {media.subtitles.length > 0 && (
                    <span className="label border border-line px-1.5 py-0.5">{media.subtitles.length} subs</span>
                  )}
                  <span className="label border border-line px-1.5 py-0.5">
                    {media.formats.length + media.audioFormats.length} streams
                  </span>
                </div>
                <h2 className="mt-3 font-display text-xl font-bold leading-tight tracking-[-0.02em] md:text-2xl">
                  {media.title}
                </h2>
                <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-ash">
                  {media.uploader ?? "unknown uploader"}
                  {media.viewCount ? ` · ${fmtViews(media.viewCount)} views` : ""}
                  {media.uploadDate ? ` · ${media.uploadDate.slice(0, 4)}` : ""}
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => download({ kind: tab, format: null, height: best?.height })}
                  className="group/cta flex items-center gap-2 bg-acid px-5 py-3 text-[#07070a] transition-transform hover:-translate-y-0.5"
                >
                  <ArrowDown size={14} />
                  <span className="mono text-[10px] font-bold uppercase tracking-[0.16em]">
                    {tab === "video" ? `grab best${best?.label ? ` · ${best.label}` : ""}` : "extract mp3"}
                  </span>
                </button>
                <a
                  href={media.webpageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="label flex items-center gap-1.5 border border-line px-3 py-3 transition-colors hover:border-acid hover:text-acid"
                >
                  source <ArrowUpRight size={11} />
                </a>
                {preparing && (
                  <span className="mono flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-acid">
                    <Spinner size={11} /> opening stream
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* tabs */}
          <div className="flex items-center justify-between border-y border-line px-1">
            <div className="flex">
              {(["video", "audio"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTab(t);
                    setSelected(null);
                  }}
                  className={`relative px-4 py-3 transition-colors ${
                    tab === t ? "text-ink" : "text-ash hover:text-ink/70"
                  }`}
                >
                  <span className="mono flex items-center gap-2 text-[10px] uppercase tracking-[0.16em]">
                    {t === "video" ? <Layers size={11} /> : <Waveform size={11} />}
                    {t === "video" ? `video · ${media.formats.length}` : `audio · ${media.audioFormats.length}`}
                  </span>
                  {tab === t && <span className="absolute inset-x-2 -bottom-px h-px bg-acid" />}
                </button>
              ))}
            </div>
            <span className="label hidden pr-4 sm:block">click a row to rip it</span>
          </div>

          {/* rows */}
          <div className="thin-scroll max-h-[420px] overflow-y-auto">
            {activeRows.length === 0 && (
              <p className="p-6 text-sm text-ash">No {tab} streams were exposed for this item.</p>
            )}
            {activeRows.map((row) => {
              const tooBig = overCap(row);
              return (
              <button
                key={`${row.id}-${row.ext}`}
                type="button"
                onMouseEnter={() => setSelected(row.id)}
                onFocus={() => setSelected(row.id)}
                onClick={() =>
                  tooBig
                    ? undefined
                    : download({
                        format: row.id,
                        kind: tab,
                        height: row.height,
                        merge: row.needsMerge,
                        filesize: row.filesize,
                      })
                }
                aria-disabled={tooBig || undefined}
                className={`fmt-row grid w-full grid-cols-[1fr_auto] items-center gap-4 border-b border-line-soft px-4 py-3 text-left last:border-0 sm:grid-cols-[110px_1fr_90px_110px_90px_24px] ${
                  tooBig ? "cursor-not-allowed opacity-40" : ""
                }`}
                data-selected={selected === row.id ? "true" : "false"}
              >
                <span className="mono text-sm font-bold tracking-tight">{row.label}</span>
                <span className="label hidden truncate sm:block">
                  {row.ext.toUpperCase()}
                  {row.needsMerge ? " · muxed" : " · single file"}
                  {row.vcodec ? ` · ${row.vcodec}` : row.acodec ? ` · ${row.acodec}` : ""}
                  {tooBig ? " · over cap" : ""}
                </span>
                <span className="mono hidden text-[11px] text-ash sm:block">{row.fps ? `${row.fps}fps` : "—"}</span>
                <span className="mono hidden text-[11px] text-ash sm:block">
                  {row.tbr ? `${row.tbr} kbps` : "—"}
                </span>
                <span className="mono text-right text-[11px] tabular-nums sm:text-left">{fmtBytes(row.filesize)}</span>
                <span className="hidden justify-self-end sm:block">
                  <ArrowDown size={13} />
                </span>
               </button>
              );
            })}
           </div>
         </div>
       )}

      {/* ---------------- idle hint ---------------- */}
      {phase === "idle" && !media && (
        <div className="mt-8 grid gap-px border border-line bg-line sm:grid-cols-3">
          {[
            ["01", "paste the link", "Any URL the engine recognises. No account, no tracker."],
            ["02", "pick a stream", "Resolution, container and codec are listed as the site exposes them."],
            ["03", "keep the file", "The engine muxes a real mp4 or mp3, hands it over, and keeps no copy."],
          ].map(([n, t, d]) => (
            <div key={n} className="bg-void p-5">
              <span className="mono text-[10px] text-acid">{n}</span>
              <p className="mt-3 font-display text-base font-bold uppercase tracking-[-0.01em]">{t}</p>
              <p className="mt-2 text-[13px] leading-relaxed text-ash">{d}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Layers({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m12 3 9 5-9 5-9-5 9-5Z" stroke="currentColor" strokeWidth="1.6" />
      <path d="m3 13 9 5 9-5" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

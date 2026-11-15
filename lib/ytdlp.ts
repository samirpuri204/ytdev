import { spawn } from "node:child_process";
import {
  accessSync,
  chmodSync,
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import os from "node:os";
import type { FormatRow } from "./types";

export type { FormatRow };

/**
 * Engine resolution.
 *
 * YTDEV does not re-implement any extraction logic. It drives the real
 * yt-dlp binary, so every site yt-dlp supports is supported here on day one.
 *
 * Resolution order:
 *   1. YTDLP_PATH / FFMPEG_PATH env overrides
 *   2. binaries vendored into ./bin by scripts/fetch-binaries.mjs
 *   3. whatever is on PATH (local development)
 */
const BIN_DIR = join(process.cwd(), "bin");

function platformKey() {
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  return `${process.platform}-${arch}`;
}

/**
 * Serverless platforms often strip the executable bit from traced binaries and
 * mount the task directory read-only. When that happens, copy the binary into
 * the writable temp dir once per instance and run it from there.
 */
const execCache = new Map<string, string>();

function ensureExecutable(path: string) {
  if (!path || path === "yt-dlp" || path === "ffmpeg") return path;
  if (execCache.has(path)) return execCache.get(path)!;
  if (!existsSync(path)) return path;

  try {
    accessSync(path, constants.X_OK);
    execCache.set(path, path);
    return path;
  } catch {
    /* not executable — fall through to the copy path */
  }

  try {
    const target = join(os.tmpdir(), "ytdev-bin", basename(path));
    mkdirSync(dirname(target), { recursive: true });
    const sourceSize = statSync(path).size;
    const targetSize = existsSync(target) ? statSync(target).size : -1;
    if (targetSize !== sourceSize) copyFileSync(path, target);
    chmodSync(target, 0o755);
    execCache.set(path, target);
    return target;
  } catch {
    execCache.set(path, path);
    return path;
  }
}

function resolveBinary(base: string, envKey: string, fallbacks: string[]) {
  const fromEnv = process.env[envKey];
  if (fromEnv && existsSync(fromEnv)) return fromEnv;

  const vendored = join(BIN_DIR, `${base}-${platformKey()}`);
  if (existsSync(vendored)) return vendored;

  for (const candidate of fallbacks) {
    if (existsSync(candidate)) return candidate;
  }

  // Last resort: rely on PATH lookup.
  return base === "yt-dlp" ? "yt-dlp" : "ffmpeg";
}

export function ytdlpPath() {
  const system = ["/opt/homebrew/bin/yt-dlp", "/usr/local/bin/yt-dlp", "/usr/bin/yt-dlp"].find((p) =>
    existsSync(p),
  );
  // On macOS prefer an installed build: the vendored standalone occasionally
  // stalls on first launch when spawned from a non-interactive process.
  if (process.platform === "darwin" && system) return ensureExecutable(system);

  return ensureExecutable(
    resolveBinary("yt-dlp", "YTDLP_PATH", [
      "/opt/homebrew/bin/yt-dlp",
      "/usr/local/bin/yt-dlp",
      "/usr/bin/yt-dlp",
    ]),
  );
}

export function ffmpegPath() {
  const envPath = process.env.FFMPEG_PATH;
  if (envPath && existsSync(envPath)) return ensureExecutable(envPath);

  const vendored = join(BIN_DIR, `ffmpeg-${platformKey()}`);
  if (existsSync(vendored)) return ensureExecutable(vendored);

  for (const candidate of [
    "/opt/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
    "/usr/bin/ffmpeg",
  ]) {
    if (existsSync(candidate)) return candidate;
  }

  try {
    // Bundled by the ffmpeg-static package when present.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require("ffmpeg-static");
    if (mod && typeof mod === "string" && existsSync(mod)) return ensureExecutable(mod);
  } catch {
    /* optional dependency */
  }

  return "ffmpeg";
}

let warnedNoFfmpeg = false;
export function hasFfmpeg() {
  const p = ffmpegPath();
  if (p === "ffmpeg") {
    if (!warnedNoFfmpeg) {
      warnedNoFfmpeg = true;
      console.warn("[ytdev] ffmpeg not found — merged formats will be unavailable");
    }
    return false;
  }
  try {
    accessSync(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export class EngineError extends Error {
  code: string;
  status: number;
  detail: string | null;
  constructor(message: string, code = "engine_error", status = 502, detail: string | null = null) {
    super(message);
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

/** Reject anything that is not a plain public http(s) URL (SSRF guard). */
export function assertSafeUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new EngineError("That does not look like a URL.", "invalid_url", 400);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new EngineError("Only http and https links are supported.", "invalid_scheme", 400);
  }
  if (raw.length > 2048) {
    throw new EngineError("URL is too long.", "url_too_long", 400);
  }
  const host = url.hostname.toLowerCase();
  const blocked =
    host === "localhost" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host === "[::1]";
  if (blocked) {
    throw new EngineError("Private network addresses are not allowed.", "blocked_host", 400);
  }
  return url;
}

/**
 * Optional cookie jar for sites that gate datacenter IPs (YouTube in particular).
 * Provide base64 encoded Netscape cookies in the YTDLP_COOKIES env var.
 */
/**
 * Visitors can prove they are human by handing over their own YouTube cookies.
 * Accepts a Netscape cookies.txt or a raw "a=b; c=d" header string, and always
 * produces Netscape format because that is what yt-dlp reads.
 */
export function normalizeCookies(raw: string): string {
  const text = raw.trim();
  if (text.startsWith("# Netscape") || text.split("\n").some((l) => l.split("\t").length >= 7)) {
    return text.endsWith("\n") ? text : `${text}\n`;
  }
  const lines = ["# Netscape HTTP Cookie File"];
  for (const pair of text.split(/;\s*/)) {
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!name) continue;
    for (const domain of [".youtube.com", ".google.com"]) {
      lines.push([domain, "TRUE", "/", "TRUE", "0", name, value].join("\t"));
    }
  }
  return `${lines.join("\n")}\n`;
}

function cookieArgs(): string[] {
  const raw = process.env.YTDLP_COOKIES;
  if (!raw) return [];
  try {
    const decoded = Buffer.from(raw, "base64").toString("utf8");
    if (!decoded.includes("\t")) return [];
    const file = join(os.tmpdir(), "ytdev-cookies.txt");
    writeFileSync(file, decoded, { mode: 0o600 });
    return ["--cookies", file];
  } catch {
    return [];
  }
}

/**
 * Operator levers for hostile networks:
 *   YTDLP_PROXY          — route the engine through an HTTP/SOCKS proxy
 *   YTDLP_EXTRACTOR_ARGS — e.g. "youtube:player_client=tv,android_vr"
 */
/**
 * Ordered proxy pool. One env var holds the list, comma or space separated, so
 * a single provider list can be pasted in without extra plumbing.
 */
export function usingProxyPool(): boolean {
  return proxyPool().length > 0;
}

function proxyPool(): string[] {
  return (process.env.YTDLP_PROXY || "").split(/[\s,]+/).filter(Boolean);
}

function envArgs(proxy?: string | null): string[] {
  const args: string[] = [];
  if (proxy) args.push("--proxy", proxy);
  const extractorArgs = process.env.YTDLP_EXTRACTOR_ARGS;
  if (extractorArgs) args.push("--extractor-args", extractorArgs);
  return args;
}

/**
 * A dead or flagged proxy is worth retrying elsewhere; a bad URL or a missing
 * format is not, and retrying those just burns the function budget.
 */
function proxyWorthRetry(err: unknown): boolean {
  const e = err as { message?: string; detail?: string };
  const text = `${e?.message ?? ""} ${e?.detail ?? ""}`;
  return /not a bot|Sign in to confirm|HTTP Error 40[13]|HTTP Error 429|Unable to connect to proxy|ProxyError|Connection (refused|reset)|Tunnel connection failed/i.test(
    text,
  );
}

/** Hard ceiling for a public endpoint: protects bandwidth and the 60s function budget. */
const MAX_FILESIZE = process.env.YTDEV_MAX_FILESIZE || "300M";

/** "300M" -> bytes, so the cap can be expressed as a yt-dlp format filter. */
function parseSize(value: string): number {
  const m = /^(\d+(?:\.\d+)?)\s*([kmgt]?)i?b?$/i.exec(String(value).trim());
  if (!m) return 0;
  const mult: Record<string, number> = { "": 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 };
  return Math.round(Number(m[1]) * (mult[m[2].toLowerCase()] ?? 1));
}

function maxFilesizeBytes(): number {
  return parseSize(MAX_FILESIZE);
}

const COMMON_ARGS = [
  // YouTube now gates formats behind a JS challenge. yt-dlp only enables deno by
  // default, which this deployment does not ship, so point it at Node itself.
  "--js-runtimes",
  `node:${process.execPath}`,
  "--no-playlist",
  "--no-warnings",
  "--no-progress",
  "--no-call-home",
  "--ignore-config",
  "--socket-timeout",
  "15",
  "--retries",
  "2",
  "--max-filesize",
  MAX_FILESIZE,
];

export type ProbeResult = {
  id: string;
  title: string;
  description: string;
  thumbnail: string | null;
  duration: number | null;
  uploader: string | null;
  uploaderUrl: string | null;
  webpageUrl: string;
  extractor: string;
  viewCount: number | null;
  likeCount: number | null;
  uploadDate: string | null;
  live: boolean;
  formats: FormatRow[];
  audioFormats: FormatRow[];
  subtitles: string[];
};


function humanSize(bytes: number | null) {
  if (!bytes || bytes <= 0) return null;
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export { humanSize };

function pickThumbnail(info: Record<string, unknown>): string | null {
  const thumbs = (info.thumbnails as Array<Record<string, unknown>> | undefined) ?? [];
  const usable = thumbs
    .filter((t) => typeof t.url === "string")
    .sort((a, b) => Number(b.width ?? 0) * Number(b.height ?? 0) - Number(a.width ?? 0) * Number(a.height ?? 0));
  if (usable[0]?.url) return String(usable[0].url);
  if (typeof info.thumbnail === "string") return info.thumbnail;
  return null;
}

export function normaliseFormats(info: Record<string, unknown>) {
  const raw = (info.formats as Array<Record<string, any>> | undefined) ?? [];
  const video: FormatRow[] = [];
  const audio: FormatRow[] = [];

  for (const f of raw) {
    if (!f || typeof f.format_id !== "string") continue;
    if (f.protocol === "mhtml" || f.ext === "mhtml") continue;
    if (f.vcodec === "none" && f.acodec === "none") continue;

    const height = typeof f.height === "number" ? f.height : null;
    const isVideo = f.vcodec && f.vcodec !== "none";
    const isAudio = f.acodec && f.acodec !== "none";
    const filesize = Number(f.filesize ?? f.filesize_approx ?? 0) || null;

    if (isVideo) {
      const needsMerge = !isAudio;
      video.push({
        id: f.format_id,
        label: height ? `${height}p` : (f.format_note ?? "video"),
        ext: String(f.ext ?? "mp4"),
        height,
        width: typeof f.width === "number" ? f.width : null,
        fps: typeof f.fps === "number" ? Math.round(f.fps) : null,
        vcodec: typeof f.vcodec === "string" ? f.vcodec.split(".")[0] : null,
        acodec: isAudio ? (typeof f.acodec === "string" ? f.acodec.split(".")[0] : null) : null,
        filesize,
        tbr: typeof f.tbr === "number" ? Math.round(f.tbr) : null,
        note: String(f.format_note ?? ""),
        needsMerge,
      });
    } else if (isAudio) {
      audio.push({
        id: f.format_id,
        label: f.abr ? `${Math.round(Number(f.abr))} kbps` : String(f.format_note ?? "audio"),
        ext: String(f.ext ?? "m4a"),
        height: null,
        width: null,
        fps: null,
        vcodec: null,
        acodec: typeof f.acodec === "string" ? f.acodec.split(".")[0] : null,
        filesize,
        tbr: typeof f.tbr === "number" ? Math.round(f.tbr) : null,
        note: String(f.format_note ?? ""),
        needsMerge: false,
      });
    }
  }

  // Highest quality first, de-duplicated by label+ext.
  const dedupe = (rows: FormatRow[]) => {
    const seen = new Set<string>();
    return rows
      .sort((a, b) => (b.height ?? 0) - (a.height ?? 0) || (b.tbr ?? 0) - (a.tbr ?? 0))
      .filter((row) => {
        const key = `${row.label}|${row.ext}|${row.acodec ?? ""}|${row.needsMerge}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  };

  return { video: dedupe(video).slice(0, 18), audio: dedupe(audio).slice(0, 8) };
}

/**
 * Public entry point. Visitor cookies are written to a private temp file for the
 * duration of this call only, then removed — nothing is stored or logged.
 */
export async function probe(url: URL, cookies?: string): Promise<ProbeResult> {
  if (!cookies || !cookies.trim()) return probeInner(url);

  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const dir = await mkdtemp(join(os.tmpdir(), "ytdev-ck-"));
  const file = join(dir, "cookies.txt");
  try {
    await writeFile(file, normalizeCookies(cookies), { mode: 0o600 });
    return await probeInner(url, file);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function probeInner(url: URL, cookieFile?: string): Promise<ProbeResult> {
  const pool = proxyPool();
  const attempts: (string | null)[] = pool.length ? pool.slice(0, 6) : [null];

  let stdout = "";
  let stderr = "";
  let code = 0;
  let lastErr: EngineError | null = null;

  for (const proxy of attempts) {
    const args = [
      ...COMMON_ARGS,
      ...cookieArgs(),
      ...(cookieFile ? ["--cookies", cookieFile] : []),
      ...envArgs(proxy),
      "-J",
      url.toString(),
    ];
    const res = await run(ytdlpPath(), args, 45_000);
    stdout = res.stdout;
    stderr = res.stderr;
    code = res.code;
    if (code === 0) break;

    const parts = errorParts(stderr);
    lastErr = new EngineError(parts.message, classify(stderr), 422, parts.detail);
    if (!proxy || !proxyWorthRetry(lastErr)) throw lastErr;
  }

  if (code !== 0) {
    throw lastErr ?? new EngineError("The engine could not read that link.", "extract_failed", 422);
  }

  let info: Record<string, any>;
  try {
    info = JSON.parse(stdout.trim().split("\n").pop() ?? "{}");
  } catch {
    throw new EngineError("The engine returned unreadable metadata.", "bad_metadata", 502);
  }

  if (info._type === "playlist" && Array.isArray(info.entries) && info.entries.length) {
    info = info.entries[0];
  }

  const { video, audio } = normaliseFormats(info);
  const subs = info.subtitles && typeof info.subtitles === "object" ? Object.keys(info.subtitles) : [];

  return {
    id: String(info.id ?? ""),
    title: String(info.title ?? "Untitled"),
    description: String(info.description ?? "").slice(0, 600),
    thumbnail: pickThumbnail(info),
    duration: typeof info.duration === "number" ? Math.round(info.duration) : null,
    uploader: info.uploader ? String(info.uploader) : null,
    uploaderUrl: info.uploader_url ? String(info.uploader_url) : null,
    webpageUrl: String(info.webpage_url ?? url.toString()),
    extractor: String(info.extractor_key ?? info.extractor ?? "generic"),
    viewCount: typeof info.view_count === "number" ? info.view_count : null,
    likeCount: typeof info.like_count === "number" ? info.like_count : null,
    uploadDate: info.upload_date ? String(info.upload_date) : null,
    live: Boolean(info.is_live),
    formats: video,
    audioFormats: audio,
    subtitles: subs.slice(0, 12),
  };
}

export type DownloadPlan = {
  selector: string;
  ext: string;
  mime: string;
  ffmpegLocation: string | null;
};

export function planDownload(opts: {
  kind: "video" | "audio";
  formatId?: string | null;
  height?: number | null;
  /** true when the chosen format id is video-only and needs a separate audio track */
  merge?: boolean;
}): DownloadPlan {
  const ff = hasFfmpeg() ? ffmpegPath() : null;
  const canMerge = Boolean(ff);

  if (opts.kind === "audio") {
    return {
      selector: opts.formatId || "bestaudio/best",
      ext: "mp3",
      mime: "audio/mpeg",
      ffmpegLocation: ff,
    };
  }

  if (opts.formatId) {
    // A video-only stream picked by id still needs the best audio muxed in,
    // otherwise the user silently gets a silent file.
    const selector =
      opts.merge && canMerge ? `${opts.formatId}+ba/${opts.formatId}` : opts.formatId;
    return { selector, ext: "mp4", mime: "video/mp4", ffmpegLocation: ff };
  }

  const cap = opts.height && opts.height > 0 ? `[height<=${opts.height}]` : "";

  // --max-filesize only *skips* an oversized stream; it does not influence
  // selection. A video-only track above the cap is therefore dropped and
  // yt-dlp exits 0 with an audio-only file. The cap has to be a selector term.
  const capBytes = maxFilesizeBytes();
  const vBudget = Math.floor(capBytes * 0.92);
  const v = capBytes ? `[filesize<${vBudget}]` : "";
  const f = capBytes ? `[filesize<${capBytes}]` : "";

  // Order matters: prefer a stream whose size is known to fit, then fall back
  // to unfiltered merge. Instagram and similar extractors report no filesize at
  // all, so a filtered-only chain matches nothing there and yt-dlp answers
  // "Requested format is not available".
  const selector = canMerge
    ? [
        // H.264 first: Apple players cannot decode VP9/AV1 in mp4, so a
        // compatible source avoids a full re-encode.
        `bv*${cap}[vcodec^=avc1]${v}[ext=mp4]+ba[ext=m4a]`,
        `bv*${cap}[vcodec^=avc1][ext=mp4]+ba[ext=m4a]`,
        `bv*${cap}${v}[ext=mp4]+ba[ext=m4a]`,
        `bv*${cap}${v}+ba`,
        `bv*${cap}[ext=mp4]+ba[ext=m4a]`,
        `bv*${cap}+ba`,
        `b${cap}${f}[ext=mp4]`,
        `b${cap}${f}`,
        `b${cap}`,
        `b`,
      ].join("/")
    : `b${cap}${f}[ext=mp4]/b${cap}${f}/b${cap}[ext=mp4]/b${cap}/b`;

  return { selector, ext: "mp4", mime: "video/mp4", ffmpegLocation: ff };
}

export type DownloadedFile = { path: string; filename: string; bytes: number; dir: string };

/**
 * yt-dlp always muxes to MPEG-TS when writing to stdout, and refuses to pipe
 * audio extraction at all. So a correct file means writing to the function's
 * ephemeral disk first, then streaming that file back with a real Content-Length.
 */
export async function downloadToFile(
  url: URL,
  plan: DownloadPlan,
  opts: {
    kind: "video" | "audio";
    title?: string | null;
    timeoutMs?: number;
    cookies?: string | null;
  },
): Promise<DownloadedFile> {
  const { mkdtemp, readdir, stat, rm } = await import("node:fs/promises");
  const dir = await mkdtemp(join(os.tmpdir(), "ytdev-"));

  // Visitor cookies live only for this job: inside the job dir, mode 0600, and
  // deleted together with it. They are never written to logs or storage.
  let cookiePath: string | null = null;
  if (opts.cookies && opts.cookies.trim()) {
    const { writeFile } = await import("node:fs/promises");
    cookiePath = join(dir, ".cookies.txt");
    await writeFile(cookiePath, normalizeCookies(opts.cookies), { mode: 0o600 });
  }
  const timeoutMs = opts.timeoutMs ?? Number(process.env.YTDEV_DOWNLOAD_TIMEOUT_MS || 52_000);

  const argsFor = (selector: string, proxy: string | null) => {
    const args = [
      ...COMMON_ARGS,
      ...cookieArgs(),
      ...envArgs(proxy),
      ...(cookiePath ? ["--cookies", cookiePath] : []),
      "-f",
      selector,
      // Proxied transfers are latency-bound per connection, so fan out wider:
      // measured ~1.4 MB/s single-stream vs ~4.6 MB/s at 8 fragments.
      "-N",
      proxy ? "8" : "4",
      "-o",
      join(dir, "media.%(ext)s"),
    ];

    if (plan.ffmpegLocation) args.push("--ffmpeg-location", plan.ffmpegLocation);

    if (opts.kind === "audio") {
      args.push("-x", "--audio-format", "mp3", "--audio-quality", "0");
    } else {
      args.push("--merge-output-format", "mp4", "--remux-video", "mp4");
    }

    args.push(url.toString());
    return args;
  };

  const exec = async (selector: string, proxy: string | null) => {
    const result = await run(ytdlpPath(), argsFor(selector, proxy), timeoutMs);

    if (result.code !== 0) {
      if (result.code === 124) {
        throw new EngineError(
          "That file was too large to finish inside this deployment's time limit. Try a lower resolution or a shorter item.",
          "timeout",
          504,
        );
      }
      const parts = errorParts(result.stderr);
      throw new EngineError(parts.message, classify(result.stderr), 422, parts.detail);
    }
  };

  // Walk the pool: a proxy that is flagged or unreachable fails fast, and the
  // next one usually works. Non-proxy errors are not retried.
  const pool = proxyPool();
  const proxyAttempts: (string | null)[] = pool.length ? pool.slice(0, 6) : [null];
  let lastErr: unknown = null;
  let downloaded = false;

  for (const proxy of proxyAttempts) {
    try {
      await exec(plan.selector, proxy);
      downloaded = true;
      break;
    } catch (err) {
      lastErr = err;
      if (!proxy || !proxyWorthRetry(err)) break;
      await rm(dir, { recursive: true, force: true }).catch(() => {});
      const { mkdir } = await import("node:fs/promises");
      await mkdir(dir, { recursive: true }).catch(() => {});
    }
  }

  if (!downloaded) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    throw lastErr;
  }

  const entries = await readdir(dir);
  const pick = async (names: string[]) => {
    const candidates = names.filter(
      (name) => !name.startsWith(".") && !name.endsWith(".part") && !name.endsWith(".ytdl"),
    );
    if (!candidates.length) return null;
    let best = candidates[0];
    let bestSize = 0;
    for (const name of candidates) {
      const info = await stat(join(dir, name));
      if (info.size > bestSize) {
        bestSize = info.size;
        best = name;
      }
    }
    return { name: best, bytes: bestSize };
  };

  let chosen = await pick(entries);
  if (!chosen) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    throw new EngineError("The engine finished but produced no file.", "no_output", 502);
  }

  // --max-filesize skips an oversized stream and still exits 0, which can leave
  // an audio-only file behind for a video request. Retry once with a plain
  // combined format before telling the caller there is no video.
  if (opts.kind === "video" && !(await hasVideoStream(join(dir, chosen.name)))) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    try {
      await exec("b[ext=mp4]/b/bv*+ba", proxyAttempts[0]);
      chosen = await pick(await readdir(dir));
    } catch {
      chosen = null;
    }

    if (!chosen || !(await hasVideoStream(join(dir, chosen.name)))) {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
      throw new EngineError(
        "That source had no video track this server could fetch — the only stream within the size limit was audio. Try a lower resolution.",
        "no_video_stream",
        422,
      );
    }
  }

  // Instagram (and a few others) only serve VP9, which Apple players refuse to
  // decode inside mp4: the file opens, then plays audio only. Convert the video
  // track to H.264 so the download works on macOS and iOS.
  if (opts.kind === "video") {
    const converted = await toApplePlayable(dir, chosen.name);
    if (converted) {
      const { stat: st } = await import("node:fs/promises");
      const info = await st(join(dir, converted));
      chosen = { name: converted, bytes: info.size };
    }
  }

  return { path: join(dir, chosen.name), filename: chosen.name, bytes: chosen.bytes, dir };
}

const AUDIO_ONLY_EXTS = new Set(["m4a", "mp3", "opus", "ogg", "aac", "flac", "wav"]);

/** ffmpeg -i prints stream info to stderr; no ffprobe is bundled on Vercel. */
async function hasVideoStream(path: string): Promise<boolean> {
  const ff = hasFfmpeg() ? ffmpegPath() : null;
  if (!ff) {
    const ext = path.split(".").pop()?.toLowerCase() ?? "";
    return !AUDIO_ONLY_EXTS.has(ext);
  }
  const res = await run(ff, ["-hide_banner", "-i", path], 20_000);
  return /Stream #\d+:\d+.*: Video:/.test(res.stderr);
}

export async function cleanupDir(dir: string) {
  const { rm } = await import("node:fs/promises");
  await rm(dir, { recursive: true, force: true }).catch(() => {});
}

export function run(bin: string, args: string[], timeoutMs = 30_000) {
  return new Promise<{ stdout: string; stderr: string; code: number }>((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;

    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGKILL");
      resolve({ stdout, stderr: stderr + "\nTimed out.", code: 124 });
    }, timeoutMs);

    child.stdout.on("data", (d) => {
      if (stdout.length < 8_000_000) stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      if (stderr.length < 20_000) stderr += d.toString();
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ stdout, stderr: `${stderr}\n${err.message}`, code: 127 });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ stdout, stderr, code: code ?? 1 });
    });
  });
}

function classify(stderr: string) {
  const s = stderr.toLowerCase();
  if (s.includes("unsupported url")) return "unsupported_url";
  if (s.includes("sign in to confirm") || s.includes("not a bot")) return "bot_check";
  if (s.includes("private video") || s.includes("login required")) return "login_required";
  if (s.includes("video unavailable") || s.includes("not available")) return "unavailable";
  if (s.includes("timed out") || s.includes("timeout")) return "timeout";
  if (s.includes("404")) return "not_found";
  return "extract_failed";
}

const FRIENDLY: Record<string, string> = {
  unsupported_url: "The engine does not recognise that URL as a supported site.",
  bot_check:
    "This site won't hand media to a cloud server — it wants a human on the other end. Try another platform, or a link that isn't IP-gated.",
  login_required: "That media is private, or the site now requires a signed-in session.",
  unavailable: "The source says this media is unavailable.",
  timeout: "The source took too long to answer. Try again.",
  not_found: "The source returned 404 for that link.",
  extract_failed: "The engine could not extract that page.",
};

/** A short line fit for a product UI, plus the raw engine text for the curious. */
export function errorParts(stderr: string): { message: string; detail: string | null } {
  const code = classify(stderr);
  const line = stderr
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("ERROR:") || l.includes("error"))
    .pop();
  const detail = line ? line.replace(/^ERROR:\s*/i, "").slice(0, 260) : null;
  return { message: FRIENDLY[code] ?? "Extraction failed.", detail };
}

export function readableError(stderr: string) {
  const { message, detail } = errorParts(stderr);
  return detail ? `${message} (${detail})` : message;
}

export function engineInfo() {
  return {
    ytdlp: ytdlpPath(),
    ffmpeg: ffmpegPath(),
    ffmpegAvailable: hasFfmpeg(),
    platform: platformKey(),
    // Diagnostics only — booleans, never the credential itself.
    proxy: proxyPool().length > 0,
    cookies: Boolean(process.env.YTDLP_COOKIES),
    maxFilesize: MAX_FILESIZE,
  };
}

export function chmodBinaries() {
  for (const p of [ytdlpPath()]) {
    try {
      if (existsSync(p) && p.startsWith(BIN_DIR)) chmodSync(p, 0o755);
    } catch {
      /* ignore */
    }
  }
}

const PREFERRED_CODEC = "h264";

/** Video codec from `ffmpeg -i` output — ffprobe is not bundled on Vercel. */
async function videoCodec(path: string): Promise<string | null> {
  const ff = hasFfmpeg() ? ffmpegPath() : null;
  if (!ff) return null;
  const res = await run(ff, ["-hide_banner", "-i", path], 20_000);
  const m = /Stream #\d+:\d+.*: Video:\s*([a-z0-9_]+)/i.exec(res.stderr);
  return m ? m[1].toLowerCase() : null;
}

async function toApplePlayable(dir: string, name: string): Promise<string | null> {
  const src = join(dir, name);
  const codec = await videoCodec(src);
  if (!codec || codec === PREFERRED_CODEC) return null;

  const ff = hasFfmpeg() ? ffmpegPath() : null;
  if (!ff) return null;

  const out = "media.h264.mp4";
  const res = await run(
    ff,
    [
      "-y", "-i", src,
      "-c:v", "libx264", "-preset", "ultrafast", "-crf", "24",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "160k",
      "-movflags", "+faststart",
      join(dir, out),
    ],
    40_000,
  );
  if (res.code !== 0) return null;

  const { stat: st } = await import("node:fs/promises");
  const info = await st(join(dir, out)).catch(() => null);
  return info && info.size > 0 ? out : null;
}

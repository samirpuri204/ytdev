import { spawn, execFile } from "node:child_process";
import { mkdir, readdir, rm, stat, statfs } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config";
import { WorkerError } from "./security";
import type { ExtractResult, FormatRow } from "./types";

/* ------------------------------------------------------------------ binaries */

type BinaryInfo = { available: boolean; version: string | null; path: string };

let cache: { at: number; value: { ytdlp: BinaryInfo; ffmpeg: BinaryInfo; ffprobe: BinaryInfo } } | null = null;

function versionOf(bin: string, args: string[], timeoutMs = 8000): Promise<BinaryInfo> {
  return new Promise((resolve) => {
    // Argument arrays only — never a shell string.
    execFile(bin, args, { timeout: timeoutMs, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      if (err) {
        resolve({ available: false, version: null, path: bin });
        return;
      }
      const version = String(stdout).trim().split("\n")[0]?.slice(0, 80) ?? null;
      resolve({ available: true, version, path: bin });
    });
  });
}

export async function detectEngines(force = false) {
  if (!force && cache && Date.now() - cache.at < 60_000) return cache.value;

  const [ytdlp, ffmpeg, ffprobe] = await Promise.all([
    versionOf(config.ytdlpPath, ["--version"]),
    versionOf(config.ffmpegPath, ["-version"]),
    versionOf(config.ffprobePath, ["-version"]),
  ]);

  const value = { ytdlp, ffmpeg, ffprobe };
  cache = { at: Date.now(), value };
  return value;
}

export async function diskFreeBytes(dir = config.tmpDir) {
  try {
    await mkdir(dir, { recursive: true });
    const s = await statfs(dir);
    return Number(s.bavail) * Number(s.bsize);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ helpers */

function humanSize(bytes: number | null) {
  if (!bytes || bytes <= 0) return null;
  const units = ["B", "KB", "MB", "GB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

export { humanSize };

function pickThumbnail(info: Record<string, unknown>): string | null {
  const thumbs = (info.thumbnails as Array<Record<string, unknown>> | undefined) ?? [];
  const usable = thumbs
    .filter((t) => typeof t.url === "string")
    .sort(
      (a, b) =>
        Number(b.width ?? 0) * Number(b.height ?? 0) - Number(a.width ?? 0) * Number(a.height ?? 0),
    );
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
      video.push({
        id: f.format_id,
        label: height ? `${height}p` : String(f.format_note ?? "video"),
        ext: String(f.ext ?? "mp4"),
        height,
        width: typeof f.width === "number" ? f.width : null,
        fps: typeof f.fps === "number" ? Math.round(f.fps) : null,
        vcodec: typeof f.vcodec === "string" ? f.vcodec.split(".")[0] : null,
        acodec: isAudio && typeof f.acodec === "string" ? f.acodec.split(".")[0] : null,
        filesize,
        tbr: typeof f.tbr === "number" ? Math.round(f.tbr) : null,
        note: String(f.format_note ?? ""),
        needsMerge: !isAudio,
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

export function classifyEngineError(stderr: string) {
  const s = stderr.toLowerCase();
  if (s.includes("sign in to confirm") || s.includes("not a bot")) return "bot_check";
  if (s.includes("private video") || s.includes("login required") || s.includes("only works when logged-in"))
    return "login_required";
  if (s.includes("unsupported url")) return "unsupported_url";
  if (s.includes("file is larger than max-filesize")) return "too_large";
  if (s.includes("timed out") || s.includes("timeout")) return "timeout";
  if (s.includes("video unavailable") || s.includes("not available")) return "unavailable";
  if (s.includes("404")) return "not_found";
  return "extract_failed";
}

const FRIENDLY: Record<string, string> = {
  bot_check: "YouTube asked this machine for a human check.",
  login_required: "That media is private or needs a signed-in session.",
  unsupported_url: "The engine does not support that site.",
  too_large: "That file exceeds the worker's maximum file size.",
  timeout: "The engine timed out on that link.",
  unavailable: "The source says this media is unavailable.",
  not_found: "The source returned 404 for that link.",
  extract_failed: "The engine could not extract that page.",
};

export function errorFromStderr(stderr: string): WorkerError {
  const code = classifyEngineError(stderr);
  const detail = stderr
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("ERROR:"))
    .pop();
  const message = FRIENDLY[code] ?? "Extraction failed.";
  return new WorkerError(
    detail ? `${message} ${detail.replace(/^ERROR:\s*/i, "").slice(0, 240)}` : message,
    code,
    code === "bot_check" ? 424 : 422,
  );
}

/* ------------------------------------------------------------------ probe */

/** First pool entry is used per attempt; jobs.ts rotates on a blocked proxy. */
let activeProxy: string | null = null;
export function setActiveProxy(proxy: string | null) {
  activeProxy = proxy;
}
function proxyArgs(): string[] {
  return activeProxy ? ["--proxy", activeProxy] : [];
}

const BASE_ARGS = [
  "--no-playlist",
  "--no-warnings",
  "--ignore-config",
  // YouTube gates formats behind a JS challenge. yt-dlp only enables deno by
  // default and this image has no deno, so point it at the Node it already runs
  // on; without this the probe dies with "No video formats found".
  "--js-runtimes",
  `node:${process.execPath}`,
  "--socket-timeout",
  "15",
  "--retries",
  "2",
];

export async function probe(url: URL): Promise<ExtractResult> {
  const engines = await detectEngines();
  if (!engines.ytdlp.available) {
    throw new WorkerError("yt-dlp is not available on this worker.", "engine_missing", 503);
  }

  const args = [...BASE_ARGS, ...proxyArgs(), "-J", url.toString()];

  const { stdout, stderr, code } = await new Promise<{ stdout: string; stderr: string; code: number }>(
    (resolve) => {
      const child = spawn(config.ytdlpPath, args, { stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      let err = "";
      let settled = false;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill("SIGKILL");
        resolve({ stdout: out, stderr: `${err}\nERROR: timed out`, code: 124 });
      }, config.extractTimeoutMs);

      child.stdout.on("data", (d: Buffer) => {
        if (out.length < 12_000_000) out += d.toString();
      });
      child.stderr.on("data", (d: Buffer) => {
        if (err.length < 20_000) err += d.toString();
      });
      child.on("error", (e) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: out, stderr: `${err}\nERROR: ${e.message}`, code: 127 });
      });
      child.on("close", (c) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: out, stderr: err, code: c ?? 1 });
      });
    },
  );

  if (code === 127) throw new WorkerError("yt-dlp could not be executed.", "engine_missing", 503);
  if (code !== 0) throw errorFromStderr(stderr);

  let info: Record<string, any>;
  try {
    info = JSON.parse(stdout.trim().split("\n").pop() ?? "{}");
  } catch {
    throw new WorkerError("The engine returned unreadable metadata.", "extract_failed", 502);
  }

  if (info._type === "playlist" && Array.isArray(info.entries) && info.entries.length) {
    info = info.entries[0];
  }

  const { video, audio } = normaliseFormats(info);
  const subs =
    info.subtitles && typeof info.subtitles === "object" ? Object.keys(info.subtitles) : [];

  const resolutions = Array.from(
    new Set(video.map((v) => v.label).filter(Boolean)),
  ).slice(0, 12);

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
    resolutions,
    subtitles: subs.slice(0, 12),
  };
}

/* ------------------------------------------------------------------ download */

export type DownloadHandle = {
  promise: Promise<{ path: string; filename: string; bytes: number }>;
  cancel: () => void;
};

/** "300M" -> bytes. Format filters compare numbers, not size strings. */
export function parseSize(value: string): number {
  const m = /^(\d+(?:\.\d+)?)\s*([kmgt]?)i?b?$/i.exec(String(value).trim());
  if (!m) return 0;
  const mult: Record<string, number> = {
    "": 1,
    k: 1024,
    m: 1024 ** 2,
    g: 1024 ** 3,
    t: 1024 ** 4,
  };
  return Math.round(Number(m[1]) * (mult[m[2].toLowerCase()] ?? 1));
}

export function maxFilesizeBytes() {
  return parseSize(config.maxFilesize);
}

export function humanBytes(bytes: number) {
  const units = ["B", "KB", "MB", "GB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

export function selectFormat(opts: { kind: "video" | "audio"; formatId?: string | null; merge?: boolean; height?: number | null }) {
  if (opts.kind === "audio") {
    return opts.formatId ? `${opts.formatId}/bestaudio/best` : "bestaudio/best";
  }
  if (opts.formatId) {
    return opts.merge ? `${opts.formatId}+ba/${opts.formatId}` : opts.formatId;
  }

  const cap = opts.height && opts.height > 0 ? `[height<=${opts.height}]` : "";
  const capBytes = maxFilesizeBytes();
  if (!capBytes) {
    return `bv*${cap}[ext=mp4]+ba[ext=m4a]/bv*${cap}+ba/b${cap}[ext=mp4]/b${cap}/b`;
  }

  // --max-filesize does not take part in format selection: it makes yt-dlp
  // *skip* an oversized stream and exit 0. A 4K video-only track over the cap
  // is therefore dropped and the job finishes with just the audio track, which
  // looks exactly like "this source is audio only". The cap has to live inside
  // the selector so yt-dlp picks a stream that actually fits.
  const videoBudget = Math.floor(capBytes * 0.92); // leave room for the audio track
  // Size-known-first, then the unfiltered merge: extractors that report no
  // filesize (Instagram DASH, some TikTok/X formats) match nothing when every
  // term carries a size filter.
  return [
    // H.264 first: Apple players cannot decode VP9/AV1 in mp4.
    `bv*${cap}[vcodec^=avc1][filesize<${videoBudget}][ext=mp4]+ba[ext=m4a]`,
    `bv*${cap}[vcodec^=avc1][ext=mp4]+ba[ext=m4a]`,
    `bv*${cap}[filesize<${videoBudget}][ext=mp4]+ba[ext=m4a]`,
    `bv*${cap}[filesize<${videoBudget}]+ba`,
    `bv*${cap}[ext=mp4]+ba[ext=m4a]`,
    `bv*${cap}+ba`,
    `b${cap}[filesize<${capBytes}][ext=mp4]`,
    `b${cap}[filesize<${capBytes}]`,
    `b${cap}`,
    `b`,
  ].join("/");
}

export function startDownload(opts: {
  url: URL;
  kind: "video" | "audio";
  formatId?: string | null;
  merge?: boolean;
  height?: number | null;
  dir: string;
  /** Netscape cookie file for this job only; deleted with the job dir. */
  cookieFile?: string | null;
  onProgress: (p: {
    percent: number;
    downloadedBytes: number | null;
    totalBytes: number | null;
    speed: string | null;
    eta: string | null;
  }) => void;
}): DownloadHandle {
  const args = [
    ...BASE_ARGS,
    ...proxyArgs(),
    ...(opts.cookieFile ? ["--cookies", opts.cookieFile] : []),
    "--newline",
    "--progress-template",
    "download:PROG %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s %(progress.speed)s %(progress.eta)s",
    "--max-filesize",
    config.maxFilesize,
    "-f",
    selectFormat(opts),
    "-N",
    "4",
    "-o",
    join(opts.dir, "media.%(ext)s"),
  ];

  // A bare "ffmpeg" is a PATH lookup, not a location. Passing it to
  // --ffmpeg-location makes yt-dlp believe no merger exists, and it then
  // silently falls back to a single audio-only format. Only pass real paths.
  if (config.ffmpegPath.includes("/")) {
    args.push("--ffmpeg-location", config.ffmpegPath);
  }

  if (opts.kind === "audio") {
    args.push("-x", "--audio-format", "mp3", "--audio-quality", "0");
  } else {
    args.push("--merge-output-format", "mp4", "--remux-video", "mp4");
  }

  args.push(opts.url.toString());

  const child = spawn(config.ytdlpPath, args, { stdio: ["ignore", "pipe", "pipe"] });

  let cancelled = false;
  let timedOut = false;

  const killTimer = setTimeout(() => {
    timedOut = true;
    child.kill("SIGTERM");
    setTimeout(() => child.kill("SIGKILL"), 3000).unref();
  }, config.downloadTimeoutMs);
  killTimer.unref();

  let stderr = "";
  let buffer = "";

  child.stdout.on("data", (chunk: Buffer) => {
    buffer += chunk.toString();
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("PROG ")) continue;
      const [downloaded, total, totalEstimate, speed, eta] = line.slice(5).split(" ");
      const d = Number(downloaded);
      const t = Number(total) || Number(totalEstimate);
      const percent = Number.isFinite(t) && t > 0 ? Math.min(100, (d / t) * 100) : 0;
      opts.onProgress({
        percent: Math.round(percent * 10) / 10,
        downloadedBytes: Number.isFinite(d) ? d : null,
        totalBytes: Number.isFinite(t) && t > 0 ? t : null,
        speed: speed && speed !== "NA" ? `${speed}B/s` : null,
        eta: eta && eta !== "NA" ? `${eta}s` : null,
      });
    }
  });

  child.stderr.on("data", (d: Buffer) => {
    if (stderr.length < 20_000) stderr += d.toString();
  });

  const promise = new Promise<{ path: string; filename: string; bytes: number }>((resolve, reject) => {
    child.on("error", (err) => {
      clearTimeout(killTimer);
      reject(new WorkerError(`Failed to start the engine: ${err.message}`, "engine_missing", 503));
    });

    child.on("close", async (code) => {
      clearTimeout(killTimer);

      if (cancelled) {
        reject(new WorkerError("Job cancelled.", "cancelled", 499));
        return;
      }
      if (timedOut) {
        reject(new WorkerError("The download exceeded the worker timeout.", "timeout", 504));
        return;
      }
      if (code !== 0) {
        reject(errorFromStderr(stderr));
        return;
      }

      try {
        const entries = (await readdir(opts.dir)).filter(
          (name) => !name.endsWith(".part") && !name.endsWith(".ytdl") && !name.startsWith("."),
        );
        if (!entries.length) {
          reject(new WorkerError("The engine produced no output file.", "internal", 502));
          return;
        }
        let best = entries[0];
        let bestSize = 0;
        for (const name of entries) {
          const s = await stat(join(opts.dir, name));
          if (s.size > bestSize) {
            bestSize = s.size;
            best = name;
          }
        }

        if (opts.kind === "video" && !(await hasVideoStream(join(opts.dir, best)))) {
          reject(
            new WorkerError(
              "The source only exposed an audio stream for that request, so no video was produced.",
              "no_video_stream",
              422,
            ),
          );
          return;
        }

        if (opts.kind === "video") {
          const converted = await toApplePlayable(join(opts.dir, best));
          if (converted) {
            const s = await stat(converted.path);
            resolve({ path: converted.path, filename: converted.filename, bytes: s.size });
            return;
          }
        }

        resolve({ path: join(opts.dir, best), filename: best, bytes: bestSize });
      } catch (err) {
        reject(new WorkerError(`Could not read the output: ${(err as Error).message}`, "internal", 500));
      }
    });
  });

  return {
    promise,
    cancel() {
      cancelled = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 2500).unref();
    },
  };
}

export function fileExists(path: string) {
  return existsSync(path);
}

/** ffprobe is authoritative; extension checks alone can be fooled by muxers. */
export function hasVideoStream(path: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(
      config.ffprobePath,
      [
        "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=codec_type",
        "-of", "csv=p=0",
        path,
      ],
      { timeout: 15_000 },
      (err, stdout) => {
        if (err) {
          // ffprobe missing: fall back to a container-name check.
          const ext = path.split(".").pop()?.toLowerCase() ?? "";
          resolve(!["m4a", "mp3", "opus", "ogg", "aac", "flac", "wav"].includes(ext));
          return;
        }
        resolve(stdout.trim().includes("video"));
      },
    );
  });
}

const PREFERRED_CODEC = "h264";

/** Video codec of the first video stream, or null when it cannot be read. */
async function videoCodec(path: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      config.ffprobePath,
      ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0", path],
      { timeout: 15_000 },
      (err, stdout) => {
        if (err) return resolve(null);
        const codec = stdout.trim().split("\n")[0]?.trim().toLowerCase() ?? "";
        resolve(codec || null);
      },
    );
  });
}

/**
 * Apple's players (QuickTime, iOS, Safari) decode neither VP9 nor AV1 inside
 * mp4. Instagram only serves VP9, so the download arrives looking like a video
 * but plays audio-only on those devices. Re-encode the video track to H.264 and
 * keep AAC, which every Apple device handles. Returns null when no conversion
 * is needed or possible, so the caller keeps the original file.
 */
export async function toApplePlayable(file: string): Promise<{ path: string; filename: string } | null> {
  const codec = await videoCodec(file);
  if (!codec || codec === PREFERRED_CODEC) return null;

  const out = `${file.replace(/\.[^.]+$/, "")}.${PREFERRED_CODEC}.mp4`;
  const ok = await new Promise<boolean>((resolve) => {
    execFile(
      config.ffmpegPath,
      [
        "-y", "-i", file,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "160k",
        "-movflags", "+faststart",
        out,
      ],
      { timeout: 600_000, maxBuffer: 1024 * 1024 },
      (err) => resolve(!err),
    );
  }).catch(() => false);

  if (!ok) return null;
  const info = await stat(out).catch(() => null);
  if (!info || !info.size) return null;

  await rm(file, { force: true }).catch(() => {});
  return { path: out, filename: out.split("/").pop() ?? "media.mp4" };
}

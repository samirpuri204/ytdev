import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import os from "node:os";

/** Minimal .env loader — no dependency, never overrides real environment vars. */
function loadDotEnv() {
  const file = join(__dirname, "..", ".env");
  if (!existsSync(file)) return;
  for (const raw of readFileSync(file, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadDotEnv();

function num(name: string, fallback: number) {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function str(name: string, fallback = "") {
  return (process.env[name] ?? fallback).trim();
}

export const config = {
  host: str("HOST", "127.0.0.1"),
  // A container must bind 0.0.0.0; that is only allowed when the operator opts
  // in explicitly, and the shared secret still gates every route.
  allowPublicBind: str("ALLOW_PUBLIC_BIND") === "1",
  proxyPool: str("WORKER_PROXY").split(/[\s,]+/).filter(Boolean),
  port: num("PORT", 8787),
  secret: str("WORKER_SECRET"),
  publicBaseUrl: str("PUBLIC_BASE_URL").replace(/\/$/, ""),

  maxConcurrent: num("MAX_CONCURRENT", 1),
  maxFilesize: str("MAX_FILESIZE", "300M"),
  jobTtlMs: num("JOB_TTL_MS", 600_000),
  downloadTimeoutMs: num("DOWNLOAD_TIMEOUT_MS", 1_800_000),
  extractTimeoutMs: num("EXTRACT_TIMEOUT_MS", 60_000),
  // Sized for an exported cookie file (~0.5 MB), not for ordinary JSON.
  bodyLimitBytes: num("BODY_LIMIT_BYTES", 1_600_000),

  ytdlpPath: str("YTDLP_PATH") || "yt-dlp",
  ffmpegPath: str("FFMPEG_PATH") || "ffmpeg",
  ffprobePath: str("FFPROBE_PATH") || "ffprobe",

  tmpDir: str("WORKER_TMP_DIR") || join(os.tmpdir(), "ytdev-worker"),
};

/** Fail fast: a worker without a strong shared secret must never accept traffic. */
export function assertConfigured() {
  const problems: string[] = [];
  if (config.secret.length < 24) {
    problems.push(
      "WORKER_SECRET is missing or shorter than 24 characters. Generate one: openssl rand -hex 32",
    );
  }
  const loopback = /^127\.0\.0\.1$|^localhost$|^::1$/.test(config.host);
  const containerBind = /^0\.0\.0\.0$|^::1?$/.test(config.host) && config.allowPublicBind;
  if (!loopback && !containerBind) {
    problems.push(
      `HOST is "${config.host}" — bind 127.0.0.1 behind a tunnel, or set ALLOW_PUBLIC_BIND=1 when the platform terminates traffic (Railway, Fly, a container).`,
    );
  }
  if (problems.length) {
    for (const p of problems) console.error(`  ✖ ${p}`);
    process.exit(1);
  }
}

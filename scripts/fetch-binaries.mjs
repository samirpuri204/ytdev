#!/usr/bin/env node
/**
 * Vendors the real yt-dlp standalone binary for the current platform into ./bin.
 *
 * The standalone builds are self-contained (no Python runtime required), which is
 * exactly what a serverless function needs. Downloads resume across attempts
 * because the release CDN can be slow or flaky from some networks.
 */
import { createWriteStream, existsSync, mkdirSync, statSync, chmodSync, unlinkSync, renameSync } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const binDir = join(root, "bin");
const key = `${process.platform}-${process.arch === "arm64" ? "arm64" : "x64"}`;

const SOURCES = {
  "linux-x64": ["yt-dlp_linux", "yt-dlp_linux.zip"],
  "linux-arm64": ["yt-dlp_linux_aarch64", "yt-dlp_linux_aarch64.zip"],
  "darwin-arm64": ["yt-dlp_macos", "yt-dlp_macos.zip"],
  "darwin-x64": ["yt-dlp_macos", "yt-dlp_macos.zip"],
};

const MIN_BYTES = 8 * 1024 * 1024;
const URLS = (asset) => [
  `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`,
  `https://github.com/yt-dlp/yt-dlp-nightly-builds/releases/latest/download/${asset}`,
];

async function fetchTo(url, destination) {
  const partial = `${destination}.part`;
  const existing = existsSync(partial) ? statSync(partial).size : 0;

  const headers = existing > 0 ? { Range: `bytes=${existing}-` } : {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);

  let res;
  try {
    res = await fetch(url, { redirect: "follow", headers, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 416) return existing; // already complete
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

  const append = res.status === 206 && existing > 0;
  if (!append && existing > 0) unlinkSync(partial);

  await pipeline(Readable.fromWeb(res.body), createWriteStream(partial, { flags: append ? "a" : "w" }));
  return statSync(partial).size;
}

async function main() {
  mkdirSync(binDir, { recursive: true });
  const target = join(binDir, `yt-dlp-${key}`);
  const assets = SOURCES[key];

  if (!assets) {
    console.warn(`[ytdev] no vendored yt-dlp build for ${key}; falling back to PATH`);
    return;
  }

  if (existsSync(target) && statSync(target).size > MIN_BYTES) {
    chmodSync(target, 0o755);
    console.log(`[ytdev] yt-dlp already present (${(statSync(target).size / 1048576).toFixed(1)} MB)`);
    return;
  }
  if (existsSync(target)) unlinkSync(target); // stale / partial artifact

  console.log(`[ytdev] fetching yt-dlp for ${key}…`);

  for (const asset of assets) {
    if (asset.endsWith(".zip")) continue; // we only take the single-file builds
    for (const url of URLS(asset)) {
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        try {
          const size = await fetchTo(url, target);
          if (size > MIN_BYTES) {
            renameSync(`${target}.part`, target);
            chmodSync(target, 0o755);
            console.log(`[ytdev] yt-dlp ready (${(size / 1048576).toFixed(1)} MB) → ${target}`);
            return;
          }
          console.warn(`[ytdev] partial ${(size / 1048576).toFixed(1)} MB, resuming…`);
        } catch (err) {
          const size = existsSync(`${target}.part`) ? statSync(`${target}.part`).size : 0;
          console.warn(`[ytdev] ${url} attempt ${attempt} failed (${err.message}, ${(size / 1048576).toFixed(1)} MB so far)`);
          if (attempt === 4) break;
          await new Promise((r) => setTimeout(r, 1200 * attempt));
        }
      }
    }
  }

  console.warn("[ytdev] could not vendor yt-dlp; the deployment will fall back to a PATH lookup");
}

main().catch((err) => {
  console.warn(`[ytdev] binary setup skipped: ${err.message}`);
});

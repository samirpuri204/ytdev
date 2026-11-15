#!/usr/bin/env node
/**
 * Vercel (and recent npm) do not run dependency install scripts unless they are
 * explicitly approved, which leaves ffmpeg-static without its binary. This runs
 * the download ourselves and vendors the result into ./bin, where it is traced
 * into the function bundle deterministically.
 */
import { chmodSync, copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const binDir = join(root, "bin");
const key = `${process.platform}-${process.arch === "arm64" ? "arm64" : "x64"}`;
const target = join(binDir, `ffmpeg-${key}`);

function sizeOf(p) {
  try {
    return statSync(p).size;
  } catch {
    return 0;
  }
}

async function main() {
  mkdirSync(binDir, { recursive: true });

  if (sizeOf(target) > 8 * 1024 * 1024) {
    chmodSync(target, 0o755);
    console.log(`[ytdev] ffmpeg already vendored (${(sizeOf(target) / 1048576).toFixed(1)} MB)`);
    return;
  }

  const require = createRequire(import.meta.url);
  let resolved = null;

  try {
    resolved = require("ffmpeg-static");
  } catch {
    resolved = null;
  }

  if (!resolved || !existsSync(resolved) || sizeOf(resolved) < 8 * 1024 * 1024) {
    // Dependency install scripts were skipped — run ffmpeg-static's own downloader.
    const installer = join(root, "node_modules", "ffmpeg-static", "install.js");
    if (existsSync(installer)) {
      console.log("[ytdev] ffmpeg binary missing, running ffmpeg-static install…");
      try {
        execFileSync(process.execPath, [installer], {
          cwd: join(root, "node_modules", "ffmpeg-static"),
          stdio: "inherit",
          timeout: 240_000,
        });
        resolved = require("ffmpeg-static");
      } catch (err) {
        console.warn(`[ytdev] ffmpeg install failed: ${err.message}`);
      }
    }
  }

  if (resolved && existsSync(resolved) && sizeOf(resolved) > 8 * 1024 * 1024) {
    copyFileSync(resolved, target);
    chmodSync(target, 0o755);
    console.log(`[ytdev] ffmpeg vendored (${(sizeOf(target) / 1048576).toFixed(1)} MB) → ${target}`);
    return;
  }

  console.warn("[ytdev] ffmpeg unavailable — merged formats will fall back to single-file streams");
}

main().catch((err) => console.warn(`[ytdev] ffmpeg setup skipped: ${err.message}`));

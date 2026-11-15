#!/usr/bin/env node
/**
 * Pushes a Netscape cookies.txt into YTDLP_COOKIES on Vercel, base64 encoded.
 *
 * The cookie value is never printed and never written to disk by this script —
 * it goes from the file straight into the CLI's stdin.
 *
 *   node scripts/set-cookies.mjs ~/Downloads/cookies.txt
 *   node scripts/set-cookies.mjs ~/Downloads/cookies.txt --dry-run
 *
 * Then redeploy so the new env var is picked up:
 *   vercel deploy --prod --yes
 */
import { readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { basename } from "node:path";

const [, , filePath, ...flags] = process.argv;
const dryRun = flags.includes("--dry-run");
const envName = "YTDLP_COOKIES";
const target = flags.find((f) => ["production", "preview", "development"].includes(f)) ?? "production";

function fail(message) {
  console.error(`\n  ✖ ${message}\n`);
  process.exit(1);
}

if (!filePath) {
  fail("Pass a Netscape cookies.txt path.\n\n    node scripts/set-cookies.mjs ~/Downloads/cookies.txt");
}

let raw;
try {
  raw = readFileSync(filePath, "utf8");
} catch (err) {
  fail(`Cannot read ${filePath} — ${err.code ?? err.message}`);
}

// A real Netscape jar: 7 tab-separated fields per row, and the magic header.
const lines = raw.split("\n").filter((l) => l.trim() && !l.startsWith("#"));
const valid = lines.filter((line) => line.split("\t").length >= 7);
const youtubeRows = valid.filter((line) => /(^|\.)youtube\.com/.test(line));

if (valid.length === 0) {
  fail(
    "That file has no Netscape cookie rows (expected 7 tab-separated fields per line).\n" +
      "  Export with a 'Get cookies.txt LOCALLY' style extension, not a JSON export.",
  );
}

if (youtubeRows.length === 0) {
  console.warn("\n  ! No youtube.com rows found — this jar will not unlock YouTube.\n");
}

const encoded = Buffer.from(raw, "utf8").toString("base64");

console.log(`
  file          ${basename(filePath)}  (${(statSync(filePath).size / 1024).toFixed(1)} KB)
  cookie rows   ${valid.length}  (${youtubeRows.length} for youtube.com)
  encoded size  ${(encoded.length / 1024).toFixed(1)} KB  (Vercel env limit is 64 KB)
  target        ${envName} → ${target}
`);

if (encoded.length > 64 * 1024) {
  fail("Encoded jar exceeds Vercel's 64 KB env var limit. Trim unrelated domains from the file.");
}

if (youtubeRows.some((row) => !row.includes("SID") && !row.includes("HSID") && !row.includes("SSID"))) {
  console.warn("  ! youtube.com rows exist but look thin — sign in to YouTube first, then re-export.\n");
}

if (dryRun) {
  console.log("  dry run — nothing sent to Vercel.\n");
  process.exit(0);
}

// Replace any existing value first so the add never fails on a duplicate.
spawnSync("vercel", ["env", "rm", envName, target, "--yes"], { stdio: "ignore" });

const add = spawnSync("vercel", ["env", "add", envName, target], {
  input: encoded,
  encoding: "utf8",
});

if (add.status !== 0) {
  fail(`vercel env add failed:\n${(add.stderr || add.stdout || "no output").trim()}`);
}

console.log(`  ✓ ${envName} set for ${target}. Redeploy to activate it:

      vercel deploy --prod --yes
`);

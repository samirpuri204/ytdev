#!/usr/bin/env node
/**
 * Integration tests for the Mac worker.
 *
 * Starts a real worker on a spare port against the real yt-dlp binary, then
 * exercises auth, validation, SSRF blocking, extraction, a real small download,
 * progress reporting, cancellation and temp-file cleanup.
 *
 *   npm run build && node tests/run.mjs
 */
import { spawn } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.TEST_PORT || 8790);
const SECRET = "test_secret_0123456789abcdef0123456789ab";
const BASE = `http://127.0.0.1:${PORT}`;
const SHORT_VIDEO = "https://www.youtube.com/watch?v=jNQXAC9IVRw";
const LONG_VIDEO = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";

const TMP = await mkdtemp(join(tmpdir(), "ytdev-worker-test-"));
const results = [];
let serverLog = "";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
    console.log(`  ✖ ${name}\n      ${err.message}`);
  }
}

const api = async (path, { method = "GET", body, auth = true } = {}) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(auth ? { "x-worker-secret": SECRET } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON */
  }
  return { status: res.status, json, text, headers: res.headers };
};

/* ------------------------------------------------------------------ boot */

console.log(`\nStarting worker on :${PORT}\n`);

const child = spawn(process.execPath, [join(ROOT, "dist", "server.js")], {
  cwd: ROOT,
  env: {
    ...process.env,
    PORT: String(PORT),
    HOST: "127.0.0.1",
    WORKER_SECRET: SECRET,
    PUBLIC_BASE_URL: BASE,
    MAX_CONCURRENT: "1",
    WORKER_TMP_DIR: TMP,
    JOB_TTL_MS: "60000",
    MAX_FILESIZE: "300M",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

child.stdout.on("data", (d) => (serverLog += d.toString()));
child.stderr.on("data", (d) => (serverLog += d.toString()));

let ready = false;
for (let i = 0; i < 60; i += 1) {
  try {
    const res = await fetch(`${BASE}/health`, { headers: { "x-worker-secret": SECRET } });
    if (res.ok) {
      ready = true;
      break;
    }
  } catch {
    /* not up yet */
  }
  await sleep(250);
}

if (!ready) {
  console.error("Worker did not start.\n", serverLog);
  process.exit(1);
}

/* ------------------------------------------------------------------ tests */

await test("health: rejects a request with no secret", async () => {
  const { status } = await api("/health", { auth: false });
  assert(status === 401, `expected 401, got ${status}`);
});

await test("health: rejects a wrong secret", async () => {
  const res = await fetch(`${BASE}/health`, { headers: { "x-worker-secret": "wrong-secret-value" } });
  assert(res.status === 401, `expected 401, got ${res.status}`);
});

await test("health: reports engine, ffmpeg, disk, concurrency", async () => {
  const { status, json } = await api("/health");
  assert(status === 200, `expected 200, got ${status}`);
  assert(json.ytdlp.available === true, "yt-dlp reported unavailable");
  assert(typeof json.version === "string" && json.version.length > 0, "no yt-dlp version");
  assert(json.ffmpeg === true, "ffmpeg reported unavailable");
  assert(typeof json.diskFreeBytes === "number" && json.diskFreeBytes > 0, "no disk space reported");
  assert(json.maxConcurrency === 1, `maxConcurrency expected 1, got ${json.maxConcurrency}`);
  assert(typeof json.activeJobs === "number", "activeJobs missing");
});

await test("extract: rejects a malformed URL", async () => {
  const { status, json } = await api("/extract", { method: "POST", body: { url: "not a url" } });
  assert(status === 400, `expected 400, got ${status}`);
  assert(json.code === "invalid_url", `expected invalid_url, got ${json.code}`);
});

await test("extract: rejects non-http schemes", async () => {
  const { status, json } = await api("/extract", { method: "POST", body: { url: "file:///etc/passwd" } });
  assert(status === 400, `expected 400, got ${status}`);
  assert(json.code === "invalid_url", `expected invalid_url, got ${json.code}`);
});

await test("extract: blocks loopback and private ranges (SSRF)", async () => {
  for (const target of ["http://127.0.0.1:8787/health", "http://169.254.169.254/latest", "http://10.0.0.5/x", "http://localhost/x"]) {
    const { status, json } = await api("/extract", { method: "POST", body: { url: target } });
    assert(status === 400, `${target} → expected 400, got ${status}`);
    assert(json.code === "blocked_host", `${target} → expected blocked_host, got ${json.code}`);
  }
});

await test("extract: rejects a malformed JSON body", async () => {
  const { status } = await api("/extract", { method: "POST", body: "{not json" });
  assert(status === 400, `expected 400, got ${status}`);
});

await test("extract: unknown route returns 404", async () => {
  const { status } = await api("/nope");
  assert(status === 404, `expected 404, got ${status}`);
});

let youtubeFormats = 0;
let youtubeResolutions = [];

await test("extract: YouTube metadata + format list", async () => {
  const { status, json } = await api("/extract", { method: "POST", body: { url: SHORT_VIDEO } });
  assert(status === 200, `expected 200, got ${status} (${json?.code ?? json?.error ?? "no body"})`);
  const d = json.data;
  assert(typeof d.title === "string" && d.title.length > 0, "no title");
  assert(Array.isArray(d.formats) && d.formats.length > 0, "no video formats");
  assert(Array.isArray(d.audioFormats) && d.audioFormats.length > 0, "no audio formats");
  assert(Array.isArray(d.resolutions) && d.resolutions.length > 0, "no resolutions");
  assert(typeof d.duration === "number", "no duration");
  youtubeFormats = d.formats.length;
  youtubeResolutions = d.resolutions;
});

await test("extract: non-YouTube platform still works (SoundCloud)", async () => {
  const { status, json } = await api("/extract", {
    method: "POST",
    body: { url: "https://soundcloud.com/forss/flickermood" },
  });
  assert(status === 200, `expected 200, got ${status} (${json?.code ?? "no code"})`);
  assert(json.data.title, "no title");
});

await test("download: rejects an invalid format id", async () => {
  const { status, json } = await api("/download", {
    method: "POST",
    body: { url: SHORT_VIDEO, formatId: "137; rm -rf /", kind: "video" },
  });
  assert(status === 400, `expected 400, got ${status}`);
  assert(json.code === "bad_request", `expected bad_request, got ${json.code}`);
});

let completedJobId = null;

await test("download: real YouTube download completes and serves a file", async () => {
  const start = await api("/download", {
    method: "POST",
    body: { url: SHORT_VIDEO, kind: "video", height: 240 },
  });
  assert(start.status === 202, `expected 202, got ${start.status}`);
  const jobId = start.json.jobId;
  assert(typeof jobId === "string" && jobId.length > 10, "no job id");

  let job = null;
  const deadline = Date.now() + 150_000;

  while (Date.now() < deadline) {
    await sleep(500);
    const poll = await api(`/jobs/${jobId}`);
    assert(poll.status === 200, `poll returned ${poll.status}`);
    job = poll.json.job;
    if (job.status === "completed") break;
    if (job.status === "failed") throw new Error(`job failed: ${job.error?.code} ${job.error?.message}`);
  }

  assert(job && job.status === "completed", `job did not complete (status ${job?.status})`);
  completedJobId = job.id;

  assert(job.bytes > 10_000, `file suspiciously small: ${job.bytes}`);
  assert(typeof job.downloadUrl === "string", "no signed download URL");
  assert(!JSON.stringify(job).includes(TMP), "job JSON leaked a filesystem path");

  const file = await fetch(job.downloadUrl);
  assert(file.ok, `signed URL returned ${file.status}`);
  const type = file.headers.get("content-type") ?? "";
  assert(type.startsWith("video/"), `unexpected content-type ${type}`);
  const disposition = file.headers.get("content-disposition") ?? "";
  assert(disposition.includes("attachment;"), "missing attachment disposition");
  assert(!disposition.includes(TMP), "content-disposition leaked a path");

  const buf = await file.arrayBuffer();
  assert(buf.byteLength > 10_000, `downloaded only ${buf.byteLength} bytes`);
});

await test("download: signed URL is single-use", async () => {
  const poll = await api(`/jobs/${completedJobId}`);
  assert(poll.status === 200, `poll returned ${poll.status}`);
  const url = poll.json.job.downloadUrl;
  assert(url === null, "downloadUrl should be consumed after the first fetch");
});

await test("progress + cancel: a long download reports progress, then stops cleanly", async () => {
  const start = await api("/download", {
    method: "POST",
    body: { url: LONG_VIDEO, kind: "video", height: 1080 },
  });
  assert(start.status === 202, `expected 202, got ${start.status}`);
  const jobId = start.json.jobId;

  let sawProgress = false;
  let sawRunning = false;
  const deadline = Date.now() + 40_000;

  while (Date.now() < deadline) {
    await sleep(400);
    const poll = await api(`/jobs/${jobId}`);
    const job = poll.json.job;

    if (job.status === "running") {
      sawRunning = true;
      if (job.progress.percent > 0 || job.progress.downloadedBytes > 0) sawProgress = true;
    }
    if (job.status === "completed") break;
  }

  assert(sawRunning, "job never entered the running state");
  assert(sawProgress, "never observed non-zero progress on a large file");

  const del = await api(`/jobs/${jobId}`, { method: "DELETE" });
  assert(del.status === 200 || del.status === 409, `DELETE returned ${del.status}`);

  await sleep(1200);
  const poll = await api(`/jobs/${jobId}`);
  assert(poll.json.job.status === "cancelled", `expected cancelled, got ${poll.json.job.status}`);

  const dirs = await readdir(TMP);
  assert(!dirs.includes(jobId), "temp directory for the cancelled job still exists");
});

await test("cancel: unknown job returns 404", async () => {
  const { status } = await api("/jobs/00000000-0000-0000-0000-000000000000", { method: "DELETE" });
  assert(status === 404, `expected 404, got ${status}`);
});

await test("cleanup: cancelled job left no media files behind", async () => {
  const dirs = await readdir(TMP).catch(() => []);
  const leftovers = [];
  for (const dir of dirs) {
    const files = await readdir(join(TMP, dir)).catch(() => []);
    if (files.some((f) => f.startsWith("media."))) leftovers.push(dir);
  }
  // The completed job is allowed to hold its file until its TTL expires.
  assert(leftovers.length <= 1, `unexpected leftover media in ${leftovers.length} directories`);
});

/* ------------------------------------------------------------------ teardown */

child.kill("SIGTERM");
await sleep(1500);
child.kill("SIGKILL");
await rm(TMP, { recursive: true, force: true });

const passed = results.filter((r) => r.ok).length;
const failed = results.length - passed;

console.log(`\n────────────────────────────────────────────`);
console.log(`  ${passed} passed, ${failed} failed, ${results.length} total`);
console.log(`  YouTube formats seen: ${youtubeFormats}, resolutions: ${youtubeResolutions.join(", ") || "none"}`);
if (failed) {
  console.log("\n  Server log tail:");
  console.log(serverLog.split("\n").slice(-25).join("\n"));
}
console.log("");

process.exit(failed ? 1 : 0);

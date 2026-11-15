import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "./config";
import { signDownloadToken, WorkerError } from "./security";
import { humanBytes, maxFilesizeBytes, setActiveProxy, startDownload, type DownloadHandle } from "./engine";
import type { JobPublic, JobState } from "./types";

type InternalJob = {
  id: string;
  url: string;
  kind: "video" | "audio";
  formatId: string | null;
  merge: boolean;
  height: number | null;
  filesize: number | null;
  /** Netscape cookie text for this job only. Never written to logs. */
  cookies: string | null;
  dir: string;
  status: JobState;
  progress: JobPublic["progress"];
  file: { path: string; filename: string; bytes: number } | null;
  error: { code: string; message: string } | null;
  createdAt: number;
  updatedAt: number;
  expiresAt: number | null;
  tokenUsed: boolean;
  handle: DownloadHandle | null;
};

const jobs = new Map<string, InternalJob>();
const queue: string[] = [];
let active = 0;

const TMP_ROOT = () => config.tmpDir;

function iso(ms: number | null) {
  return ms ? new Date(ms).toISOString() : null;
}

/** Absolute paths never leave the worker. */
export function toPublic(job: InternalJob): JobPublic {
  let downloadUrl: string | null = null;
  if (job.status === "completed" && job.file && !job.tokenUsed && config.publicBaseUrl) {
    const exp = Math.floor((job.expiresAt ?? Date.now() + config.jobTtlMs) / 1000);
    downloadUrl = `${config.publicBaseUrl}/files/${job.id}?exp=${exp}&sig=${signDownloadToken(job.id, exp)}`;
  }
  return {
    id: job.id,
    status: job.status,
    kind: job.kind,
    progress: job.progress,
    filename: job.file ? job.file.filename : null,
    bytes: job.file ? job.file.bytes : null,
    downloadUrl,
    error: job.error,
    createdAt: iso(job.createdAt)!,
    updatedAt: iso(job.updatedAt)!,
    expiresAt: iso(job.expiresAt),
  };
}

export function getJob(id: string) {
  return jobs.get(id) ?? null;
}

export function consumeToken(id: string) {
  const job = jobs.get(id);
  if (!job || !job.file || job.status !== "completed") return null;
  if (job.tokenUsed) return null;
  job.tokenUsed = true;
  job.updatedAt = Date.now();
  return job;
}

export function counts() {
  let running = 0;
  for (const job of jobs.values()) {
    if (job.status === "running" || job.status === "queued") running += 1;
  }
  return { active, tracked: jobs.size, inFlight: running };
}

async function cleanupDir(dir: string) {
  await rm(dir, { recursive: true, force: true }).catch(() => {});
}

function finish(job: InternalJob, patch: Partial<InternalJob>) {
  Object.assign(job, patch, { updatedAt: Date.now() });
}

/**
 * Visitor cookies are written inside the job dir with 0600 and removed as soon
 * as the attempt ends, so they never outlive the download they were given for.
 */
async function cookieFileFor(job: InternalJob): Promise<string | null> {
  if (!job.cookies) return null;
  const file = join(job.dir, "cookies.txt");
  await writeFile(file, job.cookies, { mode: 0o600 });
  return file;
}

async function attempt(
  job: InternalJob,
  over: { formatId: string | null; height: number | null; merge: boolean },
) {
  const cookieFile = await cookieFileFor(job);
  const handle = startDownload({
    url: new URL(job.url),
    kind: job.kind,
    formatId: over.formatId,
    merge: over.merge,
    height: over.height,
    dir: job.dir,
    cookieFile,
    onProgress: (p) => {
      if (job.status !== "running") return;
      job.progress = p;
      job.updatedAt = Date.now();
    },
  });
  job.handle = handle;
  return handle.promise;
}


/**
 * A blocked proxy fails fast, so walk the configured pool before failing the
 * job. On a residential host (the Mac) the pool is empty and this is a single
 * direct attempt.
 */
async function attemptWithProxy(
  job: InternalJob,
  over: { formatId: string | null; height: number | null; merge: boolean },
) {
  const proxies: (string | null)[] = config.proxyPool.length ? config.proxyPool : [null];
  let lastErr: unknown = null;

  for (let i = 0; i < proxies.length; i += 1) {
    setActiveProxy(proxies[i]);
    try {
      return await attempt(job, over);
    } catch (err) {
      lastErr = err;
      const message = (err as WorkerError)?.message ?? "";
      const blocked = /not a bot|Sign in to confirm|HTTP Error 40[13]|HTTP Error 429|Unable to connect to proxy|ProxyError/i.test(
        message,
      );
      if (!blocked || i === proxies.length - 1) throw err;

      await cleanupDir(job.dir);
      await mkdir(job.dir, { recursive: true });
      job.progress = { percent: 0, downloadedBytes: null, totalBytes: null, speed: null, eta: null };
    }
  }

  throw lastErr;
}

async function run(job: InternalJob) {
  active += 1;
  finish(job, { status: "running" });

  try {
    await mkdir(job.dir, { recursive: true });

    let result: { path: string; filename: string; bytes: number };

    try {
      result = await attemptWithProxy(job, {
        formatId: job.formatId,
        height: job.height,
        merge: job.merge,
      });
    } catch (err) {
      const e = err as WorkerError;

      if (job.kind !== "video" || e.code !== "no_video_stream") throw err;

      if (job.formatId) {
        // An explicit stream was requested and its video track was skipped by
        // the size cap. Silently downgrading would hand back a different file
        // than the one that was clicked, so say what happened instead.
        throw new WorkerError(
          `That stream is larger than this worker's ${config.maxFilesize} limit, so the video track was skipped. Pick a lower resolution.`,
          "file_too_large",
          413,
        );
      }

      // Default selection can still land on an oversized track when sizes are
      // unknown. One retry with a deliberately cheap, cap-safe selector; if it
      // also comes back audio-only the source really is audio only.
      await cleanupDir(job.dir);
      await mkdir(job.dir, { recursive: true });
      job.progress = {
        percent: 0,
        downloadedBytes: null,
        totalBytes: null,
        speed: null,
        eta: null,
      };
      result = await attemptWithProxy(job, { formatId: null, height: 720, merge: false });
    }

    finish(job, {
      status: "completed",
      file: result,
      expiresAt: Date.now() + config.jobTtlMs,
      handle: null,
      progress: { ...job.progress, percent: 100 },
    });
  } catch (err) {
    const e = err as WorkerError;
    const cancelled = e.code === "cancelled";
    finish(job, {
      status: cancelled ? "cancelled" : "failed",
      error: cancelled ? null : { code: e.code ?? "internal", message: e.message },
      handle: null,
      expiresAt: Date.now() + 60_000,
    });
    await cleanupDir(job.dir);
  } finally {
    // Cookies exist only for the duration of the download, never after it.
    job.cookies = null;
    await rm(join(job.dir, "cookies.txt"), { force: true }).catch(() => {});
    active = Math.max(0, active - 1);
    job.handle = null;
    pump();
  }
}

function pump() {
  while (active < config.maxConcurrent && queue.length) {
    const id = queue.shift();
    if (!id) break;
    const job = jobs.get(id);
    if (!job || job.status !== "queued") continue;
    void run(job);
  }
}

export async function createJob(opts: {
  url: string;
  kind: "video" | "audio";
  formatId?: string | null;
  merge?: boolean;
  height?: number | null;
  filesize?: number | null;
  cookies?: string | null;
}) {
  const capBytes = maxFilesizeBytes();
  const knownSize = typeof opts.filesize === "number" && opts.filesize > 0 ? opts.filesize : null;

  // Reject a stream the client already knows is too big before spending any
  // bandwidth. Without this the download silently degrades to audio only.
  const budget = opts.merge ? Math.floor(capBytes * 0.92) : capBytes;
  if (opts.kind === "video" && capBytes && knownSize && knownSize > budget) {
    throw new WorkerError(
      `That stream is ${humanBytes(knownSize)} — over this worker's ${config.maxFilesize} limit. Pick a lower resolution.`,
      "file_too_large",
      413,
    );
  }

  const id = randomUUID();
  const dir = join(TMP_ROOT(), id);

  const job: InternalJob = {
    id,
    url: opts.url,
    kind: opts.kind,
    formatId: opts.formatId ?? null,
    merge: Boolean(opts.merge),
    height: opts.height ?? null,
    filesize: knownSize,
    cookies: opts.cookies?.trim() ? opts.cookies : null,
    dir,
    status: "queued",
    progress: { percent: 0, downloadedBytes: null, totalBytes: null, speed: null, eta: null },
    file: null,
    error: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    expiresAt: null,
    tokenUsed: false,
    handle: null,
  };

  jobs.set(id, job);
  queue.push(id);
  pump();
  return job;
}

export async function cancelJob(id: string) {
  const job = jobs.get(id);
  if (!job) return { ok: false as const, reason: "not_found" as const };

  if (job.status === "queued") {
    const idx = queue.indexOf(id);
    if (idx !== -1) queue.splice(idx, 1);
    finish(job, { status: "cancelled", expiresAt: Date.now() + 60_000 });
    await cleanupDir(job.dir);
    return { ok: true as const };
  }

  if (job.status === "running") {
    job.handle?.cancel();
    finish(job, { status: "cancelled", expiresAt: Date.now() + 60_000 });
    job.handle = null;
    await cleanupDir(job.dir);
    return { ok: true as const };
  }

  if (job.status === "completed") {
    await cleanupDir(job.dir);
    finish(job, { status: "cancelled", file: null, expiresAt: Date.now() });
    return { ok: true as const };
  }

  return { ok: false as const, reason: "not_cancellable" as const };
}

/** Delete finished jobs past their TTL and reap anything stuck past the timeout. */
export async function sweep() {
  const now = Date.now();
  for (const [id, job] of jobs) {
    const stale = job.expiresAt !== null && job.expiresAt < now;
    if (!stale) continue;
    if (job.handle) job.handle.cancel();
    await cleanupDir(job.dir);
    if (job.status === "completed") {
      finish(job, { status: "expired", file: null });
    }
    jobs.delete(id);
  }
}

export async function shutdown() {
  for (const job of jobs.values()) {
    job.handle?.cancel();
    await cleanupDir(job.dir);
  }
  jobs.clear();
  queue.length = 0;
}

// Background sweep + crash hygiene.
const sweeper = setInterval(() => {
  void sweep();
}, 30_000);
sweeper.unref();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    console.log(`\n  ${signal} — cleaning up jobs and temp files`);
    await shutdown();
    process.exit(0);
  });
}

process.on("unhandledRejection", (reason) => {
  console.error("[worker] unhandledRejection:", reason);
});

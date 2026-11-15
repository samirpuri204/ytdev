import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { config, assertConfigured } from "./config";
import { detectEngines, diskFreeBytes, probe } from "./engine";
import { WorkerError, assertSafeUrl, secretMatches, sanitizeFilename, verifyDownloadToken } from "./security";
import { cancelJob, consumeToken, counts, createJob, getJob, toPublic } from "./jobs";

assertConfigured();

/* ------------------------------------------------------------------ plumbing */

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
};

function send(res: ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    ...SECURITY_HEADERS,
  });
  res.end(payload);
}

function fail(res: ServerResponse, err: unknown) {
  if (err instanceof WorkerError) {
    send(res, err.status, { error: err.message, code: err.code });
    return;
  }
  console.error("[worker] unexpected:", err);
  send(res, 500, { error: "Worker internal error.", code: "internal" });
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];

    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > config.bodyLimitBytes) {
        reject(new WorkerError("Request body too large.", "bad_request", 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          reject(new WorkerError("Body must be a JSON object.", "bad_request", 400));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new WorkerError("Body is not valid JSON.", "bad_request", 400));
      }
    });
    req.on("error", () => reject(new WorkerError("Could not read request body.", "bad_request", 400)));
  });
}

/** Shared secret on every API call. The tunnel is transport, not authentication. */
function authorize(req: IncomingMessage) {
  const header = req.headers["x-worker-secret"];
  const bearer = req.headers["authorization"];
  const provided =
    typeof header === "string"
      ? header
      : typeof bearer === "string" && bearer.startsWith("Bearer ")
        ? bearer.slice(7)
        : null;

  if (!secretMatches(provided)) {
    throw new WorkerError("Unauthorized.", "unauthorized", 401);
  }
}

/* ------------------------------------------------------------------ rate limit */

const buckets = new Map<string, number[]>();

function rateLimit(key: string, limit: number, windowMs = 60_000) {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    throw new WorkerError("Too many requests.", "busy", 429);
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 2000) {
    for (const [k, v] of buckets) if (!v.length || now - v[v.length - 1] > windowMs) buckets.delete(k);
  }
}

/* ------------------------------------------------------------------ routes */

const MIME: Record<string, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  mkv: "video/x-matroska",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  opus: "audio/ogg",
  ogg: "audio/ogg",
};

async function handleHealth(res: ServerResponse) {
  const engines = await detectEngines(true);
  const free = await diskFreeBytes();

  send(res, 200, {
    status: engines.ytdlp.available ? "ok" : "degraded",
    engine: "yt-dlp",
    version: engines.ytdlp.version,
    ytdlp: { available: engines.ytdlp.available, version: engines.ytdlp.version },
    ffmpeg: engines.ffmpeg.available,
    ffmpegVersion: engines.ffmpeg.version,
    ffprobe: engines.ffprobe.available,
    diskFreeBytes: free,
    diskFree: free === null ? null : `${(free / 1024 ** 3).toFixed(1)} GB`,
    activeJobs: counts().active,
    inFlight: counts().inFlight,
    maxConcurrency: config.maxConcurrent,
    maxFilesize: config.maxFilesize,
    uptimeSec: Math.round(process.uptime()),
    time: new Date().toISOString(),
  });
}

async function handleExtract(req: IncomingMessage, res: ServerResponse) {
  const body = await readJson(req);
  const url = assertSafeUrl(body.url);
  rateLimit(`extract:${req.socket.remoteAddress ?? "unknown"}`, 60);
  const data = await probe(url);
  send(res, 200, { ok: true, data });
}

async function handleDownload(req: IncomingMessage, res: ServerResponse) {
  const body = await readJson(req);
  const url = assertSafeUrl(body.url);

  const kind = body.kind === "audio" ? "audio" : "video";
  const formatId = typeof body.formatId === "string" && body.formatId ? body.formatId : null;
  const merge = body.merge === true;
  const height = typeof body.height === "number" && body.height > 0 ? body.height : null;
  // Client-declared stream size, used to refuse an oversized pick before any
  // bytes are fetched. It is only a hint: the selector enforces the cap anyway.
  const filesize =
    typeof body.filesize === "number" && body.filesize > 0 && body.filesize < 1e12 ? body.filesize : null;

  // Format ids are extractor-controlled tokens: only [A-Za-z0-9_.-], never shell text.
  if (formatId && !/^[A-Za-z0-9_.-]{1,40}$/.test(formatId)) {
    throw new WorkerError("Invalid format id.", "bad_request", 400);
  }

  // Visitor cookies: one job, one temp file, deleted with the job. Never logged.
  const cookies =
    typeof body.cookies === "string" && body.cookies.trim()
      ? body.cookies.slice(0, 1_500_000)
      : null;

  if (counts().inFlight >= config.maxConcurrent * 4) {
    throw new WorkerError("Worker queue is full. Try again shortly.", "busy", 503);
  }

  const job = await createJob({ url: url.toString(), kind, formatId, merge, height, filesize, cookies });
  send(res, 202, { jobId: job.id, status: job.status, job: toPublic(job) });
}

async function handleFile(req: IncomingMessage, res: ServerResponse, id: string) {
  const query = new URL(req.url ?? "", "http://worker.local").searchParams;
  const exp = Number(query.get("exp"));
  const sig = query.get("sig") ?? "";

  if (!verifyDownloadToken(id, exp, sig)) {
    throw new WorkerError("This download link is invalid or has expired.", "unauthorized", 410);
  }

  const job = consumeToken(id);
  if (!job || !job.file) {
    throw new WorkerError("That file is no longer available.", "not_found", 410);
  }

  const info = await stat(job.file.path).catch(() => null);
  if (!info) throw new WorkerError("That file is no longer available.", "not_found", 410);

  const ext = job.file.filename.split(".").pop()?.toLowerCase() ?? "bin";
  const filename = sanitizeFilename(job.file.filename.replace(/\.[^.]+$/, ""), ext);

  res.writeHead(200, {
    "content-type": MIME[ext] ?? "application/octet-stream",
    "content-length": String(info.size),
    "content-disposition": `attachment; filename="${filename}"`,
    ...SECURITY_HEADERS,
  });

  const stream = createReadStream(job.file.path);
  stream.on("error", () => res.destroy());
  res.on("close", () => stream.destroy());
  stream.pipe(res);
}

const server = createServer(async (req, res) => {
  const started = Date.now();
  const method = req.method ?? "GET";
  const path = (req.url ?? "/").split("?")[0];

  try {
    // Signed file links are token-gated rather than secret-gated: the browser
    // fetches them directly and must never hold the worker secret.
    const fileMatch = path.match(/^\/files\/([A-Za-z0-9-]{1,64})$/);
    if (fileMatch && method === "GET") {
      await handleFile(req, res, fileMatch[1]);
      return;
    }

    // Unauthenticated liveness only: no version, no counters, nothing to leak.
    // Platform health checks cannot send the shared secret.
    if (path === "/live" && method === "GET") {
      send(res, 200, { ok: true });
      return;
    }

    if (path === "/health" && method === "GET") {
      authorize(req);
      await handleHealth(res);
      return;
    }

    if (path === "/extract" && method === "POST") {
      authorize(req);
      await handleExtract(req, res);
      return;
    }

    if (path === "/download" && method === "POST") {
      authorize(req);
      await handleDownload(req, res);
      return;
    }

    const jobMatch = path.match(/^\/jobs\/([A-Za-z0-9-]{1,64})$/);
    if (jobMatch) {
      authorize(req);
      const id = jobMatch[1];

      if (method === "GET") {
        const job = getJob(id);
        if (!job) throw new WorkerError("Job not found.", "not_found", 404);
        send(res, 200, { ok: true, job: toPublic(job) });
        return;
      }

      if (method === "DELETE") {
        const result = await cancelJob(id);
        if (!result.ok) {
          throw new WorkerError(
            result.reason === "not_found" ? "Job not found." : "That job cannot be cancelled.",
            result.reason === "not_found" ? "not_found" : "bad_request",
            result.reason === "not_found" ? 404 : 409,
          );
        }
        send(res, 200, { ok: true, cancelled: id });
        return;
      }
    }

    throw new WorkerError("Not found.", "not_found", 404);
  } catch (err) {
    fail(res, err);
  } finally {
    const ms = Date.now() - started;
    if (path !== "/health") console.log(`${method} ${path} ${res.statusCode} ${ms}ms`);
  }
});

server.listen(config.port, config.host, () => {
  console.log(`
  YTDEV worker
  ────────────────────────────────────────────
  listening     http://${config.host}:${config.port}
  concurrency   ${config.maxConcurrent}
  max filesize  ${config.maxFilesize}
  public origin ${config.publicBaseUrl || "(unset — signed links disabled)"}
  secret        ${config.secret ? "set" : "MISSING"}
`);
});

server.keepAliveTimeout = 65_000;
server.headersTimeout = 70_000;

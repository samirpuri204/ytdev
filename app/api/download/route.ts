import { NextResponse } from "next/server";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import {
  EngineError,
  assertSafeUrl,
  cleanupDir,
  downloadToFile,
  normalizeCookies,
  planDownload,
} from "@/lib/ytdlp";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { isYouTubeUrl } from "@/lib/platforms";
import { renderProgressPage } from "@/lib/progress-page";
import {
  WorkerCallError,
  workerConfigured,
  workerJob,
  workerStartDownload,
} from "@/lib/worker-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Public endpoint: cap concurrent engine runs per instance so a burst of large
 * requests cannot exhaust the 60s budget for everyone else.
 */
const MAX_CONCURRENT = Number(process.env.YTDEV_MAX_CONCURRENT || 3);
let active = 0;

function safeFilename(raw: string | null, ext: string) {
  const base = (raw || "ytdev-media")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
  return `${base || "ytdev-media"}.${ext}`;
}

function workerFailure(err: unknown) {
  const e = err as WorkerCallError;
  const code = e.code ?? "worker_error";
  const status =
    code === "worker_not_configured" || code === "worker_unreachable"
      ? 503
      : code === "worker_timeout"
        ? 504
        : code === "worker_unauthorized"
          ? 502
          : code === "file_too_large"
            ? 413
            : 422;

  return NextResponse.json(
    { error: e.message ?? "The extraction worker failed.", code },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * YouTube never touches this deployment's engine. The job is started on the Mac
 * and the browser immediately receives a progress page; when the worker finishes,
 * that page redirects to a short-lived signed URL on the tunnel. Large transfers
 * therefore never touch Vercel's 60s function budget at all.
 */
async function downloadViaWorker(url: URL, opts: {
  kind: "video" | "audio";
  formatId: string | null;
  merge: boolean;
  height: number | null;
  filesize: number | null;
  title: string | null;
  cookies?: string | null;
}) {
  if (!workerConfigured()) {
    return NextResponse.json(
      {
        error: "YouTube downloads are not configured on this deployment.",
        code: "worker_not_configured",
        hint: "MAC_WORKER_URL and MAC_WORKER_SECRET must be set, and the Mac worker must be running.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let jobId: string;
  try {
    const started = await workerStartDownload({
      url: url.toString(),
      kind: opts.kind,
      formatId: opts.formatId,
      merge: opts.merge,
      height: opts.height,
      filesize: opts.filesize,
      // The worker runs on a datacenter IP too, so it needs the same proof a
      // human is present. Cookies are normalised here so the worker only ever
      // sees a valid Netscape file.
      cookies: opts.cookies ? normalizeCookies(opts.cookies) : null,
    });
    jobId = started.jobId;
  } catch (err) {
    return workerFailure(err);
  }

  // A Vercel function must not hold a request open for a 300 MB transfer, so the
  // request ends here and the browser gets a page that polls and then redirects.
  return renderProgressPage({ jobId, title: opts.title });
}

type DownloadOpts = {
  rawUrl: string | null;
  kind: "video" | "audio";
  formatId: string | null;
  height: number | null;
  merge: boolean;
  filesize: number | null;
  title: string | null;
  cookies?: string | null;
};

function limited(req: Request) {
  const gate = rateLimit(`dl:${clientKey(req)}`, 12, 60_000);
  if (gate.ok) return null;
  return NextResponse.json(
    { error: "Download limit reached. Try again shortly.", code: "rate_limited" },
    { status: 429, headers: { "Retry-After": String(gate.retryIn) } },
  );
}

export async function GET(req: Request) {
  const gate = limited(req);
  if (gate) return gate;

  const params = new URL(req.url).searchParams;
  const declared = Number(params.get("filesize") || 0);
  return runDownload(
    {
      rawUrl: params.get("url"),
      kind: params.get("kind") === "audio" ? "audio" : "video",
      formatId: params.get("format"),
      height: Number(params.get("height") || 0) || null,
      merge: params.get("merge") === "1",
      filesize: Number.isFinite(declared) && declared > 0 ? declared : null,
      title: params.get("title"),
    },
    req,
  );
}

/**
 * POST exists so visitor cookies never travel in a URL, where they would land in
 * access logs. Cookies are used for this one job and discarded with its temp dir.
 */
export async function POST(req: Request) {
  const gate = limited(req);
  if (gate) return gate;

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid request body.", code: "bad_request" }, { status: 400 });
  }

  const filesize = typeof body.filesize === "number" && body.filesize > 0 ? body.filesize : null;
  return runDownload(
    {
      rawUrl: typeof body.url === "string" ? body.url : null,
      kind: body.kind === "audio" ? "audio" : "video",
      formatId: typeof body.format === "string" && body.format ? body.format : null,
      height: typeof body.height === "number" && body.height > 0 ? body.height : null,
      merge: body.merge === true,
      filesize,
      title: typeof body.title === "string" ? body.title : null,
      cookies: typeof body.cookies === "string" ? body.cookies.slice(0, 1_500_000) : null,
    },
    req,
  );
}

async function runDownload(o: DownloadOpts, req: Request) {
  if (!o.rawUrl) {
    return NextResponse.json({ error: "Missing url.", code: "bad_request" }, { status: 400 });
  }

  let url: URL;
  try {
    url = assertSafeUrl(o.rawUrl);
  } catch (err) {
    const e = err as EngineError;
    return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
  }

  const { kind, formatId, height, merge, filesize, title, cookies } = o;

  // ---- worker path is opt-in; by default Vercel extracts in-process ----
  if (isYouTubeUrl(url) && process.env.YTDEV_USE_WORKER === "1") {
    return downloadViaWorker(url, { kind, formatId, merge, height, filesize, title, cookies });
  }

  if (active >= MAX_CONCURRENT) {
    return NextResponse.json(
      { error: "The engine is busy right now. Try again in a few seconds.", code: "busy" },
      { status: 503, headers: { "Retry-After": "5" } },
    );
  }

  const plan = planDownload({ kind, formatId, height, merge });

  let file;
  active += 1;
  try {
    file = await downloadToFile(url, plan, { kind, title, cookies });
  } catch (err) {
    if (
      err instanceof EngineError &&
      isYouTubeUrl(url) &&
      workerConfigured() &&
      ["bot_check", "extract_failed", "proxy_error", "no_formats"].includes(err.code)
    ) {
      // downloadViaWorker reports infrastructure failures as a 5xx response
      // rather than throwing, so inspect the status instead of catching.
      const res = await downloadViaWorker(url, { kind, formatId, merge, height, filesize, title, cookies });
      if (res.status >= 500) {
        return NextResponse.json(
          { error: err.message, code: err.code, detail: err.detail },
          { status: err.status },
        );
      }
      return res;
    }
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message, code: err.code, detail: err.detail }, { status: err.status });
    }
    console.error("[ytdev] download failed", err);
    return NextResponse.json(
      { error: "The engine hit an unexpected error while writing the file.", code: "internal" },
      { status: 500 },
    );
  } finally {
    active = Math.max(0, active - 1);
  }

  const ext = file.filename.split(".").pop()?.toLowerCase() || plan.ext;
  const filename = safeFilename(title, ext);
  const mime =
    ext === "mp3"
      ? "audio/mpeg"
      : ext === "m4a"
        ? "audio/mp4"
        : ext === "webm"
          ? "video/webm"
          : "video/mp4";

  const nodeStream = createReadStream(file.path);
  const stream = Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>;

  const done = () => {
    nodeStream.destroy();
    cleanupDir(file!.dir);
  };
  nodeStream.on("close", done);
  nodeStream.on("error", done);

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Length": String(file.bytes),
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
      "X-Ytdev-Engine": "yt-dlp",
      "X-Ytdev-Selector": plan.selector,
    },
  });
}

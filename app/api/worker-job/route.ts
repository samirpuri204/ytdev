import { NextResponse } from "next/server";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { WorkerCallError, workerConfigured, workerJob } from "@/lib/worker-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

/**
 * Polling endpoint for the worker progress page.
 *
 * Job ids are UUIDs handed only to the browser that started the job. The worker
 * secret stays server-side; this route is the only thing the page talks to.
 */
export async function GET(req: Request) {
  const gate = rateLimit(`job:${clientKey(req)}`, 240, 60_000);
  if (!gate.ok) {
    return NextResponse.json(
      { error: "Too many status checks.", code: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(gate.retryIn) } },
    );
  }

  const id = new URL(req.url).searchParams.get("id");
  if (!id || !/^[A-Za-z0-9-]{10,64}$/.test(id)) {
    return NextResponse.json({ error: "Invalid job id.", code: "bad_request" }, { status: 400 });
  }

  if (!workerConfigured()) {
    return NextResponse.json(
      { error: "The extraction worker is not configured on this deployment.", code: "worker_not_configured" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const job = await workerJob(id);
    return NextResponse.json(
      {
        status: job.status,
        percent: job.progress.percent,
        downloadedBytes: job.progress.downloadedBytes,
        totalBytes: job.progress.totalBytes,
        speed: job.progress.speed,
        eta: job.progress.eta,
        filename: job.filename,
        bytes: job.bytes,
        downloadUrl: job.downloadUrl,
        error: job.error,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const e = err as WorkerCallError;
    const offline = e.code === "worker_unreachable" || e.code === "worker_timeout";
    return NextResponse.json(
      {
        error: offline
          ? "The worker went offline mid-transfer. Start it again on the Mac and retry."
          : e.message,
        code: e.code ?? "worker_error",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

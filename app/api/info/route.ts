import { NextResponse } from "next/server";
import { EngineError, assertSafeUrl, probe } from "@/lib/ytdlp";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { isYouTubeUrl } from "@/lib/platforms";
import { WorkerCallError, workerConfigured, workerExtract } from "@/lib/worker-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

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
          : 422;

  return NextResponse.json(
    {
      error: e.message ?? "The extraction worker failed.",
      code,
      // A worker-side extractor rejection is not a deployment fault; say so.
      hint:
        code === "worker_unreachable"
          ? "The Mac worker or its tunnel is offline. YouTube extraction is paused until it is back."
          : undefined,
    },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request) {
  const gate = rateLimit(`info:${clientKey(req)}`, 24, 60_000);
  if (!gate.ok) {
    return NextResponse.json(
      { error: "Too many lookups. Give it a minute.", code: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(gate.retryIn) } },
    );
  }

  let body: { url?: string; cookies?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Send JSON: { url }", code: "bad_request" }, { status: 400 });
  }

  if (!body?.url || typeof body.url !== "string") {
    return NextResponse.json({ error: "Missing url.", code: "bad_request" }, { status: 400 });
  }

  let url: URL;
  try {
    url = assertSafeUrl(body.url);
  } catch (err) {
    const e = err as EngineError;
    return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
  }

  // ---- YouTube: proxied pool runs in-process; otherwise the Mac worker ----
  if (isYouTubeUrl(url) && process.env.YTDEV_USE_WORKER === "1") {
    if (!workerConfigured()) {
      return NextResponse.json(
        {
          error: "YouTube extraction is not configured on this deployment.",
          code: "worker_not_configured",
          hint: "MAC_WORKER_URL and MAC_WORKER_SECRET must be set, and the Mac worker must be running.",
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    try {
      const data = await workerExtract(url.toString());
      return NextResponse.json(
        { ok: true, data, via: "mac-worker" },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (err) {
      return workerFailure(err);
    }
  }

  // ---- everything else: unchanged in-process engine ----
  try {
    // Visitor cookies, when supplied, are used for this call only.
    const cookies = typeof body.cookies === "string" ? body.cookies.slice(0, 1_500_000) : undefined;
    const data = await probe(url, cookies);
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (
      err instanceof EngineError &&
      isYouTubeUrl(url) &&
      workerConfigured() &&
      ["bot_check", "extract_failed", "proxy_error", "no_formats"].includes(err.code)
    ) {
      try {
        const data = await workerExtract(url.toString());
        return NextResponse.json(
          { ok: true, data, via: "mac-worker" },
          { headers: { "Cache-Control": "no-store" } },
        );
      } catch {
        // The worker is optional here. If it is absent or down, the useful
        // answer is the original failure (usually the bot check), not a second
        // infrastructure error that hides it.
        return NextResponse.json(
          { error: err.message, code: err.code, detail: err.detail },
          { status: err.status, headers: { "Cache-Control": "no-store" } },
        );
      }
    }
    if (err instanceof EngineError) {
      return NextResponse.json(
        { error: err.message, code: err.code, detail: err.detail },
        { status: err.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[ytdev] probe failed", err);
    return NextResponse.json(
      { error: "The engine hit an unexpected error.", code: "internal" },
      { status: 500 },
    );
  }
}

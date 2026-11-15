import { NextResponse } from "next/server";
import { engineInfo, run } from "@/lib/ytdlp";
import { workerConfigured, workerDiagnostics } from "@/lib/worker-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

let cached: { version: string; at: number } | null = null;

export async function GET() {
  const info = engineInfo();

  if (!cached || Date.now() - cached.at > 10 * 60_000) {
    const { stdout, code } = await run(info.ytdlp, ["--version"], 10_000);
    cached = {
      version: code === 0 ? stdout.trim().split("\n").pop() || "unknown" : "unavailable",
      at: Date.now(),
    };
  }

  // A reachable worker is not proof that YouTube extraction works — only that
  // the tunnel and process are up. /api/info is the real test.
  const worker = await workerDiagnostics();

  const localOk = cached.version !== "unavailable" && info.ffmpegAvailable;
  const workerOk = !worker.configured || worker.reachable;

  return NextResponse.json(
    {
      status: localOk && workerOk ? "ok" : "degraded",

      // Kept top-level: the header badge and the docs page read these.
      engine: "yt-dlp",
      version: cached.version,
      ffmpeg: info.ffmpegAvailable,
      platform: info.platform,

      proxy: info.proxy,
      cookies: info.cookies,
      maxFilesize: info.maxFilesize,

      worker: {
        configured: worker.configured,
        reachable: worker.reachable,
        engine: worker.health?.engine ?? "yt-dlp",
        version: worker.health?.version ?? null,
        ffmpeg: worker.health?.ffmpeg ?? false,
        activeJobs: worker.health?.activeJobs ?? 0,
        inFlight: worker.health?.inFlight ?? 0,
        maxConcurrency: worker.health?.maxConcurrency ?? null,
        maxFilesize: worker.health?.maxFilesize ?? null,
        diskFree: worker.health?.diskFree ?? null,
        // not_configured | worker_unreachable | worker_unauthorized | null
        error: worker.error,
      },

      checkedAt: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

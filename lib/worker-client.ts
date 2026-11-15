import type { FormatRow } from "@/lib/types";

/**
 * Server-only client for the Mac extraction worker. The URL and the shared
 * secret never reach the browser — every call is made from a Vercel function.
 */

export type WorkerHealth = {
  status: string;
  engine: string;
  version: string | null;
  ffmpeg: boolean;
  ffprobe: boolean;
  diskFreeBytes: number | null;
  diskFree: string | null;
  activeJobs: number;
  inFlight: number;
  maxConcurrency: number;
  maxFilesize: string;
  uptimeSec: number;
};

export type WorkerExtract = {
  id: string;
  title: string;
  description: string;
  thumbnail: string | null;
  duration: number | null;
  uploader: string | null;
  uploaderUrl: string | null;
  webpageUrl: string;
  extractor: string;
  viewCount: number | null;
  likeCount: number | null;
  uploadDate: string | null;
  live: boolean;
  formats: FormatRow[];
  audioFormats: FormatRow[];
  resolutions: string[];
  subtitles: string[];
};

export type WorkerJob = {
  id: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled" | "expired";
  kind: "video" | "audio";
  progress: {
    percent: number;
    downloadedBytes: number | null;
    totalBytes: number | null;
    speed: string | null;
    eta: string | null;
  };
  filename: string | null;
  bytes: number | null;
  downloadUrl: string | null;
  error: { code: string; message: string } | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
};

export type WorkerFailureCode =
  | "worker_not_configured"
  | "worker_unreachable"
  | "worker_unauthorized"
  | "worker_error"
  | "worker_timeout";

export class WorkerCallError extends Error {
  code: WorkerFailureCode | string;
  status: number;
  constructor(message: string, code: WorkerFailureCode | string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function workerConfigured() {
  return Boolean(process.env.MAC_WORKER_URL?.trim() && process.env.MAC_WORKER_SECRET?.trim());
}

function workerBase() {
  return process.env.MAC_WORKER_URL!.trim().replace(/\/$/, "");
}

async function call<T>(
  path: string,
  init: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  if (!workerConfigured()) {
    throw new WorkerCallError(
      "The extraction worker is not configured on this deployment.",
      "worker_not_configured",
      503,
    );
  }

  const timeoutMs = init.timeoutMs ?? 10_000;
  let res: Response;

  try {
    res = await fetch(`${workerBase()}${path}`, {
      method: init.method ?? "GET",
      headers: {
        "x-worker-secret": process.env.MAC_WORKER_SECRET!.trim(),
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (err) {
    const isTimeout = (err as Error).name === "TimeoutError" || (err as Error).name === "AbortError";
    throw new WorkerCallError(
      isTimeout
        ? "The extraction worker did not answer in time."
        : "The extraction worker is unreachable. The tunnel may be down.",
      isTimeout ? "worker_timeout" : "worker_unreachable",
      503,
    );
  }

  if (res.status === 401 || res.status === 403) {
    throw new WorkerCallError(
      "The extraction worker rejected this deployment's credentials.",
      "worker_unauthorized",
      502,
    );
  }

  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    /* non-JSON from a proxy or tunnel error page */
  }

  if (!res.ok) {
    const code = typeof json.code === "string" ? json.code : "worker_error";
    const message =
      typeof json.error === "string" ? json.error : `The worker returned HTTP ${res.status}.`;
    throw new WorkerCallError(message, code, res.status);
  }

  return json as T;
}

export async function workerHealth(): Promise<WorkerHealth | null> {
  try {
    return await call<WorkerHealth>("/health", { timeoutMs: 6000 });
  } catch {
    return null;
  }
}

/** Distinguishes "no answer" from "answered with a rejection" for diagnostics. */
export async function workerDiagnostics(): Promise<{
  configured: boolean;
  reachable: boolean;
  error: string | null;
  health: WorkerHealth | null;
}> {
  if (!workerConfigured()) {
    return { configured: false, reachable: false, error: "not_configured", health: null };
  }
  try {
    const health = await call<WorkerHealth>("/health", { timeoutMs: 6000 });
    return { configured: true, reachable: true, error: null, health };
  } catch (err) {
    const code = err instanceof WorkerCallError ? err.code : "worker_error";
    return { configured: true, reachable: false, error: String(code), health: null };
  }
}

export async function workerExtract(url: string): Promise<WorkerExtract> {
  const json = await call<{ data: WorkerExtract }>("/extract", {
    method: "POST",
    body: { url },
    timeoutMs: 55_000,
  });
  return json.data;
}

export async function workerStartDownload(opts: {
  url: string;
  kind: "video" | "audio";
  formatId?: string | null;
  merge?: boolean;
  height?: number | null;
  filesize?: number | null;
  /** Visitor cookies, already in Netscape format. Used for this job only. */
  cookies?: string | null;
}) {
  return call<{ jobId: string; status: string }>("/download", {
    method: "POST",
    body: opts,
    timeoutMs: 15_000,
  });
}

export async function workerJob(id: string) {
  const json = await call<{ job: WorkerJob }>(`/jobs/${encodeURIComponent(id)}`, {
    timeoutMs: 8000,
  });
  return json.job;
}

export async function workerCancel(id: string) {
  return call<{ ok: boolean }>(`/jobs/${encodeURIComponent(id)}`, {
    method: "DELETE",
    timeoutMs: 8000,
  });
}

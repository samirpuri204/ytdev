/** Wire contract shared with the Vercel API routes. Keep in sync with lib/worker-client.ts. */

export type FormatRow = {
  id: string;
  label: string;
  ext: string;
  height: number | null;
  width: number | null;
  fps: number | null;
  vcodec: string | null;
  acodec: string | null;
  filesize: number | null;
  tbr: number | null;
  note: string;
  needsMerge: boolean;
};

export type ExtractResult = {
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

export type JobState = "queued" | "running" | "completed" | "failed" | "cancelled" | "expired";

export type JobPublic = {
  id: string;
  status: JobState;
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

export type WorkerErrorCode =
  | "unauthorized"
  | "bad_request"
  | "invalid_url"
  | "blocked_host"
  | "unsupported_url"
  | "bot_check"
  | "login_required"
  | "unavailable"
  | "not_found"
  | "timeout"
  | "extract_failed"
  | "engine_missing"
  | "ffmpeg_missing"
  | "busy"
  | "too_large"
  | "cancelled"
  | "internal";

import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "./config";

export class WorkerError extends Error {
  code: string;
  status: number;
  constructor(message: string, code = "internal", status = 500) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** RFC1918 / loopback / link-local / cloud metadata. SSRF guard. */
function isBlockedHost(hostname: string) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (h === "localhost" || h === "0.0.0.0" || h === "::1" || h === "::") return true;
  if (h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "metadata.google.internal" || h === "169.254.169.254") return true;

  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  // IPv6 unique-local + link-local
  if (/^f[cd][0-9a-f]{2}:/i.test(h) || /^fe80:/i.test(h)) return true;

  // Bare host with no dot that is not an IPv4 literal — almost always internal.
  if (!h.includes(".") && !h.includes(":")) return true;

  return false;
}

export function assertSafeUrl(raw: unknown): URL {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new WorkerError("A url is required.", "bad_request", 400);
  }
  if (raw.length > 2048) {
    throw new WorkerError("That URL is too long.", "invalid_url", 400);
  }

  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new WorkerError("That does not look like a URL.", "invalid_url", 400);
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WorkerError("Only http and https links are supported.", "invalid_url", 400);
  }
  if (url.username || url.password) {
    throw new WorkerError("Credentials in the URL are not accepted.", "invalid_url", 400);
  }
  if (isBlockedHost(url.hostname)) {
    throw new WorkerError("Private and local network addresses are not allowed.", "blocked_host", 400);
  }

  return url;
}

/** Strip directory traversal, control chars and reserved characters. */
export function sanitizeFilename(input: string | null, ext: string) {
  const base = (input || "ytdev-media")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 90);
  const safeExt = ext.replace(/[^a-z0-9]/gi, "").slice(0, 5) || "bin";
  return `${base || "ytdev-media"}.${safeExt}`;
}

/** Constant-time secret comparison that does not leak length through timing. */
export function secretMatches(provided: string | null | undefined) {
  if (!provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(config.secret, "utf8");
  if (a.length !== b.length) {
    // Compare against itself to keep the cost roughly constant.
    timingSafeEqual(b, b);
    return false;
  }
  return timingSafeEqual(a, b);
}

/** Short-lived, single-use download links. Scoped to one job id. */
export function signDownloadToken(jobId: string, expiresAtSec: number) {
  return createHmac("sha256", config.secret)
    .update(`${jobId}:${expiresAtSec}`)
    .digest("base64url")
    .slice(0, 43);
}

export function verifyDownloadToken(jobId: string, expiresAtSec: number, token: string) {
  if (!Number.isFinite(expiresAtSec) || expiresAtSec * 1000 < Date.now()) return false;
  const expected = signDownloadToken(jobId, expiresAtSec);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

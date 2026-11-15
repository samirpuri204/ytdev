# YTDEV Mac worker

Runs `yt-dlp` on a residential Mac and exposes it to the Vercel deployment over HTTPS. The public site keeps its
UI and its in-process engine for every other platform; only YouTube is routed here, because YouTube refuses
Vercel's datacenter IPs before the extractor ever sees a format list.

```
browser ──► ytdev-three.vercel.app  (Next.js routes, rate limits, validation)
                │
                ├── YouTube ─────► https://<tunnel>/extract  ─┐
                │                  https://<tunnel>/download ─┤──► yt-dlp (Mac)
                │                  ◄── 302 signed file URL ───┘    ffmpeg
                │                        │
                │                        └── browser downloads directly from the tunnel
                │
                └── everything else ──► local yt-dlp on the function (unchanged)
```

Two properties this design buys:

- **No 60-second ceiling on YouTube files.** Vercel answers with a `302` to a short-lived signed URL, so the
  bytes travel Mac → user instead of Mac → Vercel → user.
- **No proxy, no cookie jar, no paid API.** Requests leave from your own ISP.

---

## 1. Prerequisites

| Need | Install |
| --- | --- |
| Node 20+ | `brew install node` |
| yt-dlp | `brew install yt-dlp` |
| ffmpeg (merging) | `brew install ffmpeg` |
| cloudflared (tunnel) | `brew install cloudflared` |
| PM2 (optional) | `npm i -g pm2` |

## 2. Install

```bash
cd mac-worker
./install.sh
```

The script checks the toolchain, builds TypeScript to `dist/`, then writes `.env` with a freshly generated
`WORKER_SECRET` and prints it once. Copy that value — you need it in Vercel.

## 3. Tunnel

### Temporary (testing)

```bash
./start.sh --tunnel
```

Prints a `https://<random>.trycloudflare.com` URL. Paste it as `PUBLIC_BASE_URL` in `.env`, restart without
`--tunnel`, and you are done. These URLs change on every restart — fine for a test, wrong for production.

### Named (production)

```bash
cloudflared tunnel login
cloudflared tunnel create ytdev-worker
cp cloudflared/config.yml.example cloudflared/config.yml
# edit config.yml: replace <TUNNEL-UUID> and worker.example.com
cloudflared tunnel route dns ytdev-worker worker.example.com
./start.sh --named-tunnel
```

Set `PUBLIC_BASE_URL=https://worker.example.com` in `.env`. The `ingress` block keeps 300s keep-alives so long
video transfers are not cut at Cloudflare's default 90s.

## 4. Vercel environment

Project → Settings → Environment Variables (Production), or:

```bash
vercel env add MAC_WORKER_URL production       # https://worker.example.com  (no trailing slash)
vercel env add MAC_WORKER_SECRET production    # the WORKER_SECRET from .env
vercel env add MAC_WORKER_WAIT_MS production   # optional, default 45000
```

Then redeploy — environment changes only apply to a new deployment.

**Do not deploy without reviewing the diff.** Nothing in this work has been pushed to Vercel.

## 5. Start / stop

```bash
./start.sh              # nohup, writes .pid
./start.sh --pm2        # under PM2 if installed
./stop.sh               # stops worker, tunnel, clears temp files
./health-check.sh       # local + public probe, and a 401 self-test
```

For reboot survival: `pm2 start ecosystem.config.cjs && pm2 save && pm2 startup`. macOS will ask for permission
to run at login; a stopped Mac means no YouTube extraction, which is expected.

## 6. API

All routes except `/files/*` require `x-worker-secret` (or `Authorization: Bearer`).

| Route | Purpose |
| --- | --- |
| `GET /health` | status, yt-dlp + ffmpeg versions, disk free, active jobs, max concurrency |
| `POST /extract` | `{ url }` → metadata, formats, audio formats, resolutions |
| `POST /download` | `{ url, kind, formatId?, merge?, height? }` → `202 { jobId }` |
| `GET /jobs/:id` | status, percent, speed, ETA, filename, signed `downloadUrl` |
| `DELETE /jobs/:id` | cancel + delete that job's temp files |
| `GET /files/:id?exp&sig` | HMAC-signed, single-use file transfer |

## 7. Security model

- **Loopback only.** `HOST` must be `127.0.0.1`; the process refuses to boot otherwise. Port 8787 is never
  published.
- **Shared secret on every API call.** The tunnel provides transport, not authentication.
- **Signed, single-use file links.** The browser gets a `302` to an HMAC URL scoped to one job with a TTL. The
  worker secret never reaches the client.
- **No shell.** Every execution uses `spawn`/`execFile` with argument arrays. Format ids are validated against
  `^[A-Za-z0-9_.-]{1,40}$` before they reach an argument.
- **SSRF guard.** Private ranges, loopback, CGNAT, link-local, `169.254.169.254`, `.internal`, `.local` and
  credential-bearing URLs are rejected before the engine runs.
- **No path leakage.** Job payloads expose a filename only; absolute paths stay server-side.
- **Bounded input.** 64 KB request bodies, 2 KB URLs, per-IP rate limiting, job TTL sweeper, download timeout,
  `--max-filesize`, one concurrent download.

## 8. Tuning for an 8 GB M3

| Knob | Default | Effect |
| --- | --- | --- |
| `MAX_CONCURRENT` | 1 | one mux at a time; raise to 2 only after watching memory |
| `MAX_FILESIZE` | 300M | refuses oversized downloads before writing them |
| `JOB_TTL_MS` | 10 min | completed files are deleted after this |
| `DOWNLOAD_TIMEOUT_MS` | 30 min | kills a stuck job |
| `-N 4` | fixed | fragment concurrency inside a single download |

Files are written to `${TMPDIR}/ytdev-worker/<jobId>/` and removed on completion TTL, cancel, failure, or
`SIGINT`/`SIGTERM`. No file is ever loaded into Node's heap — ffmpeg writes to disk and the worker only streams
the finished file.

## 9. Tests

```bash
npm run build && node tests/run.mjs
```

Starts a real worker on port 8790 against the real binaries and checks: auth rejection (missing + wrong secret),
health fields, malformed URL, non-http scheme, four SSRF targets, malformed JSON, 404, YouTube metadata and
formats, a non-YouTube platform, invalid format id, a real YouTube download served over the signed URL,
single-use enforcement, progress reporting on a large file, cancellation, and temp cleanup.

Last run on this machine: **16/16 passed**, YouTube reported 5 video formats and resolutions `240p, 144p`.

A green health check is **not** proof YouTube works — only `/extract` against a real URL is.

## 10. Known limitations

- One download at a time; a second request queues.
- Vercel waits 45s for the worker, then returns `504 worker_slow`. Large files need a retry (the worker cancels
  the abandoned job so the slot frees up).
- No resume, no HLS segmentation, no partial-file reuse.
- The Mac must stay awake and online. Sleep or a dropped tunnel returns `503 worker_unreachable` — by design,
  the site never silently falls back to a Vercel YouTube attempt.
- YouTube can still bot-check a residential IP under heavy use; the worker surfaces `bot_check` rather than
  pretending.
- `trycloudflare.com` URLs rotate on restart; production needs the named tunnel.

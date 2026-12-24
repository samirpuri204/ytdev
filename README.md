# YTDEV

A browser front end for [yt-dlp](https://github.com/yt-dlp/yt-dlp) — the extractor behind a large share of the
downloaders you have already used. YTDEV does not re-implement any extraction logic. It drives the real engine,
exposes the stream list the source actually serves, and hands you a correct file.

Live: **https://ytdev-three.vercel.app**

---

## Why this exists

Most "video downloader" sites are thin scrapers that break weekly, bury the result behind three ad walls, or hand
you a mislabelled container. This one takes the opposite route: one open-source engine, an honest interface, no
watermark, no account, no stored copy.

## Stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 15 (App Router, React 19, TypeScript) |
| Styling | Tailwind CSS v4 with a custom `@theme` token layer |
| Motion | Motion (Framer) for scroll-linked choreography, Lenis for smooth scroll, CSS for the rest |
| Type | Bricolage Grotesque (display), Instrument Sans (body), JetBrains Mono (labels) |
| Engine | `yt-dlp` standalone binary, vendored per platform by `scripts/fetch-binaries.mjs` |
| Post-processing | `ffmpeg` (optional but recommended — required to merge separate video/audio streams) |
| Deploy | Vercel (Node runtime, streaming responses) |

No database. No auth. No object storage.

## Local development

```bash
npm install
npm run fetch:binaries   # vendors yt-dlp for this platform into ./bin
npm run dev
```

`http://localhost:3000`

If `yt-dlp` is already on your PATH, `./bin` is optional — the resolver falls back to PATH.

## Environment variables

All optional.

| Variable | Purpose |
| --- | --- |
| `YTDLP_PATH` | Absolute path to a `yt-dlp` binary |
| `FFMPEG_PATH` | Absolute path to an `ffmpeg` binary |
| `YTDLP_COOKIES` | Base64 of a Netscape `cookies.txt`. Required for sites that gate datacenter IPs (YouTube often does) |
| `YTDLP_PROXY` | Route the engine through an HTTP/SOCKS proxy — the other fix for IP-gated sites |
| `YTDLP_EXTRACTOR_ARGS` | Extra extractor arguments, e.g. `youtube:player_client=tv,android_vr` |
| `YTDEV_DOWNLOAD_TIMEOUT_MS` | Per-download ceiling, default `52000` (stays under Vercel's 60s function limit) |

## Architecture: Mac worker for YouTube

YouTube is the one platform that refuses this deployment's datacenter IPs, so it is routed to a self-hosted
worker on a residential Mac instead of a proxy or cookie jar:

| Platform | Where extraction runs |
| --- | --- |
| YouTube (`youtube.com`, `youtu.be`, `music.youtube.com`, regional domains) | Mac worker over Cloudflare Tunnel |
| Everything else | In-process yt-dlp on the Vercel function (unchanged) |

`/api/download` returns a `302` to a short-lived signed URL on the worker, so video bytes never pass through a
60-second Vercel function. Worker unreachable → `503 worker_unreachable`, never a silent local fallback.

Setup, tunnel configuration, security model and tests: [`mac-worker/README.md`](mac-worker/README.md).

## Product decision: no cookies on a public deployment

YTDEV is meant to be used by strangers, so it ships **account-free**. Storing one person's cookie jar on a public
endpoint authenticates every visitor as that person and puts the account at risk; the only correct fix for a
public site is an operator-side proxy, which costs money per GB. Until one is configured, YouTube is expected to
refuse this deployment while the rest of the engine works normally.

Public-endpoint guards that are on by default:

| Guard | Value | Why |
| --- | --- | --- |
| `YTDEV_MAX_FILESIZE` → `--max-filesize` | `300M` | stops a feature film streaming through a 60s function |
| `YTDEV_MAX_CONCURRENT` | `3` per instance | one burst of large pulls cannot starve everyone else |
| rate limit | 24 lookups + 12 downloads / min / IP | abuse damping |

## Unblocking YouTube (and other IP-gated sites)

YouTube answers requests from cloud IPs with *"Sign in to confirm you're not a bot"* before yt-dlp ever receives a
format list, so no selector or `player_client` override gets past it. This deployment runs its functions in
`sin1` (Singapore); the block follows the IP, not the region.

Two ways out, with very different risk profiles:

**1. Cookie jar — fine for personal or private use**

```bash
# export cookies.txt for youtube.com with a "Get cookies.txt LOCALLY" style extension,
# while signed in, then:
node scripts/set-cookies.mjs ~/Downloads/cookies.txt
vercel deploy --prod --yes
```

`set-cookies.mjs` validates the Netscape format, base64-encodes it, replaces any existing value, and never prints
the cookie. Preview with `--dry-run` first.

> On a **public** site these are your account's cookies: every visitor downloads as you, and Google can flag the
> account. Use this for a private instance, not for a product you hand to strangers.

**2. Proxy — the right answer for a public site**

```bash
printf 'http://user:pass@host:port' | vercel env add YTDLP_PROXY production
vercel deploy --prod --yes
```

A residential or ISP proxy keeps your account out of the request path entirely.

## How a download actually works

1. `POST /api/info` runs `yt-dlp -J` and normalises the format list.
2. `GET /api/download` runs `yt-dlp` into the function's ephemeral disk, muxes or extracts with ffmpeg, then
   streams the finished file back with a real `Content-Length`, and deletes it.

**Why the temp-file pass instead of piping stdout?** yt-dlp always muxes to MPEG-TS when the output is a pipe
(`-o -`), and refuses to pipe audio extraction at all. Piping looks like the elegant answer and produces a file
that most players will not open. Writing to ephemeral disk produces an actual `.mp4` / `.mp3`, at the cost of
waiting for the mux before the transfer starts.

## API

| Endpoint | Description |
| --- | --- |
| `POST /api/info` | `{ url }` → metadata + `formats[]` + `audioFormats[]` |
| `GET /api/download` | `?url=&kind=video\|audio&format=&height=&title=` → attachment stream |
| `GET /api/health` | Engine version, ffmpeg availability, platform |

Full reference: `/docs`.

## Deploy

```bash
vercel --prod
```

`prebuild` vendors the Linux `yt-dlp` binary during the Vercel build. `next.config.ts` traces `./bin/**` and
`ffmpeg-static` into the API function bundles, and `lib/ytdlp.ts` copies the binary into `/tmp` at runtime when
the platform strips the executable bit (Vercel mounts the task directory read-only).

Known ceilings, stated plainly:

- 60s per invocation → very large files at high resolution will time out. This is a platform limit, not a bug.
- Datacenter IPs get bot-checked by some sites. Supply `YTDLP_COOKIES` to clear it.
- In-memory rate limiting is per instance: 24 lookups/min and 12 downloads/min per IP.

## Design system

| Token | Value |
| --- | --- |
| `--color-void` | `#07070a` |
| `--color-ink` | `#edeae3` |
| `--color-acid` | `#c7ff2e` |
| `--color-flame` | `#ff3d00` |
| `--color-line` | `rgba(237,234,227,0.14)` |

Post-brutalist kinetic: hairlines instead of shadows, oversized display type at `-0.045em`, one acid accent,
grain overlay, magnetic buttons, a blend-mode cursor, and scroll-linked reveals. All motion respects
`prefers-reduced-motion`.

## Related

[MediaForge](https://www.mediaforge.bond) — the same idea as a self-hostable web studio: 17 platforms including
Instagram Reels and Facebook video, FFmpeg conversions, and an open-source worker.

## Legal

YTDEV hosts no media and keeps no copies after a transfer. It is a thin interface over an open-source engine.
Download only what you have the rights to, and respect each platform's terms.

---

Built by [Samir Puri](https://samirpuri.com.np) — full-stack developer, Nepal.

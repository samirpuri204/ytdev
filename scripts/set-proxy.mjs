#!/usr/bin/env node
/**
 * Sets YTDLP_PROXY on Vercel and tells you how to confirm it took effect.
 *
 *   node scripts/set-proxy.mjs http://user:pass@host:port
 *   node scripts/set-proxy.mjs --verify
 *
 * Why a proxy and not cookies: on a public site a cookie jar authenticates
 * every visitor as one person. A proxy keeps your account out of the request.
 *
 * Proxy type matters. Datacenter and public free proxies are already blocked by
 * YouTube — you need residential or static ISP egress.
 */
const [, , value, ...flags] = process.argv;
const target = flags.find((f) => ["production", "preview", "development"].includes(f)) ?? "production";
const SITE = process.env.YTDEV_SITE || "https://ytdev-three.vercel.app";

function fail(msg) {
  console.error(`\n  ✖ ${msg}\n`);
  process.exit(1);
}

if (value === "--verify") {
  const res = await fetch(`${SITE}/api/health`, { cache: "no-store" });
  if (!res.ok) fail(`health check returned HTTP ${res.status}`);
  const data = await res.json();
  console.log(`
  site            ${SITE}
  engine          ${data.engine} ${data.version}   ffmpeg:${data.ffmpeg}
  proxy           ${data.proxy ? "✓ configured" : "✗ none — YouTube will bot-check"}
  cookie jar      ${data.cookies ? "✓ configured" : "✗ none"}
  max filesize    ${data.maxFilesize}
`);
  process.exit(data.proxy ? 0 : 1);
}

if (!value) {
  fail(
    "Pass a proxy URL, e.g.\n\n    node scripts/set-proxy.mjs http://user:pass@host:8080\n\n" +
      "  Any of: http://, https://, socks5://, socks5h://\n" +
      "  Remember: residential or static ISP only — datacenter egress is already blocked.",
  );
}

let parsed;
try {
  parsed = new URL(value);
} catch {
  fail("That is not a valid URL.");
}

if (!["http:", "https:", "socks5:", "socks5h:"].includes(parsed.protocol)) {
  fail(`Unsupported scheme ${parsed.protocol} — use http, https, socks5 or socks5h.`);
}

const redacted = `${parsed.protocol}//${parsed.username ? "***:***@" : ""}${parsed.host}`;

console.log(`
  proxy           ${redacted}
  target          YTDLP_PROXY → ${target}
`);

if (flags.includes("--dry-run")) {
  console.log("  dry run — nothing sent to Vercel.\n");
  process.exit(0);
}

const { spawnSync } = await import("node:child_process");

spawnSync("vercel", ["env", "rm", "YTDLP_PROXY", target, "--yes"], { stdio: "ignore" });

const add = spawnSync("vercel", ["env", "add", "YTDLP_PROXY", target], {
  input: value,
  encoding: "utf8",
});

if (add.status !== 0) {
  fail(`vercel env add failed:\n${(add.stderr || add.stdout || "no output").trim()}`);
}

console.log(`  ✓ YTDLP_PROXY set for ${target}.

    Activate it, then prove it:

      vercel deploy --prod --yes
      node scripts/set-proxy.mjs --verify
`);

/**
 * The page a YouTube download opens into.
 *
 * A Vercel function cannot hold a request open for a 300 MB transfer, so the
 * request ends the moment the job exists. This page polls the worker and then
 * hands the browser the signed URL. No framework, no bundle — it has to render
 * while the Mac is busy.
 */

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderProgressPage(opts: { jobId: string; title?: string | null }) {
  const jobId = escapeHtml(opts.jobId);
  const title = escapeHtml((opts.title || "your file").slice(0, 120));

  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Ripping — YTDEV</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center;
    background: #07070a; color: #edeae3; padding: 24px;
    font: 400 15px/1.6 "Instrument Sans", ui-sans-serif, system-ui, -apple-system, sans-serif;
  }
  .wrap { width: 100%; max-width: 560px; }
  .top { display: flex; align-items: center; gap: 10px; margin-bottom: 40px; }
  .mark { width: 26px; height: 26px; background: #c7ff2e; color: #07070a; display: grid; place-items: center; }
  .word { font-weight: 800; letter-spacing: -0.05em; font-size: 20px; text-transform: uppercase; }
  .label { font-family: ui-monospace, "JetBrains Mono", monospace; font-size: 10px;
           letter-spacing: .18em; text-transform: uppercase; color: #8b8b84; }
  h1 { font-size: 22px; line-height: 1.25; margin: 0 0 6px; font-weight: 600; letter-spacing: -0.02em; }
  .sub { color: #8b8b84; font-size: 13px; margin: 0 0 28px; }
  .bar { height: 3px; background: rgba(237,234,227,.14); overflow: hidden; }
  .fill { height: 100%; width: 0%; background: #c7ff2e; transition: width .4s ease; }
  .fill.indet { width: 35%; animation: slide 1.4s ease-in-out infinite; }
  @keyframes slide { 0%{margin-left:-35%} 100%{margin-left:100%} }
  .stats { display: flex; justify-content: space-between; margin-top: 12px; }
  .stats span { font-family: ui-monospace, monospace; font-size: 11px; color: #8b8b84; font-variant-numeric: tabular-nums; }
  .msg { margin-top: 28px; font-size: 13px; color: #8b8b84; }
  .msg.bad { color: #ff3d00; }
  .row { display: flex; gap: 10px; margin-top: 24px; }
  button, a.btn {
    font-family: ui-monospace, monospace; font-size: 10px; letter-spacing: .16em;
    text-transform: uppercase; padding: 12px 18px; border: 1px solid rgba(237,234,227,.14);
    background: none; color: #edeae3; cursor: pointer; text-decoration: none; display: inline-block;
  }
  button:hover, a.btn:hover { border-color: #c7ff2e; color: #c7ff2e; }
  .hidden { display: none; }
</style>
</head><body>
<div class="wrap">
  <div class="top">
    <span class="mark"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3v12m0 0 5-5m-5 5-5-5M4 20h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"/></svg></span>
    <span class="word">YTDEV</span>
  </div>

  <p class="label" id="phase">ripping on the worker</p>
  <h1 id="title">${title}</h1>
  <p class="sub" id="sub">The engine is fetching this on the worker — this tab will hand you the file when ready.</p>

  <div class="bar"><div class="fill indet" id="fill"></div></div>
  <div class="stats">
    <span id="bytes">starting…</span>
    <span id="speed"></span>
  </div>

  <p class="msg" id="msg"></p>

  <div class="row hidden" id="row">
    <a class="btn" id="retry" href="/">back to ytdev</a>
  </div>
</div>

<script>
(function () {
  var id = ${JSON.stringify(jobId)};
  var started = Date.now();
  var done = false;

  var el = function (n) { return document.getElementById(n); };
  var fill = el("fill"), bytes = el("bytes"), speed = el("speed"),
      phase = el("phase"), msg = el("msg"), sub = el("sub"), row = el("row");

  function human(b) {
    if (!b || b <= 0) return "0 B";
    var u = ["B", "KB", "MB", "GB"], i = 0, v = b;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (v >= 100 ? Math.round(v) : v.toFixed(1)) + " " + u[i];
  }

  function stop(text, bad) {
    if (/not a bot|Sign in to confirm/i.test(text)) {
      text = "YouTube asked the worker for a human check. Go back, open \u201cuse my cookies\u201d, and retry \u2014 the worker accepts the same cookie file.";
    }
    done = true;
    fill.className = "fill";
    fill.style.width = bad ? "0%" : "100%";
    phase.textContent = bad ? "stopped" : "ready";
    msg.textContent = text;
    msg.className = "msg" + (bad ? " bad" : "");
    sub.style.display = "none";
    row.className = "row";
  }

  function poll() {
    if (done) return;
    fetch("/api/worker-job?id=" + encodeURIComponent(id), { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.error && !j.status) { stop(j.error, true); return; }

        var p = j.progress || {};
        if (j.totalBytes && p.percent) {
          fill.className = "fill";
          fill.style.width = Math.max(2, Math.min(100, p.percent)) + "%";
          bytes.textContent = p.percent.toFixed(1) + "% · " + human(p.downloadedBytes) + " / " + human(j.totalBytes);
        } else {
          fill.className = "fill indet";
          bytes.textContent = p.downloadedBytes ? human(p.downloadedBytes) + " fetched" : "starting…";
        }
        speed.textContent = p.speed ? p.speed + (p.eta ? " · " + p.eta : "") : "";

        if (j.status === "completed") {
          if (!j.downloadUrl) { stop("The worker finished but issued no download link.", true); return; }
          stop("Transferring the file…", false);
          phase.textContent = "downloading";
          window.location.replace(j.downloadUrl);
          return;
        }
        if (j.status === "failed") { stop(j.error && j.error.message ? j.error.message : "The engine could not finish that file.", true); return; }
        if (j.status === "cancelled") { stop("That job was cancelled.", true); return; }
        if (j.status === "expired") { stop("That job expired before it finished.", true); return; }

        if (Date.now() - started > 20 * 60 * 1000) { stop("This is taking unusually long. Try a smaller file.", true); return; }
        setTimeout(poll, 1500);
      })
      .catch(function () { setTimeout(poll, 3000); });
  }

  poll();
})();
</script>
</body></html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
    },
  });
}

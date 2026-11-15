// Reads the YouTube cookie jar from the browser and formats it as the Netscape
// cookie file yt-dlp expects. Nothing leaves the machine until the popup asks
// for it, and the value is never written to extension storage.

const SITE = "https://ytdev-three.vercel.app";

function toNetscape(cookies) {
  const lines = ["# Netscape HTTP Cookie File"];
  for (const c of cookies) {
    const domain = c.domain.startsWith(".") ? c.domain : c.domain;
    const includeSub = domain.startsWith(".") ? "TRUE" : "FALSE";
    const expiry = c.expirationDate ? Math.floor(c.expirationDate) : 0;
    const value = String(c.value ?? "").replace(/[\r\n\t]/g, "");
    lines.push(
      [domain, includeSub, c.path || "/", c.secure ? "TRUE" : "FALSE", expiry, c.name, value].join("\t"),
    );
  }
  return `${lines.join("\n")}\n`;
}

async function readYoutubeCookies() {
  const cookies = await chrome.cookies.getAll({ domain: "youtube.com" });
  const usable = cookies.filter((c) => c.name && c.value !== undefined);
  if (!usable.length) {
    return { ok: false, error: "No YouTube cookies found. Sign in to youtube.com in this browser first." };
  }
  const names = new Set(usable.map((c) => c.name));
  if (!names.has("SID") && !names.has("__Secure-1PSID") && !names.has("__Secure-3PSID")) {
    return {
      ok: false,
      error: "This browser has YouTube cookies but no signed-in session. Log in to youtube.com and try again.",
    };
  }
  return { ok: true, text: toNetscape(usable), count: usable.length };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "ytdev:getCookies") {
    readYoutubeCookies().then(sendResponse);
    return true; // keep the channel open for the async reply
  }
  if (message?.type === "ytdev:openSite") {
    chrome.tabs.create({ url: SITE });
    return false;
  }
  return false;
});

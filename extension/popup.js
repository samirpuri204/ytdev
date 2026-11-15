const SITE = "https://ytdev-three.vercel.app";
const statusEl = document.getElementById("status");

function say(text, kind) {
  statusEl.textContent = text;
  statusEl.className = kind || "";
}

async function getCookies() {
  const res = await chrome.runtime.sendMessage({ type: "ytdev:getCookies" });
  if (!res?.ok) {
    say(res?.error || "Could not read cookies.", "err");
    return null;
  }
  return res;
}

document.getElementById("send").addEventListener("click", async () => {
  say("reading youtube cookies…");
  const res = await getCookies();
  if (!res) return;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const onSite = tab?.url?.startsWith(SITE);

  if (!onSite) {
    // No open tab to fill: hand the user a copy plus the page to paste into.
    await navigator.clipboard.writeText(res.text);
    say(`${res.count} cookies copied.\nOpening ytdev — paste into the cookie field.`, "ok");
    chrome.tabs.create({ url: SITE });
    return;
  }

  try {
    await chrome.tabs.sendMessage(tab.id, { type: "ytdev:fill", cookies: res.text });
    say(`${res.count} cookies pasted.\nPress "unlock download".`, "ok");
    setTimeout(() => window.close(), 1200);
  } catch {
    await navigator.clipboard.writeText(res.text);
    say(`${res.count} cookies copied instead.\nPaste them into the field.`, "ok");
  }
});

document.getElementById("copy").addEventListener("click", async () => {
  const res = await getCookies();
  if (!res) return;
  await navigator.clipboard.writeText(res.text);
  say(`${res.count} cookies copied to clipboard.`, "ok");
});

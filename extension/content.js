// Fills the YTDEV cookie field in place. The field only exists after the
// "use my cookies" toggle is opened, so we click it first when needed.

function findToggle() {
  return [...document.querySelectorAll("button")].find((b) =>
    /use my cookies|hide cookies/i.test(b.textContent || ""),
  );
}

function findField() {
  return (
    document.querySelector("#yt-cookies") ||
    document.querySelector("textarea[placeholder*='SID']") ||
    [...document.querySelectorAll("textarea")].find((t) => /cookie/i.test(t.getAttribute("aria-label") || ""))
  );
}

// React tracks its own value, so a plain assignment is ignored. Go through the
// prototype setter and fire the event React listens for.
function setNativeValue(el, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
  setter.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function toast(text) {
  const el = document.createElement("div");
  el.textContent = text;
  el.style.cssText =
    "position:fixed;z-index:2147483647;left:50%;bottom:28px;transform:translateX(-50%);" +
    "background:#c6f24e;color:#0a0a0a;font:600 12px/1.4 ui-monospace,SFMono-Regular,monospace;" +
    "letter-spacing:.08em;text-transform:uppercase;padding:10px 16px;border-radius:2px";
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "ytdev:fill") return false;

  let field = findField();
  if (!field) {
    const toggle = findToggle();
    if (toggle) {
      toggle.click();
      window.setTimeout(() => fill(message.cookies, sendResponse), 120);
      return true;
    }
    sendResponse({ ok: false, error: "Cookie field not found — open a link first, then retry." });
    return false;
  }

  fill(message.cookies, sendResponse);
  return true;
});

function fill(cookies, sendResponse) {
  const field = findField();
  if (!field) {
    sendResponse({ ok: false, error: "Cookie field not found." });
    return;
  }
  setNativeValue(field, cookies);
  field.focus();
  field.scrollIntoView({ block: "center", behavior: "smooth" });
  toast("cookies pasted — press unlock download");
  sendResponse({ ok: true });
}

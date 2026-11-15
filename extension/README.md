# YTDEV Cookie Bridge

A small Chrome extension that hands your **already signed-in** YouTube session to the
YTDEV downloader, so a download can pass YouTube's "confirm you're not a bot" check.

It exists because a website cannot read `youtube.com` cookies — same-origin policy
forbids it — and Google's sign-in page cannot be embedded in an iframe. The browser
extension is the only place that can read its own cookie jar.

## Install (one time, ~1 minute)

1. Download and unzip `ytdev-cookie-bridge.zip`.
2. Open `chrome://extensions` in Chrome (or `edge://extensions`, `brave://extensions`).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the unzipped `extension` folder.
5. Pin the extension so the icon stays in the toolbar.

## Use

1. Be signed in to `youtube.com` in that browser.
2. Open `https://ytdev-three.vercel.app`, paste your video link.
3. If you see **human check required**, click **use my cookies**.
4. Click the extension icon → **Send cookies to ytdev**.
   The cookie field fills automatically; press **unlock download**.

If the site isn't open in a tab, the popup copies the cookies to the clipboard and
opens the site for you — paste into the field manually.

## What it does and does not do

- Reads cookies only for the `youtube.com` domain, only when you click the button.
- Sends them directly to the YTDEV page in your browser, over HTTPS, in the request
  body of that one download.
- Writes **nothing** to extension storage, sync, or any third-party server.
- Refuses to send anything if the browser has no signed-in session (`SID` /
  `__Secure-*PSID` missing), instead of sending a useless jar.

## Security

These cookies are a live session for your Google account, not a password: anyone
holding them is signed in as you until you sign out everywhere.

- Prefer an account you don't care about.
- When finished, sign out of all devices at `myaccount.google.com/security`, which
  invalidates the cookies you exported.
- The extension stores none of it; the YTDEV server keeps them only for the duration
  of one download and writes them to a mode-0600 temp file it deletes afterwards.

## If it stops working

Cookies expire, and Google rotates them. Click the extension button again to send a
fresh copy — there is nothing to reinstall.

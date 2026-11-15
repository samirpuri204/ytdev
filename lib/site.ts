/** Single source of truth for the public URL, overridable per deployment. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://ytdev-three.vercel.app").replace(/\/$/, "");

/** Bump together with cli/pyproject.toml — the wheel URL is built from it. */
export const CLI_VERSION = "1.3.1";

export const CLI_WHEEL = `${SITE_URL}/ytdev-${CLI_VERSION}-py3-none-any.whl`;
export const CLI_INSTALL = `curl -fsSL ${SITE_URL}/install.sh | sh`;
export const CLI_PIPX = `pipx install ${CLI_WHEEL}`;

/** Grouped for the site; `ytdev --platforms` prints the exact count on your machine. */
export const PLATFORM_GROUPS: Array<{ kind: string; sites: string[] }> = [
  { kind: "video", sites: ["youtube", "vimeo", "dailymotion", "twitch", "rumble", "odysee", "streamable", "bitchute"] },
  { kind: "social", sites: ["instagram", "tiktok", "x / twitter", "reddit", "facebook", "threads", "snapchat", "pinterest"] },
  { kind: "audio", sites: ["soundcloud", "bandcamp", "mixcloud", "archive.org", "audiomack", "radiojavan"] },
  { kind: "live", sites: ["youtube live", "twitch", "kick", "nicolive"] },
  { kind: "regional", sites: ["bilibili", "weibo", "youku", "naver", "vk", "rutube"] },
];

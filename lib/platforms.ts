/**
 * Which extractor runs where.
 *
 * YouTube is the only family routed to the Mac worker: it is the one that
 * refuses Vercel's datacenter IPs. Everything else keeps the in-process engine
 * so existing behaviour is untouched.
 */
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
  "www.youtu.be",
]);

export function isYouTubeUrl(url: URL) {
  const host = url.hostname.toLowerCase();
  if (YOUTUBE_HOSTS.has(host)) return true;
  // Regional domains such as youtube.co.uk / youtube.de
  return /^(www\.|m\.|music\.)?youtube\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host);
}

export function platformOf(url: URL): "youtube" | "local" {
  return isYouTubeUrl(url) ? "youtube" : "local";
}

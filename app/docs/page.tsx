import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/footer";
import { CodeBlock } from "@/components/code";
import { ArrowUpRight } from "@/components/ui";
import { CLI_INSTALL, CLI_PIPX, CLI_VERSION, PLATFORM_GROUPS } from "@/lib/site";
import { SUPPORTED_SITES } from "@/lib/supported-sites";

export const metadata: Metadata = {
  title: "Docs — install & use",
  description:
    "Install the ytdev CLI in one line, then run it as an app or as a normal command. Flags, recipes, supported platforms and what each failure means.",
};

const FLAGS: Array<[string, string]> = [
  ["(no flags)", "opens the interactive app: paste a link, choose a quality, download, repeat."],
  ["ytdev <url>", "one-shot download at the best quality that plays everywhere."],
  ["-q, --quality", "cap the resolution: 2160 / 1440 / 1080 / 720 / 480 / 360."],
  ["-a, --audio", "audio only, converted to mp3 at the best bitrate."],
  ["-P, --paths", "download directory. Default is the folder you are in."],
  ["-o, --output", "filename template. Default: %(title)s [%(id)s].%(ext)s"],
  ["-p, --playlist", "take the whole playlist instead of a single item."],
  ["-s, --subtitles", "also write subtitles (auto-generated ones included)."],
  ["-c BROWSER", "read cookies from chrome / safari / firefox, for sites that demand a login."],
  ["--list", "show every format the source exposes, then exit."],
  ["--platforms", "what this install can read, with the real extractor count."],
  ["--about", "credits, engine version, ffmpeg path."],
];

const RECIPES: Array<{ title: string; note: string; code: string }> = [
  {
    title: "just get the file",
    note: "Best mp4 the source offers, H.264 first so it plays in QuickTime and on iOS.",
    code: `ytdev "https://www.youtube.com/watch?v=…"`,
  },
  {
    title: "keep it small",
    note: "Cap the resolution when you do not need the biggest stream.",
    code: `ytdev -q 720 "URL"`,
  },
  {
    title: "audio only",
    note: "Best available audio, converted to mp3.",
    code: `ytdev -a "URL"`,
  },
  {
    title: "somewhere tidier than your home folder",
    note: "-P changes the target directory; -o changes the filename.",
    code: `ytdev -P ~/Movies "URL"`,
  },
  {
    title: "whole playlist, numbered",
    note: "-p takes the list. ytdev already avoids playlists when the link is a single item.",
    code: `ytdev -p -o "%(playlist_index)02d - %(title)s.%(ext)s" "PLAYLIST_URL"`,
  },
  {
    title: "when a site wants a login",
    note: "Reads cookies from your own browser, locally. Nothing is uploaded anywhere.",
    code: `ytdev -c chrome "URL"`,
  },
];

export default function DocsPage() {
  return (
    <>
      <section className="relative border-b border-line pt-[72px]">
        <div className="pointer-events-none absolute inset-0 grid-lines opacity-20" />
        <div className="relative mx-auto max-w-[1200px] px-5 py-14 md:px-8 md:py-20">
          <span className="label flex items-center gap-2">
            <span className="h-px w-8 bg-acid" /> docs
          </span>
          <h1 className="display mt-4 text-[clamp(2.6rem,8vw,5.6rem)] leading-[0.84]">
            Install once.
            <br />
            <span className="text-acid">Then type ytdev.</span>
          </h1>
          <p className="mt-6 max-w-[62ch] text-[15px] leading-relaxed text-ash">
            v{CLI_VERSION} — an interactive app when you run it bare, a normal Unix command when you pass flags.
            Everything it does is documented here; nothing is hidden behind an account.
          </p>

          <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_220px] lg:gap-16">
            <div className="space-y-14">
              {/* INSTALL */}
              <div id="install">
                <h2 className="display text-2xl">Install</h2>
                <p className="mt-4 max-w-[62ch] text-[14px] leading-relaxed text-ash">
                  One line. It downloads the package, installs it with pipx (or a private venv when pipx is
                  absent) and checks for ffmpeg.
                </p>
                <div className="mt-5 space-y-4">
                  <CodeBlock label="macos & linux" code={CLI_INSTALL} />
                  <CodeBlock label="no shell pipe? pipx directly" code={CLI_PIPX} />
                  <CodeBlock label="ffmpeg · needed to merge tracks" code={"brew install ffmpeg        # macOS\nsudo apt install -y ffmpeg  # Debian / Ubuntu\nwinget install Gyan.FFmpeg  # Windows"} />
                </div>
                <p className="mt-4 text-[13px] leading-relaxed text-ash/70">
                  Windows: use WSL and run the same line. Python 3.9 or newer is required. Check the install
                  with <code className="mono text-ink">ytdev --version</code>.
                </p>
              </div>

              {/* APP */}
              <div id="app">
                <h2 className="display text-2xl">The app</h2>
                <p className="mt-4 max-w-[62ch] text-[14px] leading-relaxed text-ash">
                  Run <code className="mono text-ink">ytdev</code> with no arguments and it opens an interactive
                  session: paste one link or several, pick from the qualities the source actually serves, watch
                  it download, then decide what next.
                </p>
                <div className="mt-5">
                  <CodeBlock
                    label="ytdev"
                    code={`  paste a link (or several, separated by spaces)
  › https://…  https://…

  ✓ Me at the zoo                          0:19 · jawed

  choose a quality
   1  best available · 240p
   2  240p   ~423 KB video
   3  144p   ~191 KB video
   4  audio only · mp3   ~302 KB
   0  back

  what next?
   1  another link
   2  same link, different quality
   3  open the folder
   4  quit`}
                  />
                </div>
                <p className="mt-3 text-[13px] leading-relaxed text-ash/70">
                  Several links pasted at once get the same quality applied to each. A link that cannot be read
                  is reported and skipped, not fatal. Sizes in the menu are the source&apos;s own estimates, so
                  the finished file can differ.
                </p>
              </div>

              {/* FLAGS */}
              <div id="flags">
                <h2 className="display text-2xl">Flags</h2>
                <div className="mt-5 overflow-hidden border border-line">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-line bg-void-2/60">
                        {["flag", "what it does"].map((h) => (
                          <th key={h} className="label px-4 py-2.5 font-normal">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="mono text-[11.5px]">
                      {FLAGS.map(([flag, note]) => (
                        <tr key={flag} className="border-b border-line-soft last:border-0">
                          <td className="whitespace-nowrap px-4 py-2.5 text-acid">{flag}</td>
                          <td className="px-4 py-2.5 leading-relaxed text-ash">{note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* RECIPES */}
              <div id="recipes">
                <h2 className="display text-2xl">Recipes</h2>
                <div className="mt-5 space-y-6">
                  {RECIPES.map((r) => (
                    <div key={r.title}>
                      <h3 className="mono text-[13px] text-ink">{r.title}</h3>
                      <p className="mt-1.5 max-w-[62ch] text-[13px] leading-relaxed text-ash">{r.note}</p>
                      <div className="mt-3">
                        <CodeBlock code={r.code} label="shell" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* PLATFORMS */}
              <div id="platforms">
                <h2 className="display text-2xl">Supported platforms</h2>
                <p className="mt-4 max-w-[62ch] text-[14px] leading-relaxed text-ash">
                  ytdev reads whatever yt-dlp can read — {SUPPORTED_SITES.length.toLocaleString()} services in
                  the shipped list, and it grows with every engine update. Your own install prints the number it
                  actually has.
                </p>
                <div className="mt-5 grid gap-px border border-line bg-line sm:grid-cols-2">
                  {PLATFORM_GROUPS.map((group) => (
                    <div key={group.kind} className="bg-void p-4">
                      <p className="label text-acid">{group.kind}</p>
                      <p className="mono mt-2 text-[11px] leading-relaxed text-ash">
                        {group.sites.join(" · ")}
                      </p>
                    </div>
                  ))}
                  <div className="bg-void p-4 sm:col-span-2">
                    <p className="label text-acid">the long tail</p>
                    <p className="mt-2 text-[12px] leading-relaxed text-ash">
                      Anything with a yt-dlp extractor. Check a specific link with{" "}
                      <code className="mono text-ink">ytdev --list &quot;URL&quot;</code>, or filter this list
                      from your terminal with <code className="mono text-ink">ytdev --platforms youtube</code>.
                    </p>
                  </div>
                </div>

                <details className="group mt-5 border border-line">
                  <summary className="label flex cursor-pointer list-none items-center justify-between px-4 py-3 transition-colors hover:text-acid">
                    <span>show all {SUPPORTED_SITES.length.toLocaleString()} services</span>
                    <span className="mono text-[10px] text-ash/60 group-open:hidden">+</span>
                    <span className="mono hidden text-[10px] text-ash/60 group-open:inline">−</span>
                  </summary>
                  <div className="max-h-80 overflow-auto border-t border-line p-4">
                    <ul className="mono columns-2 gap-5 text-[10.5px] leading-relaxed text-ash sm:columns-3 lg:columns-4">
                      {SUPPORTED_SITES.map((site) => (
                        <li key={site} className="break-inside-avoid">
                          {site}
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              </div>

              {/* TROUBLESHOOTING */}
              <div id="troubleshoot">
                <h2 className="display text-2xl">When it fails</h2>
                <ul className="mt-5 space-y-3 border-t border-line pt-5">
                  {[
                    "“Sign in to confirm you’re not a bot” — the IP looks like a datacenter or VPN. Add -c chrome, or drop the VPN.",
                    "“Requested format is not available” — the quality cap matched nothing. Run ytdev --list \"URL\" to see what exists.",
                    "The file plays audio only on macOS or iOS — the stream was VP9 or AV1 in mp4. ytdev already prefers H.264; force it with ytdev --format \"bv*[vcodec^=avc1]+ba/b\".",
                    "No merge happens — ffmpeg is missing or not on PATH.",
                    "“Unable to extract” on YouTube — the engine is older than the site change. pipx reinstall ytdev pulls a fresh one.",
                    "Nothing downloads, a .part file sits there — the transfer was interrupted. Rerun the same command and it resumes.",
                  ].map((line) => (
                    <li key={line} className="flex gap-3 text-[13px] leading-relaxed text-ash">
                      <span className="mt-1.5 h-1 w-1 shrink-0 bg-acid" />
                      {line}
                    </li>
                  ))}
                </ul>
              </div>

              {/* PRIVACY */}
              <div id="privacy">
                <h2 className="display text-2xl">What this site does</h2>
                <p className="mt-4 max-w-[62ch] text-[14px] leading-relaxed text-ash">
                  The builder above turns a link into a command in your browser — the link is not sent to a
                  server and no file passes through this deployment. That is why there is no size cap, no queue
                  and no rate limit here.
                </p>
                <p className="mt-3 max-w-[62ch] text-[14px] leading-relaxed text-ash">
                  The trade is that the work happens on your machine: your bandwidth, your CPU, your ffmpeg.
                </p>
              </div>
            </div>

            {/* side nav */}
            <aside className="lg:sticky lg:top-24 lg:self-start">
              <p className="label">on this page</p>
              <ul className="mt-4 space-y-2.5 border-l border-line pl-4">
                {[
                  ["Install", "#install"],
                  ["The app", "#app"],
                  ["Flags", "#flags"],
                  ["Recipes", "#recipes"],
                  ["Platforms", "#platforms"],
                  ["Failures", "#troubleshoot"],
                  ["What this site does", "#privacy"],
                ].map(([label, href]) => (
                  <li key={href}>
                    <a href={href} className="text-[12.5px] text-ash transition-colors hover:text-acid">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
              <Link
                href="/download"
                className="group mt-8 flex items-center justify-between border border-line px-4 py-3 transition-colors hover:border-acid"
              >
                <span className="mono text-[10px] uppercase tracking-[0.16em]">build a command</span>
                <ArrowUpRight
                  size={12}
                  className="text-acid transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                />
              </Link>
            </aside>
          </div>
        </div>
      </section>
      <Footer />
    </>
  );
}

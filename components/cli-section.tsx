import Link from "next/link";
import { CodeBlock } from "./code";
import { CLI_INSTALL, CLI_PIPX, CLI_VERSION, PLATFORM_GROUPS } from "@/lib/site";
import { SUPPORTED_SITES } from "@/lib/supported-sites";
import { ArrowUpRight, Terminal } from "./ui";

const USAGE: Array<[string, string]> = [
  ["ytdev", "opens the app: paste a link, pick a quality, download, repeat."],
  ['ytdev "URL"', "one-shot: best mp4 that still plays in QuickTime and on iOS."],
  ["ytdev -q 720 \"URL\"", "cap the resolution. 2160 / 1440 / 1080 / 720 / 480 / 360."],
  ["ytdev -a \"URL\"", "audio only, converted to mp3 at the best bitrate."],
  ["ytdev -P ~/Downloads \"URL\"", "send it somewhere other than the current folder."],
  ["ytdev --platforms", "what this install can read, with the real extractor count."],
];

export function CliSection() {
  return (
    <section id="cli" className="relative border-b border-line py-20 md:py-28">
      <div className="mx-auto max-w-[1600px] px-5 md:px-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <span className="label flex items-center gap-2">
              <span className="h-px w-8 bg-acid" /> 02 — the cli
            </span>
            <h2 className="display mt-4 text-[clamp(2.6rem,7vw,6rem)] leading-[0.85]">
              One line.
              <br />
              <span className="text-acid">Then it&apos;s yours.</span>
            </h2>
          </div>
          <p className="max-w-[44ch] text-[13px] leading-relaxed text-ash">
            <span className="text-ink">ytdev</span> is the command line front end — an interactive app when you
            run it bare, a normal Unix tool when you pass flags. v{CLI_VERSION}, MIT licensed.
          </p>
        </div>

        <div className="mt-12 grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-12">
          {/* install */}
          <div>
            <p className="label text-acid">install</p>
            <div className="mt-3">
              <CodeBlock code={CLI_INSTALL} label="terminal · macOS & linux" />
            </div>
            <p className="mt-3 text-[12.5px] leading-relaxed text-ash/80">
              Downloads the package, installs it with pipx (or a private venv if pipx is missing), and checks
              for ffmpeg — which you need for any quality above the source&apos;s single-file streams.
            </p>

            <p className="label mt-6 text-ash">no shell pipe? use pipx directly</p>
            <div className="mt-3">
              <CodeBlock code={CLI_PIPX} label="terminal" />
            </div>

            <div className="mt-4 flex flex-wrap gap-3 text-[12px] text-ash/70">
              <span className="border border-line px-2 py-1">windows → wsl, then the same line</span>
              <span className="border border-line px-2 py-1">python 3.9+</span>
              <span className="border border-line px-2 py-1">ffmpeg for merging</span>
            </div>
          </div>

          {/* usage */}
          <div>
            <p className="label text-acid">then, in any terminal</p>
            <ul className="mt-3 divide-y divide-line border border-line">
              {USAGE.map(([cmd, note]) => (
                <li key={cmd} className="flex flex-col gap-1 bg-void-2/30 px-3 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                  <code className="mono shrink-0 text-[11.5px] text-ink">{cmd}</code>
                  <span className="text-[12px] leading-snug text-ash">{note}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-center gap-2">
              <Terminal size={12} className="text-acid" />
              <span className="mono text-[10px] uppercase tracking-[0.14em] text-ash">
                bare <span className="text-ink">ytdev</span> opens the app · <span className="text-ink">--about</span> for credits
              </span>
            </div>
          </div>
        </div>

        {/* platforms */}
        <div className="mt-16">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
            <p className="label flex items-center gap-2">
              <span className="h-px w-6 bg-acid" /> supported platforms
            </p>
            <p className="mono text-[10px] uppercase tracking-[0.14em] text-ash/70">
              {SUPPORTED_SITES.length.toLocaleString()} services · the whole yt-dlp list
            </p>
          </div>

          <div className="mt-6 grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {PLATFORM_GROUPS.map((group) => (
              <div key={group.kind} className="bg-void p-4">
                <p className="label text-acid">{group.kind}</p>
                <div className="mt-3 flex flex-wrap gap-x-2 gap-y-1.5">
                  {group.sites.map((site) => (
                    <span key={site} className="mono text-[11px] text-ash">
                      {site}
                      <span className="text-ash/30"> /</span>
                    </span>
                  ))}
                </div>
              </div>
            ))}
            <div className="bg-void p-4">
              <p className="label text-acid">the long tail</p>
              <p className="mt-3 text-[12px] leading-relaxed text-ash">
                Anything else that has a yt-dlp extractor. Your install prints the exact number:{" "}
                <code className="mono text-ink">ytdev --platforms</code>.
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-4">
            <Link
              href="/download"
              className="group inline-flex items-center gap-2 border border-line-strong px-4 py-2.5 transition-colors hover:border-acid hover:text-acid"
            >
              <span className="mono text-[10px] uppercase tracking-[0.16em]">build a command</span>
              <ArrowUpRight size={12} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
            <Link href="/docs" className="label transition-colors hover:text-acid">
              read the docs →
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

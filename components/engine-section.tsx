"use client";

import { useRef } from "react";
import { ArrowUpRight, Bolt, Globe, Layers, Shield, Subtitle, Terminal, Waveform } from "./ui";

const CELLS = [
  {
    icon: Globe,
    title: "Every site the engine knows",
    body: "No per-site scrapers to babysit. If yt-dlp can read it — YouTube, Instagram, TikTok, X, Vimeo, Twitch, SoundCloud, Reddit, Dailymotion and the long tail — YTDEV writes the command for it.",
    span: "lg:col-span-3",
  },
  {
    icon: Layers,
    title: "Real format control",
    body: "Not a fake quality toggle. The command pins the exact selector — height, codec, container — so you get the stream you asked for, not whatever ranks first.",
    span: "lg:col-span-3",
  },
  {
    icon: Waveform,
    title: "Audio, stripped clean",
    body: "Pull the audio track out of any video and land an mp3 at the best available bitrate.",
    span: "lg:col-span-2",
  },
  {
    icon: Subtitle,
    title: "Subtitles & metadata",
    body: "Subtitle tracks, uploader, duration and thumbnails are surfaced from the extractor instead of guessed.",
    span: "lg:col-span-2",
  },
  {
    icon: Shield,
    title: "Nothing passes through us",
    body: "No bucket, no queue, no server in the middle. The link never leaves your browser and the file never touches this site.",
    span: "lg:col-span-2",
  },
];

export function EngineSection() {
  const gridRef = useRef<HTMLDivElement | null>(null);

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const cards = gridRef.current?.querySelectorAll<HTMLElement>("[data-spot]");
    cards?.forEach((card) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
      card.style.setProperty("--my", `${e.clientY - rect.top}px`);
    });
  };

  return (
    <section id="engine" className="relative border-b border-line py-20 md:py-28">
      <div className="mx-auto max-w-[1600px] px-5 md:px-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <span className="label flex items-center gap-2">
              <span className="h-px w-8 bg-acid" /> 01 — the engine
            </span>
            <h2 className="display mt-4 text-[clamp(2.6rem,7vw,6rem)] leading-[0.85]">
              One binary.
              <br />
              <span className="text-acid">A thousand</span> doors.
            </h2>
          </div>
          <p className="max-w-[42ch] text-[15px] leading-relaxed text-ash">
            yt-dlp is the extractor behind half the downloaders you have used. Most sites rename it and hide it.
            YTDEV does the opposite: it exposes the engine and gets out of the way.
          </p>
        </div>

        <div
          ref={gridRef}
          onMouseMove={onMove}
          className="mt-12 grid grid-cols-1 gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-6"
        >
          {CELLS.map((cell) => {
            const Icon = cell.icon;
            return (
              <article
                key={cell.title}
                data-spot
                className={`group relative overflow-hidden bg-void p-6 transition-colors duration-500 hover:bg-void-2 md:p-7 ${cell.span}`}
                style={{
                  backgroundImage:
                    "radial-gradient(360px circle at var(--mx, 50%) var(--my, 50%), rgba(199,255,46,0.075), transparent 65%)",
                }}
              >
                <div className="flex items-start justify-between">
                  <span className="grid h-10 w-10 place-items-center border border-line text-acid transition-colors duration-500 group-hover:border-acid/50 group-hover:bg-acid group-hover:text-[#07070a]">
                    <Icon size={17} />
                  </span>
                  <ArrowUpRight
                    size={15}
                    className="text-ash/0 transition-all duration-500 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-acid"
                  />
                </div>
                <h3 className="mt-10 font-display text-lg font-bold uppercase leading-[1.05] tracking-[-0.02em] md:text-xl">
                  {cell.title}
                </h3>
                <p className="mt-3 max-w-[42ch] text-[13px] leading-relaxed text-ash">{cell.body}</p>
              </article>
            );
          })}

          {/* terminal cell */}
          <article className="group relative overflow-hidden bg-void p-6 md:p-7 lg:col-span-4">
            <div className="flex items-center justify-between">
              <span className="label flex items-center gap-2">
                <Terminal size={13} className="text-acid" /> under the hood
              </span>
              <a
                href="https://github.com/yt-dlp/yt-dlp"
                target="_blank"
                rel="noopener noreferrer"
                className="label-flex flex items-center gap-1 hover:text-acid"
              >
                source <ArrowUpRight size={11} />
              </a>
            </div>
            <div className="mt-5 overflow-hidden border border-line bg-[#050507] p-4">
              <pre className="mono thin-scroll overflow-x-auto text-[11.5px] leading-[1.9] text-ash">
                <span className="text-ash/50">$</span> yt-dlp --version{"\n"}
                <span className="text-ink/60">→</span>{" "}
                <span className="text-acid">2026.11.xx</span>
                {"\n"}
                <span className="text-ash/50">$</span> yt-dlp -f{" "}
                <span className="text-ink">&quot;bv*+ba/b&quot;</span>{" "}
                <span className="text-ice/70">&lt;url&gt;</span> -o -{"\n"}
                <span className="text-ash/50">#</span> ytdev runs the same selector,{"\n"}
                <span className="text-ash/50">#</span> then pipes the bytes to your disk
              </pre>
            </div>
            <p className="mt-4 text-[13px] leading-relaxed text-ash">
              Every download is one engine call. The version shown in the header is the version this deployment is
              actually running — not a number in a marketing footer.
            </p>
          </article>

          <article className="group relative flex flex-col justify-between overflow-hidden bg-acid p-6 text-[#07070a] md:p-7 lg:col-span-2">
            <Bolt size={22} />
            <div>
              <h3 className="font-display text-2xl font-extrabold uppercase leading-[0.9] tracking-[-0.03em]">
                No ads.
                <br />
                No watermark.
                <br />
                No account.
              </h3>
              <p className="mt-4 text-[13px] font-medium leading-relaxed text-[#07070a]/75">
                A downloader that behaves like a utility, because that is what it is.
              </p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

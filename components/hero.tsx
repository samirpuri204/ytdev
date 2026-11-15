"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { StreamCanvas } from "./stream-canvas";
import { ArrowDown, Bolt, Scramble } from "./ui";

const WORDS = ["youtube", "instagram", "tiktok", "x / twitter", "vimeo", "twitch", "soundcloud", "reddit"];

function Rotator() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((v) => (v + 1) % WORDS.length), 1900);
    return () => clearInterval(id);
  }, []);

  return (
    <span className="relative inline-flex h-[1.25em] items-baseline overflow-hidden align-bottom">
      <motion.span
        key={WORDS[i]}
        initial={{ y: "110%", opacity: 0 }}
        animate={{ y: "0%", opacity: 1 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        className="mono leading-[1.25em] text-acid"
      >
        {WORDS[i]}
      </motion.span>
    </span>
  );
}

function EngineBadge() {
  return (
    <div className="flex items-center gap-2">
      <span className="h-1.5 w-1.5 rounded-full status-dot bg-acid" />
      <span className="mono text-[10px] uppercase tracking-[0.16em] text-ash">
        yt-dlp · runs in your terminal
      </span>
    </div>
  );
}

export function Hero() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [hover, setHover] = useState<number | null>(null);

  const letters = "YTDEV".split("");

  return (
    <section className="relative flex min-h-[100svh] flex-col justify-between overflow-hidden pt-[72px]">
      <div className="pointer-events-none absolute inset-0 opacity-[0.55] [mask-image:radial-gradient(ellipse_at_50%_0%,black_10%,transparent_75%)]">
        <StreamCanvas />
      </div>
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-40" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[520px] -translate-x-1/2 rounded-full bg-acid/[0.07] blur-[120px]" />

      {/* meta rail */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1600px] items-center justify-between px-5 pt-6 md:px-8">
        <div className="flex items-center gap-4">
          <span className="label">est. 2026 · kathmandu <span className="text-acid">↗</span> world</span>
        </div>
        <div className="flex items-center gap-5">
          <span className="label hidden sm:inline">27.7172° N / 85.3240° E</span>
          <EngineBadge />
        </div>
      </div>

      {/* wordmark */}
      <div className="relative z-10 mx-auto w-full max-w-[1600px] px-5 md:px-8">
        <div className="flex items-start justify-between gap-4">
          <p className="mono max-w-[220px] text-[10px] uppercase leading-[1.7] tracking-[0.16em] text-ash">
            the rip layer
            <br />
            for the open web
          </p>
          <p className="hidden max-w-[260px] text-right text-[13px] leading-relaxed text-ash md:block">
            No uploads, no re-hosting.
            <br />
            The command runs on your machine.
          </p>
        </div>

        <h1 className="mt-2 flex select-none items-end justify-between" aria-label="YTDEV">
          {letters.map((letter, i) => (
            <span
              key={`${letter}-${i}`}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              className="display relative block leading-[0.78] text-[clamp(3.6rem,20vw,17rem)] transition-[transform,color] duration-[550ms] [transition-timing-function:var(--ease-out-expo)]"
              style={{
                transform: hover === i ? "translateY(-0.05em)" : hover !== null ? "translateY(0.015em)" : "none",
                color: hover === i ? "var(--color-acid)" : undefined,
                transitionProperty: "transform, color",
              }}
            >
              <span
                className="block"
                style={{
                  animation: `heroIn 1100ms cubic-bezier(0.16,1,0.3,1) both`,
                  animationDelay: `${120 + i * 70}ms`,
                }}
              >
                {letter}
              </span>
            </span>
          ))}
        </h1>

        <div className="mt-1 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
          <p className="mono text-[11px] uppercase tracking-[0.18em] text-ash">
            pull from <Rotator /> <span className="caret h-[1em] w-[0.45ch]" />
          </p>
          <p className="mono text-[11px] uppercase tracking-[0.18em] text-ash">
            v1.0 · <span className="text-acid">thousands of sites</span>
          </p>
        </div>
      </div>

      {/* statement + input */}
      <div className="relative z-10 mx-auto w-full max-w-[1600px] px-5 pb-10 md:px-8">
        <div className="grid gap-8 py-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
          <div>
            <h2 className="display max-w-[16ch] text-[clamp(1.9rem,4.2vw,3.4rem)] leading-[0.92]">
              <Scramble text="Any link in." className="block" />
              <span className="block text-acid">
                <Scramble text="Nothing missing." speed={22} />
              </span>
            </h2>
            <p className="mt-5 max-w-[46ch] text-[15px] leading-relaxed text-ash">
              YTDEV is a browser front end for{" "}
              <a
                href="https://github.com/yt-dlp/yt-dlp"
                target="_blank"
                rel="noopener noreferrer"
                className="text-ink underline decoration-acid/50 decoration-1 underline-offset-4 transition-colors hover:text-acid"
              >
                yt-dlp
              </a>
              , the extractor that already understands a thousand sites. Paste a link, pick a quality, and
              this page writes the exact command — your terminal fetches the file straight from the source.
              Nothing is re-uploaded, re-encoded or watermarked.
            </p>
          </div>

          <div className="flex flex-col justify-end gap-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const value = url.trim();
                router.push(value ? `/download?url=${encodeURIComponent(value)}` : "/download");
              }}
              className="group relative border border-line bg-void-2/70 backdrop-blur-sm transition-colors focus-within:border-acid/60"
            >
              <div className="flex items-center gap-3 px-4 py-2">
                <Bolt size={15} className="shrink-0 text-acid" />
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://…"
                  aria-label="Paste a media URL"
                  spellCheck={false}
                  className="mono w-full bg-transparent py-3 text-[13px] text-ink placeholder:text-ash/60 focus:outline-none"
                />
                <button
                  type="submit"
                  className="group/s flex shrink-0 items-center gap-2 bg-acid px-4 py-2.5 text-[#07070a] transition-transform hover:-translate-y-0.5"
                >
                  <span className="mono text-[10px] font-bold uppercase tracking-[0.16em]">build</span>
                  <ArrowDown size={12} />
                </button>
              </div>
            </form>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <span className="label">no account · no ads · no watermark</span>
              <a href="#engine" className="label hidden items-center gap-1.5 transition-colors hover:text-acid sm:flex">
                scroll <span className="inline-block animate-bounce">↓</span>
              </a>
            </div>
          </div>
        </div>
      </div>

      <style jsx>{`
        @keyframes heroIn {
          from {
            transform: translateY(105%) rotate(3deg);
            opacity: 0;
          }
          to {
            transform: translateY(0) rotate(0);
            opacity: 1;
          }
        }
      `}</style>
    </section>
  );
}

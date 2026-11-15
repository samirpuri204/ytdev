"use client";

import Link from "next/link";
import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { ArrowUpRight, Magnetic } from "./ui";

const WORDS = ["NO ADS", "NO WATERMARK", "NO ACCOUNT", "NO CAP", "NO TRACKING"];

export function Manifesto() {
  const ref = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const x1 = useTransform(scrollYProgress, [0, 1], ["0%", "-28%"]);
  const x2 = useTransform(scrollYProgress, [0, 1], ["-28%", "0%"]);
  const scale = useTransform(scrollYProgress, [0, 0.5, 1], [0.96, 1, 0.96]);

  return (
    <section ref={ref} className="relative overflow-hidden border-b border-line py-20 md:py-28">
      <motion.div style={{ scale }} className="flex flex-col gap-2">
        <motion.div style={{ x: x1 }} className="flex whitespace-nowrap">
          {WORDS.map((w) => (
            <span key={w} className="display flex items-center gap-6 px-6 text-[clamp(2.6rem,7vw,7rem)] leading-none">
              {w}
              <span className="text-acid">✳</span>
            </span>
          ))}
        </motion.div>
        <motion.div style={{ x: x2 }} className="flex whitespace-nowrap">
          {[...WORDS].reverse().map((w) => (
            <span
              key={w}
              className="display flex items-center gap-6 px-6 text-[clamp(2.6rem,7vw,7rem)] leading-none text-transparent [-webkit-text-stroke:1px_rgba(237,234,227,0.22)]"
            >
              {w}
              <span className="text-acid/40 [-webkit-text-stroke:0]">✳</span>
            </span>
          ))}
        </motion.div>
      </motion.div>

      <div className="mx-auto mt-20 max-w-[1600px] px-5 md:px-8">
        <div className="grid gap-10 border-t border-line pt-12 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <h2 className="display max-w-[18ch] text-[clamp(2.2rem,5.4vw,4.6rem)] leading-[0.9]">
              Ready when
              <br />
              your link is.
            </h2>
            <p className="mt-5 max-w-[44ch] text-[15px] leading-relaxed text-ash">
              No sign-up wall, no five-step wizard. One field, one list of real streams, one file.
            </p>
          </div>
          <Magnetic strength={0.22}>
            <Link
              href="/download"
              className="group flex items-center gap-4 bg-acid px-8 py-5 text-[#07070a] transition-transform duration-500 hover:-translate-y-1"
            >
              <span className="mono text-[11px] font-bold uppercase tracking-[0.18em]">open the ripper</span>
              <ArrowUpRight size={18} className="transition-transform duration-500 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
          </Magnetic>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="relative overflow-hidden bg-void pt-16">
      <div className="mx-auto max-w-[1600px] px-5 md:px-8">
        <div className="grid gap-10 pb-16 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-3">
              <span className="grid h-6 w-6 place-items-center bg-acid text-[#07070a]">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 3v12m0 0 5-5m-5 5-5-5M4 20h16" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" />
                </svg>
              </span>
              <span className="display text-xl leading-none">YTDEV</span>
            </div>
            <p className="mt-4 max-w-[28ch] text-[13px] leading-relaxed text-ash">
              A command builder for yt-dlp. Nothing hosted. Nothing uploaded.
            </p>
          </div>

          <div>
            <p className="label">product</p>
            <ul className="mt-4 space-y-2.5">
              {[
                ["Downloader", "/download"],
                ["Docs & API", "/docs"],
                ["How it runs", "/#process"],
              ].map(([label, href]) => (
                <li key={href}>
                  <Link href={href} className="text-[13px] text-ink/80 transition-colors hover:text-acid">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="label">engine</p>
            <ul className="mt-4 space-y-2.5">
              {[
                ["yt-dlp on GitHub", "https://github.com/yt-dlp/yt-dlp"],
                ["Supported sites", "https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md"],
                ["ffmpeg", "https://ffmpeg.org"],
              ].map(([label, href]) => (
                <li key={href}>
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-center gap-1.5 text-[13px] text-ink/80 transition-colors hover:text-acid"
                  >
                    {label}
                    <ArrowUpRight size={10} className="opacity-40 transition-opacity group-hover:opacity-100" />
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="label">built by</p>
            <ul className="mt-4 space-y-2.5">
              {[
                ["samirpuri.com.np", "https://samirpuri.com.np"],
                ["github/samirpuri204", "https://github.com/samirpuri204"],
                ["samirpuri1204@gmail.com", "mailto:samirpuri1204@gmail.com"],
              ].map(([label, href]) => (
                <li key={href}>
                  <a
                    href={href}
                    target={href.startsWith("http") ? "_blank" : undefined}
                    rel="noopener noreferrer"
                    className="text-[13px] text-ink/80 transition-colors hover:text-acid"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-line py-6 md:flex-row md:items-center md:justify-between">
          <p className="max-w-[62ch] text-[11px] leading-relaxed text-ash/70">
            YTDEV hosts no media and never touches your files — it only writes the command. Download only what you
            have the rights to, and respect each platform&apos;s terms.
          </p>
          <p className="mono shrink-0 text-[10px] uppercase tracking-[0.18em] text-ash/70">
            © {new Date().getFullYear()} ytdev · built in nepal
          </p>
        </div>
      </div>

      {/* full-bleed wordmark */}
      <div className="relative select-none px-2">
        <h3 className="display w-full text-center text-[clamp(4rem,19vw,19rem)] leading-[0.72] text-ink/[0.08] transition-colors duration-700 hover:text-acid/25">
          YTDEV
        </h3>
      </div>
    </footer>
  );
}

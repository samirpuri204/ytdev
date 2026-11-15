"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { ArrowUpRight, Magnetic } from "./ui";

const PROJECTS = [
  ["TempMails", "temporary email platform · DNS, SPF, DKIM"],
  ["PairNepal", "browser-to-browser file transfer · WebRTC"],
  ["Himal OS", "Debian 13 for Apple Silicon · arm64"],
  ["ai-with.me", "TU study tools · BCA GPA calculator"],
  ["NepMind", "offline wellness app · Google Play"],
  ["Jaynepal", "9B Nepali language model · discontinued"],
];

export function Credits() {
  const ref = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.45"] });
  const clip = useTransform(scrollYProgress, [0.05, 0.75], ["inset(0 100% 0 0)", "inset(0 0% 0 0)"]);
  const skew = useTransform(scrollYProgress, [0, 1], [-2, 0]);

  return (
    <section id="credits" ref={ref} className="relative overflow-hidden border-b border-line bg-[#050507] py-24 md:py-32">
      {/* ticker */}
      <div className="border-y border-line-soft py-3">
        <div className="marquee-host flex overflow-hidden">
          <div className="marquee-track" style={{ ["--marquee-duration" as string]: "38s" }}>
            {Array.from({ length: 8 }).map((_, i) => (
              <span key={i} className="mono flex shrink-0 items-center gap-4 px-6 text-[11px] uppercase tracking-[0.28em] text-ash">
                built by samir puri <span className="text-acid">✳</span> full-stack developer{" "}
                <span className="text-acid">✳</span> nepal
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1600px] px-5 md:px-8">
        <div className="mt-16 flex flex-col gap-10 md:flex-row md:items-start md:justify-between">
          <div className="max-w-[34ch]">
            <span className="label flex items-center gap-2">
              <span className="h-px w-8 bg-acid" /> 04 — the human
            </span>
            <p className="mt-5 text-[15px] leading-relaxed text-ash">
              YTDEV is a one-person build: schema, DNS, deployment and interface. The engine is open source; the
              front end, the pipeline and the glue around it were written by hand.
            </p>
            <Magnetic strength={0.25}>
              <a
                href="https://samirpuri.com.np"
                target="_blank"
                rel="noopener noreferrer"
                className="group mt-8 inline-flex items-center gap-3 border border-line px-5 py-3 transition-colors hover:border-acid hover:bg-acid hover:text-[#07070a]"
              >
                <span className="mono text-[11px] uppercase tracking-[0.16em]">samirpuri.com.np</span>
                <ArrowUpRight size={13} className="transition-transform duration-500 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </a>
            </Magnetic>
          </div>

          {/* rotating badge */}
          <div className="relative hidden h-36 w-36 shrink-0 md:block">
            <svg viewBox="0 0 200 200" className="spin-slow h-full w-full" aria-hidden="true">
              <defs>
                <path id="circlePath" d="M100,100 m-72,0 a72,72 0 1,1 144,0 a72,72 0 1,1 -144,0" />
              </defs>
              <circle cx="100" cy="100" r="96" fill="none" stroke="rgba(237,234,227,0.14)" />
              <text className="fill-ink/70" style={{ fontSize: 11, letterSpacing: "0.32em", fontFamily: "var(--font-mono)" }}>
                <textPath href="#circlePath">OPEN TO WORK · OPEN TO WORK · OPEN TO WORK ·</textPath>
              </text>
            </svg>
            <div className="absolute inset-0 grid place-items-center">
              <span className="display text-3xl text-acid">SP</span>
            </div>
          </div>
        </div>

        {/* the name */}
        <motion.div style={{ skewY: skew }} className="relative mt-16 select-none">
          <h2 className="display relative text-[clamp(3.4rem,15.5vw,15rem)] leading-[0.78] text-transparent [-webkit-text-stroke:1px_rgba(237,234,227,0.28)]">
            SAMIR PURI
          </h2>
          <motion.h2
            aria-hidden="true"
            style={{ clipPath: clip }}
            className="display pointer-events-none absolute inset-0 text-[clamp(3.4rem,15.5vw,15rem)] leading-[0.78] text-acid"
          >
            SAMIR PURI
          </motion.h2>
        </motion.div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-t border-line pt-5">
          <p className="mono text-[11px] uppercase tracking-[0.18em] text-ash">
            full-stack developer · bca @ tribhuvan university · nepal
          </p>
          <p className="mono text-[11px] uppercase tracking-[0.18em] text-ash">
            react / node / flutter / supabase / cloudflare
          </p>
        </div>

        {/* project index */}
        <div className="mt-14 grid grid-cols-1 gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
          {PROJECTS.map(([name, desc], i) => (
            <div
              key={name}
              className="group relative flex flex-col justify-between gap-8 bg-void p-5 transition-colors hover:bg-void-2"
            >
              <div className="flex items-start justify-between">
                <span className="mono text-[10px] text-ash">{String(i + 1).padStart(2, "0")}</span>
                <ArrowUpRight
                  size={13}
                  className="text-ash/30 transition-all duration-400 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-acid"
                />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold tracking-[-0.02em] transition-colors group-hover:text-acid">
                  {name}
                </h3>
                <p className="mt-1 text-[12px] leading-relaxed text-ash">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

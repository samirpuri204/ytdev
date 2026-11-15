"use client";

import { useRef } from "react";
import { motion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { ArrowDown, Check, Spinner, Terminal } from "./ui";

const STEPS = [
  {
    n: "01",
    kicker: "paste",
    title: "You give it a link",
    body: "Any URL yt-dlp recognises. The command is built in your browser, so the link never leaves the page.",
    hash: "client-side",
  },
  {
    n: "02",
    kicker: "resolve",
    title: "You pick a quality",
    body: "Resolution and codec go straight into the format selector. H.264 first, so the file plays in QuickTime, Safari and on iOS instead of audio-only.",
    hash: "yt-dlp -f",
  },
  {
    n: "03",
    kicker: "stream",
    title: "Your terminal does the work",
    body: "Copy, paste, enter. yt-dlp fetches from the source to your disk and ffmpeg muxes the tracks. Nothing passes through this site.",
    hash: "yt-dlp …",
  },
];

function Step({ step, index, progress }: { step: (typeof STEPS)[number]; index: number; progress: MotionValue<number> }) {
  const start = index / STEPS.length;
  const end = (index + 1) / STEPS.length;
  const mid = start + (end - start) * 0.45;

  const opacity = useTransform(progress, [start, start + 0.06, end - 0.06, end], [0, 1, 1, 0]);
  const y = useTransform(progress, [start, mid, end], [40, 0, -40]);
  const blur = useTransform(progress, [start, start + 0.08, end - 0.08, end], [8, 0, 0, 8]);
  const filter = useTransform(blur, (v) => `blur(${v}px)`);

  return (
    <motion.div
      style={{ opacity, y, filter }}
      className="absolute inset-0 flex flex-col justify-center"
      aria-hidden={index > 0 ? "true" : undefined}
    >
      <div className="flex items-baseline gap-4">
        <span className="mono text-[11px] text-acid">{step.n}</span>
        <span className="label">{step.kicker}</span>
        <span className="mono ml-auto hidden text-[10px] text-ash/60 md:inline">{step.hash}</span>
      </div>

      <h3 className="display mt-5 max-w-[18ch] text-[clamp(2rem,6vw,5rem)] leading-[0.88]">{step.title}</h3>

      <div className="mt-7 grid gap-8 md:grid-cols-[minmax(0,40ch)_1fr] md:items-end">
        <p className="max-w-[46ch] text-[14px] leading-relaxed text-ash md:text-[15px]">{step.body}</p>
        <div className="hidden justify-self-end md:block">
          {index === 0 && <VisualPaste />}
          {index === 1 && <VisualResolve />}
          {index === 2 && <VisualStream />}
        </div>
      </div>
    </motion.div>
  );
}

export function Process() {
  const ref = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const smooth = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.35 });
  const barWidth = useTransform(smooth, [0, 1], ["8%", "100%"]);
  const counter = useTransform(smooth, (v) => String(Math.min(3, Math.floor(v * 3) + 1)).padStart(2, "0"));

  return (
    <section id="process" className="relative border-b border-line">
      <div ref={ref} className="relative h-[300vh]">
        <div className="sticky top-0 h-[100svh] overflow-hidden">
          <div className="mx-auto flex h-full max-w-[1600px] flex-col px-5 pt-20 md:px-8 md:pt-24">
            <div className="flex items-end justify-between border-b border-line pb-4">
              <span className="label flex items-center gap-2">
                <span className="h-px w-8 bg-acid" /> 02 — how it runs
              </span>
              <span className="mono text-[10px] uppercase tracking-[0.2em] text-ash">
                <motion.span className="text-acid">{counter}</motion.span> / 03
              </span>
            </div>

            <div className="relative flex-1">
              {STEPS.map((step, i) => (
                <Step key={step.n} step={step} index={i} progress={smooth} />
              ))}
            </div>

            <div className="border-t border-line py-5">
              <div className="flex items-center justify-between gap-6">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  {STEPS.map((s, i) => (
                    <span key={s.n} className="mono text-[10px] uppercase tracking-[0.2em] text-ash">
                      <span className="text-acid">{s.n}</span> {s.kicker}
                      {i < STEPS.length - 1 && <span className="ml-6 hidden text-line sm:inline">/</span>}
                    </span>
                  ))}
                </div>
                <div className="hidden h-px w-40 shrink-0 bg-line md:block">
                  <motion.div style={{ width: barWidth }} className="h-px bg-acid" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function VisualPaste() {
  return (
    <div className="w-[300px] border border-line bg-void-2/60 p-3">
      <div className="flex items-center gap-2 border border-line-soft px-3 py-2">
        <Terminal size={12} className="text-acid" />
        <span className="mono truncate text-[11px] text-ink/80">
          https://www.youtube.com/watch?v&#61;<span className="text-acid">dQw4…</span>
        </span>
        <span className="caret ml-0.5 h-[11px] w-[5px]" />
      </div>
      <div className="mt-2 flex items-center gap-2">
        <span className="mono bg-acid px-2 py-1 text-[9px] font-bold uppercase tracking-[0.16em] text-[#07070a]">
          copy it
        </span>
        <span className="label">clipboard ready</span>
      </div>
    </div>
  );
}

function VisualResolve() {
  const rows = [
    ["2160p", "webm · vp9"],
    ["1440p", "mp4 · av01"],
    ["1080p", "mp4 · h264"],
    ["audio", "m4a · aac"],
  ];
  return (
    <div className="w-[300px] border border-line bg-void-2/60">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <span className="label flex items-center gap-2">
          <Spinner size={10} className="text-acid" /> extracting
        </span>
        <span className="mono text-[9px] text-ash">yt-dlp -J</span>
      </div>
      {rows.map(([q, meta], i) => (
        <motion.div
          key={q}
          initial={{ opacity: 0, x: -8 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }}
          transition={{ delay: 0.08 * i, duration: 0.35 }}
          className="flex items-center justify-between border-b border-line-soft px-3 py-2 last:border-0"
        >
          <span className="mono text-[11px] text-ink">{q}</span>
          <span className="mono text-[10px] text-ash">{meta}</span>
          <Check size={10} className="text-acid/70" />
        </motion.div>
      ))}
    </div>
  );
}

function VisualStream() {
  return (
    <div className="w-[300px] border border-line bg-void-2/60 p-3">
      <div className="flex items-center justify-between">
        <span className="label flex items-center gap-2">
          <ArrowDown size={11} className="text-acid" /> muxing
        </span>
        <span className="mono text-[9px] text-ash">video/mp4</span>
      </div>
      <div className="mt-3 h-1 w-full bg-line">
        <motion.div
          initial={{ width: "0%" }}
          whileInView={{ width: "100%" }}
          viewport={{ once: true }}
          transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1] }}
          className="h-1 bg-acid"
        />
      </div>
      <div className="mt-3 flex items-center justify-between">
        <span className="label">to your disk</span>
        <span className="mono text-[10px] text-acid">no retained copy</span>
      </div>
    </div>
  );
}

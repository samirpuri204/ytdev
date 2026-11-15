"use client";

import { useEffect, useRef } from "react";

/**
 * A quiet field of falling hex + binary columns. Not decoration for its own sake:
 * it is the only visual metaphor the site needs — streams being pulled down.
 */
export function StreamCanvas({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const glyphs = "0123456789ABCDEF/\\<>+*#";
    let width = 0;
    let height = 0;
    let columns: { x: number; y: number; speed: number; len: number; chars: string[] }[] = [];
    let raf = 0;
    let last = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const build = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const gap = width < 640 ? 34 : 46;
      const count = Math.ceil(width / gap);
      columns = Array.from({ length: count }, (_, i) => ({
        x: i * gap + gap / 2,
        y: Math.random() * height,
        speed: 14 + Math.random() * 42,
        len: 6 + Math.floor(Math.random() * 14),
        chars: Array.from({ length: 20 }, () => glyphs[Math.floor(Math.random() * glyphs.length)]),
      }));
    };

    const draw = (t: number) => {
      if (t - last < 42) {
        raf = requestAnimationFrame(draw);
        return;
      }
      const dt = Math.min(64, t - last) / 1000;
      last = t;

      ctx.clearRect(0, 0, width, height);
      ctx.font = "11px ui-monospace, monospace";
      ctx.textAlign = "center";

      for (const col of columns) {
        col.y += col.speed * dt;
        if (col.y - col.len * 16 > height) {
          col.y = -Math.random() * 120;
          col.speed = 14 + Math.random() * 42;
        }
        for (let i = 0; i < col.len; i += 1) {
          const y = col.y - i * 16;
          if (y < -16 || y > height + 16) continue;
          const fade = 1 - i / col.len;
          const char = col.chars[i % col.chars.length];
          if (i === 0) {
            ctx.fillStyle = `rgba(199, 255, 46, ${0.22 * fade})`;
          } else {
            ctx.fillStyle = `rgba(237, 234, 227, ${0.11 * fade})`;
          }
          ctx.fillText(char, col.x, y);
        }
      }
      raf = requestAnimationFrame(draw);
    };

    build();
    raf = requestAnimationFrame(draw);

    const onResize = () => build();
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={`h-full w-full ${className}`} />;
}

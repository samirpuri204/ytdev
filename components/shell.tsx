"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

/* ------------------------------------------------------------------ scroll */

function useSmoothScroll() {
  useEffect(() => {
    let lenis: { destroy: () => void; raf: (t: number) => void } | null = null;
    let raf = 0;
    let cancelled = false;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    import("lenis")
      .then(({ default: Lenis }) => {
        if (cancelled) return;
        const instance = new Lenis({
          duration: 1.05,
          easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
          smoothWheel: true,
          touchMultiplier: 1.6,
        });
        lenis = instance as unknown as { destroy: () => void; raf: (t: number) => void };
        const loop = (time: number) => {
          instance.raf(time);
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      })
      .catch(() => {
        /* graceful: native scroll stays */
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      lenis?.destroy();
    };
  }, []);
}

/* ------------------------------------------------------------------ cursor */

function Cursor() {
  const dot = useRef<HTMLDivElement | null>(null);
  const ring = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    document.body.classList.add("cursor-none-desktop");

    const pos = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const ringPos = { ...pos };
    let raf = 0;
    let scale = 1;
    let targetScale = 1;

    const onMove = (e: MouseEvent) => {
      pos.x = e.clientX;
      pos.y = e.clientY;
      const el = e.target as HTMLElement | null;
      const interactive = el?.closest("a,button,input,textarea,select,[data-cursor]");
      targetScale = interactive ? 2.6 : 1;
      if (ring.current) ring.current.dataset.hot = interactive ? "true" : "false";
    };

    const loop = () => {
      scale += (targetScale - scale) * 0.14;
      ringPos.x += (pos.x - ringPos.x) * 0.16;
      ringPos.y += (pos.y - ringPos.y) * 0.16;
      if (dot.current) dot.current.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0) translate(-50%, -50%)`;
      if (ring.current) {
        ring.current.style.transform = `translate3d(${ringPos.x}px, ${ringPos.y}px, 0) translate(-50%, -50%) scale(${scale})`;
      }
      raf = requestAnimationFrame(loop);
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    raf = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(raf);
      document.body.classList.remove("cursor-none-desktop");
    };
  }, []);

  return (
    <>
      <div
        ref={dot}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[100] hidden h-[6px] w-[6px] rounded-full bg-ink mix-blend-difference md:block"
      />
      <div
        ref={ring}
        aria-hidden="true"
        data-hot="false"
        className="pointer-events-none fixed left-0 top-0 z-[99] hidden h-9 w-9 rounded-full border border-ink/70 mix-blend-difference transition-[border-color,background-color] duration-300 data-[hot=true]:border-acid data-[hot=true]:bg-acid/10 md:block"
      />
    </>
  );
}

/* ------------------------------------------------------------------ preloader */

function Preloader() {
  const [pct, setPct] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDone(true);
      return;
    }
    const start = performance.now();
    const total = 1150;
    let raf = 0;

    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / total);
      setPct(Math.round((1 - Math.pow(1 - p, 2)) * 100));
      if (p < 1) raf = requestAnimationFrame(tick);
      else setTimeout(() => setDone(true), 180);
    };
    raf = requestAnimationFrame(tick);

    const bail = setTimeout(() => setDone(true), 4000);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(bail);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[90] flex items-end justify-between bg-void px-5 pb-6 md:px-8 ${
        done ? "pointer-events-none" : ""
      }`}
      style={{
        clipPath: done ? "inset(0 0 100% 0)" : "inset(0 0 0 0)",
        transition: "clip-path 1000ms cubic-bezier(0.76,0,0.24,1)",
      }}
    >
      <div className="flex flex-col gap-2">
        <span className="label">loading engine</span>
        <span className="display text-[13vw] leading-none md:text-[7vw]">YTDEV</span>
      </div>
      <span className="mono text-[13vw] leading-none text-acid md:text-[7vw]">{String(pct).padStart(3, "0")}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ progress bar */

function ScrollProgress() {
  const [p, setP] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      setP(h > 0 ? Math.min(1, window.scrollY / h) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  return (
    <div className="pointer-events-none fixed left-0 top-0 z-[95] h-px w-full bg-transparent">
      <div
        className="h-px origin-left bg-acid"
        style={{ transform: `scaleX(${p})`, transition: "transform 120ms linear" }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ root */

export function Shell({ children }: { children: React.ReactNode }) {
  useSmoothScroll();
  const pathname = usePathname();
  const [key, setKey] = useState(pathname);

  useEffect(() => {
    setKey(pathname);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname]);

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[120] focus:bg-acid focus:px-4 focus:py-2 focus:text-black"
      >
        Skip to content
      </a>
      <Cursor />
      <Preloader key={key} />
      <ScrollProgress />
      {children}
    </>
  );
}

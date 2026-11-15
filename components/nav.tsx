"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowUpRight } from "./ui";

const LINKS = [
  { href: "/#engine", label: "Engine" },
  { href: "/#formats", label: "Formats" },
  { href: "/#process", label: "How it runs" },
  { href: "/docs", label: "Docs" },
];

function Clock() {
  const [time, setTime] = useState<string>("--:--:--");
  useEffect(() => {
    const fmt = () =>
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kathmandu",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(new Date());
    setTime(fmt());
    const id = setInterval(() => setTime(fmt()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="mono hidden text-[10px] tabular-nums text-ash lg:inline">
      KTM {time}
    </span>
  );
}

export function Nav() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-[background-color,backdrop-filter,border-color] duration-500 ${
          scrolled ? "border-b border-line bg-void/80 backdrop-blur-xl" : "border-b border-transparent"
        }`}
      >
        <div className="mx-auto flex h-[72px] max-w-[1600px] items-center justify-between gap-6 px-5 md:px-8">
          <Link href="/" className="group flex items-center gap-3" aria-label="YTDEV home">
            <span className="relative grid h-7 w-7 place-items-center bg-acid text-[#07070a] transition-transform duration-500 group-hover:rotate-90">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 3v12m0 0 5-5m-5 5-5-5M4 20h16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" />
              </svg>
            </span>
            <span className="display text-[22px] leading-none tracking-[-0.06em]">YTDEV</span>
            <sup className="mono hidden text-[9px] tracking-[0.2em] text-ash sm:inline">V1.0</sup>
          </Link>

          <nav className="hidden items-center gap-8 md:flex" aria-label="Primary">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="label relative py-1 text-ink/80 transition-colors hover:text-acid"
              >
                <span className="relative">
                  {link.label}
                  <span className="absolute -bottom-0.5 left-0 h-px w-0 bg-acid transition-[width] duration-400 [transition-timing-function:var(--ease-out-expo)] hover:w-full" />
                </span>
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-4">
            <Clock />
            <span className="hidden items-center gap-2 sm:flex">
              <span className="status-dot h-1.5 w-1.5 rounded-full bg-acid" />
              <span className="label text-acid/90">runs locally</span>
            </span>
            <Link
              href="/download"
              className="group hidden items-center gap-2 bg-ink px-4 py-2.5 text-[#07070a] transition-colors hover:bg-acid sm:flex"
            >
              <span className="mono text-[10px] font-bold uppercase tracking-[0.14em]">Build a command</span>
              <ArrowUpRight size={14} className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-label="Menu"
              className="grid h-9 w-9 place-items-center border border-line md:hidden"
            >
              <span className="flex flex-col gap-1">
                <span className={`h-px w-4 bg-ink transition-transform ${open ? "translate-y-[3px] rotate-45" : ""}`} />
                <span className={`h-px w-4 bg-ink transition-transform ${open ? "-translate-y-[3px] -rotate-45" : ""}`} />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* mobile sheet */}
      <div
        className={`fixed inset-x-0 top-[72px] z-40 origin-top border-b border-line bg-void/95 backdrop-blur-xl transition-[opacity,transform] duration-400 md:hidden ${
          open ? "pointer-events-auto opacity-100" : "pointer-events-none -translate-y-2 opacity-0"
        }`}
      >
        <div className="flex flex-col px-5 py-4">
          {[...LINKS, { href: "/download", label: "Rip a link" }].map((link, i) => (
            <Link
              key={link.href}
              href={link.href}
              className="flex items-center justify-between border-b border-line-soft py-4 text-ink"
            >
              <span className="display text-2xl">{link.label}</span>
              <span className="mono text-[10px] text-ash">0{i + 1}</span>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}

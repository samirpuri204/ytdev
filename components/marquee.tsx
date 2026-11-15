"use client";

import { BRANDS, MORE_SITES } from "@/lib/brands";

export function Marquee({
  items,
  duration = 42,
  reverse = false,
  className = "",
}: {
  items: React.ReactNode[];
  duration?: number;
  reverse?: boolean;
  className?: string;
}) {
  const doubled = [...items, ...items];
  return (
    <div className={`marquee-host relative flex overflow-hidden ${className}`}>
      <div
        className="marquee-track"
        data-direction={reverse ? "reverse" : "forward"}
        style={{ ["--marquee-duration" as string]: `${duration}s` }}
      >
        {doubled.map((item, i) => (
          <div key={i} className="flex shrink-0 items-center">
            {item}
          </div>
        ))}
      </div>
    </div>
  );
}

export function PlatformRail() {
  return (
    <section id="formats" className="relative border-y border-line bg-void-2/40">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-5 py-6 md:px-8">
        <p className="label">the engine reads these, and everything else yt-dlp supports</p>
        <p className="mono text-[10px] text-ash">
          source: <span className="text-acid">yt-dlp/supportedsites.md</span>
        </p>
      </div>

      <div className="border-t border-line-soft py-5">
        <Marquee
          duration={54}
          items={BRANDS.map((brand) => (
            <div key={brand.name} className="group flex items-center gap-3 px-6 md:px-9">
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                aria-hidden="true"
                className="fill-ink/45 transition-fill duration-300 group-hover:fill-acid"
              >
                <path d={brand.path} />
              </svg>
              <span className="mono whitespace-nowrap text-[11px] uppercase tracking-[0.16em] text-ash transition-colors group-hover:text-ink">
                {brand.name}
              </span>
              <span className="hidden text-ash/30 md:inline">/</span>
            </div>
          ))}
        />
      </div>

      <div className="border-t border-line-soft py-4">
        <Marquee
          reverse
          duration={68}
          items={MORE_SITES.map((site) => (
            <span key={site} className="mono whitespace-nowrap px-5 text-[11px] uppercase tracking-[0.2em] text-ash/50">
              {site} <span className="text-acid/40">+</span>
            </span>
          ))}
        />
      </div>
    </section>
  );
}

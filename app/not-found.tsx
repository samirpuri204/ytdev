import Link from "next/link";
import { Footer } from "@/components/footer";

export default function NotFound() {
  return (
    <>
      <section className="relative grid min-h-[80svh] place-items-center border-b border-line pt-[72px]">
        <div className="pointer-events-none absolute inset-0 grid-lines opacity-25" />
        <div className="relative mx-auto max-w-[1200px] px-5 text-center">
          <span className="label">error 404 — nothing at this address</span>
          <h1 className="display mt-5 text-[clamp(5rem,20vw,16rem)] leading-[0.78] text-ink/[0.12]">404</h1>
          <p className="mx-auto mt-4 max-w-[40ch] text-[15px] leading-relaxed text-ash">
            The page is gone, but the engine is still running. Go paste a link instead.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href="/download" className="mono bg-acid px-5 py-3 text-[10px] font-bold uppercase tracking-[0.16em] text-[#07070a]">
              the ripper
            </Link>
            <Link href="/" className="mono border border-line px-5 py-3 text-[10px] uppercase tracking-[0.16em] text-ink transition-colors hover:border-acid hover:text-acid">
              home
            </Link>
          </div>
        </div>
      </section>
      <Footer />
    </>
  );
}

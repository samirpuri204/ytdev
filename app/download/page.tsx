import type { Metadata } from "next";
import { CommandBuilder } from "@/components/command-builder";
import { Footer } from "@/components/footer";

export const metadata: Metadata = {
  title: "Command builder",
  description:
    "Paste a link, pick a quality, copy the ytdev command and run it in your own terminal. No uploads, no size cap, no queue.",
};

export default function DownloadPage() {
  return (
    <>
      <section className="relative min-h-[100svh] border-b border-line pt-[72px]">
        <div className="pointer-events-none absolute inset-0 grid-lines opacity-25" />
        <div className="pointer-events-none absolute left-1/2 top-0 h-[380px] w-[380px] -translate-x-1/2 rounded-full bg-acid/[0.06] blur-[110px]" />

        <div className="relative mx-auto max-w-[1400px] px-5 py-12 md:px-8 md:py-16">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
            <div>
              <span className="label flex items-center gap-2">
                <span className="h-px w-8 bg-acid" /> the command builder
              </span>
              <h1 className="display mt-3 text-[clamp(2.6rem,8vw,6rem)] leading-[0.84]">
                Paste. Copy.
                <br />
                <span className="text-acid">Run it.</span>
              </h1>
            </div>
            <div className="max-w-[38ch] text-[13px] leading-relaxed text-ash">
              <p>
                YTDEV writes the command for you. Your terminal does the downloading, so the file comes
                straight from the source to your disk — no server, no queue, no size cap.
              </p>
              <p className="mt-2 text-ash/60">
                No upload, no server in the middle, no size cap — and nothing about you leaves this page.
              </p>
            </div>
          </div>

          <div className="mt-10">
            <CommandBuilder />
          </div>

          <div className="mt-14 grid gap-px border border-line bg-line sm:grid-cols-3">
            {[
              ["works with", "Anything yt-dlp can read: video pages, shorts, reels, clips, tracks, and the long tail of sites it already supports."],
              ["what you get", "A real .mp4 with audio merged, or a .mp3 at the best available bitrate. Correct container, correct filename."],
              ["what it won't do", "No proxy, no shared account, no datacenter IP to get blocked. If a site refuses, yt-dlp says so in your terminal — you are not queued behind anyone."],
            ].map(([title, body]) => (
              <div key={title} className="bg-void p-5">
                <p className="label text-acid">{title}</p>
                <p className="mt-3 text-[13px] leading-relaxed text-ash">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <Footer />
    </>
  );
}

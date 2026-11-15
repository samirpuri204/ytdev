import { Hero } from "@/components/hero";
import { PlatformRail } from "@/components/marquee";
import { CliSection } from "@/components/cli-section";
import { EngineSection } from "@/components/engine-section";
import { Process } from "@/components/process";
import { Manifesto, Footer } from "@/components/footer";
import { Credits } from "@/components/credits";

export default function Home() {
  return (
    <>
      <Hero />
      <PlatformRail />
      <CliSection />
      <EngineSection />
      <Process />
      <Manifesto />
      <Credits />
      <Footer />
    </>
  );
}

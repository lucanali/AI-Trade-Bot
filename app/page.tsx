import { FAQ } from "../components/landing/FAQ";
import { Features } from "../components/landing/Features";
import { FinalCTA } from "../components/landing/FinalCTA";
import { Footer } from "../components/landing/Footer";
import { Hero } from "../components/landing/Hero";
import { HowItWorks } from "../components/landing/HowItWorks";
import { SlackDemo } from "../components/landing/SlackDemo";
import { StrategyPreview } from "../components/landing/StrategyPreview";

export default function HomePage() {
  return (
    <main className="landing-page">
      <Hero />
      <HowItWorks />
      <Features />
      <SlackDemo />
      <StrategyPreview />
      <FAQ />
      <FinalCTA />
      <Footer />
    </main>
  );
}

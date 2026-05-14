import type { Metadata } from "next";
import { MarketingSubpage } from "../../components/landing/MarketingSubpage";
import { marketingFeatures } from "../../lib/content/marketing";

export const metadata: Metadata = {
  title: "Features — TradeBot AI",
  description: "AI-assisted market scans, human-in-the-loop approvals, encrypted API keys, and direct Binance execution."
};

export default function FeaturesPage() {
  return (
    <MarketingSubpage
      title="Features"
      subtitle="TradeBot AI combines scheduled analysis, transparent reasoning, and explicit approval before any order is sent to your exchange."
    >
      <div className="landing-feature-grid" style={{ marginTop: "0.5rem" }}>
        {marketingFeatures.map(({ title, description, Icon }) => (
          <article key={title} className="landing-feature-card">
            <Icon size={20} aria-hidden />
            <h3>{title}</h3>
            <p>{description}</p>
          </article>
        ))}
      </div>
    </MarketingSubpage>
  );
}

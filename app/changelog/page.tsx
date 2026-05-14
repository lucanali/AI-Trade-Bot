import type { Metadata } from "next";
import { MarketingSubpage } from "../../components/landing/MarketingSubpage";
import { marketingChangelog } from "../../lib/content/marketing";

export const metadata: Metadata = {
  title: "Changelog — TradeBot AI",
  description: "Release history for TradeBot AI: onboarding, dashboard, Slack, and API milestones."
};

export default function ChangelogPage() {
  return (
    <MarketingSubpage
      title="Changelog"
      subtitle="High-level product updates. Version numbers follow semantic-style increments for this codebase."
    >
      <div className="resource-changelog">
        {marketingChangelog.map((entry) => (
          <article key={entry.version} className="resource-changelog-entry">
            <div className="resource-changelog-meta">
              <span className="resource-changelog-version">{entry.version}</span>
              <time className="resource-changelog-date" dateTime={entry.date}>
                {entry.date}
              </time>
            </div>
            <ul>
              {entry.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </MarketingSubpage>
  );
}

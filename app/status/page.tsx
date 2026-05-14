import type { Metadata } from "next";
import { MarketingSubpage } from "../../components/landing/MarketingSubpage";

export const metadata: Metadata = {
  title: "Status — TradeBot AI",
  description: "Subsystem status for the TradeBot AI web app, authenticated APIs, exchange connectivity, and Slack delivery."
};

const areas = [
  {
    title: "Web application",
    body: "Marketing pages, authentication, onboarding, and the trade dashboard UI. If you can load this page, static routing and the Next.js shell are healthy."
  },
  {
    title: "Authenticated APIs",
    body: "Session-protected JSON routes (balances, positions, user Slack ids). Failures here usually mean cookies, middleware, or database connectivity."
  },
  {
    title: "Exchange execution",
    body: "Depends on valid Binance API keys and network reachability to Binance or testnet. Key validation runs during onboarding and on trade paths."
  },
  {
    title: "Slack delivery",
    body: "Requires SLACK_BOT_TOKEN and correctly configured Slack app scopes. Interactive buttons additionally need SLACK_SIGNING_SECRET and a public /api/slack/actions URL."
  }
];

export default function StatusPage() {
  return (
    <MarketingSubpage
      title="System status"
      subtitle="Informative view of major components. This page is not a third-party uptime board; wire external monitoring if you need paging or historical SLAs."
    >
      <div className="resource-status-grid">
        {areas.map((area) => (
          <div key={area.title} className="resource-status-card">
            <h2>
              <span className="resource-status-dot" aria-hidden />
              {area.title}
            </h2>
            <p>{area.body}</p>
          </div>
        ))}
      </div>
      <div className="resource-prose" style={{ marginTop: "2rem" }}>
        <p>
          For production incidents, use your hosting provider’s logs and alerts. If you deployed from source, reproduce failing calls with the same session and inspect server logs for Prisma, Slack, or
          ccxt errors.
        </p>
      </div>
    </MarketingSubpage>
  );
}

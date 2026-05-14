import type { Metadata } from "next";
import { MarketingSubpage } from "../../components/landing/MarketingSubpage";
import { marketingApiRoutes } from "../../lib/content/marketing";

export const metadata: Metadata = {
  title: "API reference — TradeBot AI",
  description: "HTTP routes exposed by the TradeBot AI Next.js app: auth, onboarding, trading, portfolio, monitoring, and Slack interactions."
};

export default function ApiReferencePage() {
  return (
    <MarketingSubpage
      title="API reference"
      subtitle="These routes ship with the application. Most user APIs expect an authenticated session cookie from /api/auth/login. Slack actions use Slack’s signing secret instead."
    >
      <div className="resource-prose">
        <p>
          Base URL is your deployment origin (for local development, typically <code>http://localhost:3000</code>). All paths are relative to that host.
        </p>
      </div>
      <div className="resource-api-table-wrap">
        <table className="resource-api-table">
          <thead>
            <tr>
              <th>Method</th>
              <th>Path</th>
              <th>Summary</th>
            </tr>
          </thead>
          <tbody>
            {marketingApiRoutes.map((row) => (
              <tr key={`${row.method}-${row.path}`}>
                <td>{row.method}</td>
                <td>{row.path}</td>
                <td>{row.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="resource-prose" style={{ marginTop: "1.5rem" }}>
        <p>
          Treat <code>/api/slack/actions</code> as a machine endpoint: configure it in the Slack app’s Interactivity settings, not in the browser. Scanner and monitor test routes may be restricted in
          production—confirm with your deployment’s environment and middleware.
        </p>
      </div>
    </MarketingSubpage>
  );
}

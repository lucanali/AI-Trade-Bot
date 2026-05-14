import type { Metadata } from "next";
import { MarketingSubpage } from "../../../components/landing/MarketingSubpage";

export const metadata: Metadata = {
  title: "Cookie Policy — TradeBot AI",
  description: "Cookies and similar technologies used by TradeBot AI for authentication sessions and optional analytics placeholders."
};

export default function CookiePolicyPage() {
  return (
    <MarketingSubpage
      title="Cookie Policy"
      subtitle="Last updated May 12, 2026. Adjust this text if you add analytics, marketing pixels, or multi-region consent tooling."
    >
      <div className="resource-prose">
        <h2>What cookies are</h2>
        <p>
          Cookies are small text files stored in your browser. They can be “session” cookies (deleted when you close the browser) or “persistent” cookies (stored longer according to their expiry).
        </p>

        <h2>Strictly necessary authentication</h2>
        <p>
          TradeBot AI uses HTTP-only session cookies (or equivalent mechanisms provided by your framework) so the server can recognise you after login. These cookies are required for the product to
          function and do not track you across unrelated sites.
        </p>

        <h2>Slack and exchange integrations</h2>
        <p>
          When you use Slack or Binance, those services may set their own cookies in their domains. This policy covers the TradeBot AI origin only.
        </p>

        <h2>Optional analytics</h2>
        <p>
          The stock codebase does not require third-party marketing cookies. If you embed analytics (for example, Plausible, Segment, or Google Analytics), list the vendor, purpose, retention, and
          lawful basis here, and wire a consent banner where required.
        </p>

        <h2>Managing cookies</h2>
        <p>
          You can delete or block cookies through browser settings. Blocking authentication cookies will prevent signed-in use of the dashboard.
        </p>

        <h2>Updates</h2>
        <p>Operators should bump the “last updated” date when cookie practices change and notify active users if the change is material.</p>
      </div>
    </MarketingSubpage>
  );
}

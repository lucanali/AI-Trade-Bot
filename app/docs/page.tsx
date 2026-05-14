import type { Metadata } from "next";
import Link from "next/link";
import { MarketingSubpage } from "../../components/landing/MarketingSubpage";

export const metadata: Metadata = {
  title: "Documentation — TradeBot AI",
  description: "How to connect Binance, complete onboarding, configure Slack alerts, and use the TradeBot AI dashboard."
};

export default function DocsPage() {
  return (
    <MarketingSubpage
      title="Documentation"
      subtitle="End-to-end overview of accounts, exchange keys, strategy settings, optional Slack, and where to execute or skip trades."
    >
      <div className="resource-prose">
        <h2>Overview</h2>
        <p>
          TradeBot AI is a web application that connects to your Binance account using API keys you provide. An AI pipeline periodically analyses liquid markets and surfaces recommendations. You
          approve or decline each action; the server never treats silence as consent.
        </p>

        <h2>Account and session</h2>
        <p>
          Sign up with email and password, then sign in from the login page. Session handling is cookie-based for authenticated routes such as onboarding, dashboard, and user-specific APIs described
          in the <Link href="/api-reference">API reference</Link>.
        </p>

        <h2>Onboarding</h2>
        <p>
          After authentication, onboarding walks you through: saving a <strong>trade-only</strong> Binance API key and secret (withdrawals disabled), choosing strategy and risk preferences, and
          optionally configuring Slack. You can skip Slack and attach it later from dashboard notification settings.
        </p>
        <ul>
          <li>Use Binance testnet keys when you are experimenting; production keys should follow your org&apos;s key-management policy.</li>
          <li>Keys are encrypted at rest; only the execution service decrypts them when placing validated orders.</li>
        </ul>

        <h2>Dashboard and trading</h2>
        <p>
          The trade dashboard shows open positions, market context, and fresh scanner output. Execute or skip from the UI. If Slack is connected, the same decisions can originate from Slack block
          actions, which hit <code>/api/slack/actions</code> with Slack&apos;s signature verification.
        </p>

        <h2>Slack (optional)</h2>
        <p>
          For alerts in Slack you need the DM channel id with the bot (starts with <code>D</code>) and your member id (<code>U</code>…). See the visual walkthrough on the{" "}
          <Link href="/slack-preview">Slack preview</Link> page.
        </p>

        <h2>Schedules and automation</h2>
        <p>
          Scanner and monitoring jobs run on a server schedule (roughly every thirty minutes for market scans). Exact timing can depend on hosting configuration and queue health—use the{" "}
          <Link href="/status">status</Link> page as a living summary of major subsystems.
        </p>
      </div>
    </MarketingSubpage>
  );
}

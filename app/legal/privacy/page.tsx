import type { Metadata } from "next";
import { MarketingSubpage } from "../../../components/landing/MarketingSubpage";

export const metadata: Metadata = {
  title: "Privacy Policy — TradeBot AI",
  description: "How TradeBot AI approaches personal data, exchange credentials, logs, and your responsibilities when self-hosting."
};

export default function PrivacyPolicyPage() {
  return (
    <MarketingSubpage
      title="Privacy Policy"
      subtitle="Last updated May 12, 2026. This template describes common categories of data the application may process; adapt it with counsel before production use."
    >
      <div className="resource-prose">
        <h2>Who this applies to</h2>
        <p>
          TradeBot AI can be operated as a hosted service or deployed by you on infrastructure you control. The data controller is whoever operates the deployment (for example, your company or
          personal project). This document explains typical processing in the shipped software, not a specific vendor relationship.
        </p>

        <h2>Account information</h2>
        <p>
          Email addresses and password hashes are stored to authenticate users. Passwords should be hashed with strong algorithms as implemented in your application stack; never store plaintext
          passwords.
        </p>

        <h2>Exchange credentials</h2>
        <p>
          API keys and secrets you enter for Binance access are persisted in encrypted form so the server can place trades you approve. Keys should be scoped to trading only and must not include
          withdrawal permissions expected by this product.
        </p>

        <h2>Trading and behavioural data</h2>
        <p>
          Recommendations, approvals, Slack message metadata, and execution outcomes may be logged for auditability and debugging. Retention windows should be defined by your operator policy and
          database maintenance jobs.
        </p>

        <h2>Cookies and sessions</h2>
        <p>
          Session cookies keep you signed in across requests. See the Cookie Policy for categories and controls you may expose in a consent banner if your jurisdiction requires it.
        </p>

        <h2>Third parties</h2>
        <p>
          Slack Technologies and Binance (or Binance testnet) receive data you direct through API calls when those integrations are enabled. Their terms govern their side of processing.
        </p>

        <h2>Your rights</h2>
        <p>
          Depending on applicable law, users may request access, correction, export, or deletion of personal data. Implement or route such requests according to your organisation’s privacy program.
        </p>

        <h2>Contact</h2>
        <p>For privacy requests, contact the operator of the instance you use. If you self-host, you are responsible for publishing a contact channel.</p>
      </div>
    </MarketingSubpage>
  );
}

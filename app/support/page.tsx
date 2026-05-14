import type { Metadata } from "next";
import Link from "next/link";
import { MarketingSubpage } from "../../components/landing/MarketingSubpage";

export const metadata: Metadata = {
  title: "Support — TradeBot AI",
  description: "How to get help with TradeBot AI: documentation, status, FAQ, and escalation paths for hosted or self-managed deployments."
};

export default function SupportPage() {
  return (
    <MarketingSubpage
      title="Support"
      subtitle="Most questions are answered in the docs and FAQ. Use the paths below before opening an operational incident."
    >
      <div className="resource-prose">
        <h2>Self-serve</h2>
        <ul>
          <li>
            <Link href="/docs">Documentation</Link> — onboarding, keys, Slack, and schedules.
          </li>
          <li>
            <Link href="/faq">FAQ</Link> — approvals, cadence, and safety.
          </li>
          <li>
            <Link href="/api-reference">API reference</Link> — route list for integrators.
          </li>
          <li>
            <Link href="/status">Status</Link> — what “healthy” means per subsystem.
          </li>
        </ul>

        <h2>Hosted deployments</h2>
        <p>
          If your organization runs a managed instance, contact the administrator who provisioned your account for credential resets, Slack workspace approval, or exchange key rotation policy.
        </p>

        <h2>Open source or internal IT</h2>
        <p>
          When you build and host the project yourself, support is handled through your own change-management process—review application logs, environment variables, and Slack app configuration
          alongside the documentation above.
        </p>
      </div>
    </MarketingSubpage>
  );
}

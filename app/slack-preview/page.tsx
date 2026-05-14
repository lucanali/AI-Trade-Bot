import type { Metadata } from "next";
import { SlackDemo } from "../../components/landing/SlackDemo";
import { SlackIntegrationGuide } from "../../components/landing/SlackIntegrationGuide";

export const metadata: Metadata = {
  title: "Slack trade alerts — TradeBot AI",
  description:
    "Preview TradeBot Slack recommendations and learn how Slack connects: what you configure in Slack, what you enter in TradeBot, and how button approvals work."
};

export default function SlackPreviewPage() {
  return (
    <main className="landing-page slack-preview-page">
      <SlackDemo />
      <SlackIntegrationGuide />
    </main>
  );
}

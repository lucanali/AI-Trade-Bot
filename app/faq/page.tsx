import type { Metadata } from "next";
import { MarketingSubpage } from "../../components/landing/MarketingSubpage";
import { FaqPageContent } from "../../components/landing/FaqPageContent";

export const metadata: Metadata = {
  title: "FAQ — TradeBot AI",
  description: "Answers about safety, approvals, scan cadence, how recommendations work, and getting started with TradeBot AI."
};

export default function FaqPage() {
  return (
    <MarketingSubpage
      title="Frequently asked questions"
      subtitle="Security, approvals, cadence, and onboarding—practical answers for traders using TradeBot AI."
    >
      <FaqPageContent />
    </MarketingSubpage>
  );
}

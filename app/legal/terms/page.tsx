import type { Metadata } from "next";
import { MarketingSubpage } from "../../../components/landing/MarketingSubpage";

export const metadata: Metadata = {
  title: "Terms of Service — TradeBot AI",
  description: "Terms governing use of TradeBot AI software: not financial advice, risks of crypto trading, and responsibilities of operators and end users."
};

export default function TermsOfServicePage() {
  return (
    <MarketingSubpage
      title="Terms of Service"
      subtitle="Last updated May 12, 2026. Have legal counsel review and replace this template before binding customers."
    >
      <div className="resource-prose">
        <h2>Agreement</h2>
        <p>
          By accessing TradeBot AI on an instance operated for you, you agree to these terms and to any supplementary policies published by that operator (including privacy and acceptable use). If you
          disagree, stop using the service.
        </p>

        <h2>Not financial advice</h2>
        <p>
          Outputs are informational and analytical. Nothing on the platform constitutes investment, tax, or legal advice. You alone decide whether to submit orders to an exchange.
        </p>

        <h2>Risk disclosure</h2>
        <p>
          Digital asset markets are volatile and may become illiquid. Automated or semi-automated tools can misinterpret data or experience outages. You can lose some or all of the capital you deploy.
        </p>

        <h2>Eligibility and compliance</h2>
        <p>
          You represent that you are legally permitted to trade crypto in your jurisdiction and that API keys you supply comply with your exchange agreements. You must not use the product to violate
          sanctions, launder funds, or circumvent exchange rules.
        </p>

        <h2>Accounts and security</h2>
        <p>
          You are responsible for safeguarding login credentials and Slack workspaces connected to your account. Notify your operator promptly if you suspect unauthorised access.
        </p>

        <h2>Software changes</h2>
        <p>
          Features and APIs may change over time. Operators should communicate material changes; users should review release notes or changelog where provided.
        </p>

        <h2>Disclaimer of warranties</h2>
        <p>
          The software is provided on an “as is” and “as available” basis to the maximum extent permitted by law. Operators may offer separate warranties in a written agreement.
        </p>

        <h2>Limitation of liability</h2>
        <p>
          To the extent permitted by law, neither the open-source authors nor your instance operator is liable for indirect, incidental, special, consequential, or punitive damages, or for loss of
          profits, data, or goodwill, arising from use of the platform or trading losses.
        </p>

        <h2>Governing law</h2>
        <p>Insert governing law and venue clauses appropriate to the contracting entity that operates your deployment.</p>
      </div>
    </MarketingSubpage>
  );
}

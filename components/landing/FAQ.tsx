"use client";

import { motion } from "framer-motion";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../ui/accordion";

const faqs = [
  {
    q: "Is my money safe?",
    a: "Yes. Trade-only API keys cannot withdraw funds, and credentials are encrypted end-to-end."
  },
  {
    q: "How do I approve or execute trades?",
    a: "TradeBot offers both: direct execution and approval from the dashboard, or the Slack bot when Slack is connected. Use whichever flow you prefer—they stay in sync."
  },
  {
    q: "How often are recommendations refreshed?",
    a: "The AI reviews markets on a regular cadence—about every 30 minutes—so new recommendations and context appear without overwhelming you."
  },
  {
    q: "How does the AI decide what to trade?",
    a: "The AI reads live prices, news headlines, and market sentiment for top liquid assets and picks the best risk-adjusted opportunity."
  },
  {
    q: "How do I get started?",
    a:
      "Create an account, generate a trade-only Binance API key, paste it into TradeBot, and activate the bot. Slack is optional: connect it only if you want notifications and approvals in Slack; otherwise use the dashboard alone."
  }
];

export function FAQ() {
  return (
    <section id="faq" className="landing-section">
      <div className="landing-container landing-faq">
        <motion.h2 className="landing-section-title" initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
          Frequently Asked Questions
        </motion.h2>
        <Accordion type="single" collapsible className="landing-faq-accordion">
          {faqs.map((faq, index) => (
            <AccordionItem key={faq.q} value={`item-${index}`}>
              <AccordionTrigger>{faq.q}</AccordionTrigger>
              <AccordionContent>{faq.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}

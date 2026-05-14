"use client";

import { motion } from "framer-motion";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../ui/accordion";

const faqs = [
  {
    q: "Is my money safe?",
    a: "Yes. We use trade-only API keys that cannot withdraw funds and we encrypt credentials end-to-end."
  },
  {
    q: "Does the bot trade automatically?",
    a: "No. Every trade requires your approval in Slack before anything executes."
  },
  {
    q: "What exchanges do you support?",
    a: "Binance is supported in the first version, with more exchanges coming soon."
  },
  {
    q: "How does Claude decide what to trade?",
    a: "Claude reads live prices, news headlines, and market sentiment for top liquid assets and picks the best risk-adjusted opportunity."
  },
  {
    q: "Can I lose money?",
    a: "Yes. Crypto trading always carries risk. The bot analyses data but cannot guarantee profits."
  },
  {
    q: "How do I get started?",
    a: "Create your account, generate a trade-only Binance API key, paste it into TradeBot, connect Slack, and activate your bot."
  }
];

export function FAQ() {
  return (
    <section className="landing-section">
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

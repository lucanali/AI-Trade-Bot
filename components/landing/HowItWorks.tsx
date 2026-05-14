"use client";

import { motion } from "framer-motion";
import { BellRing, Bot, KeyRound, SlidersHorizontal } from "lucide-react";

const steps = [
  {
    title: "Connect Your Exchange",
    description:
      "Generate a trade-only API key on Binance and paste it into TradeBot. We never see your password and can never withdraw funds.",
    icon: KeyRound
  },
  {
    title: "Set Your Preferences",
    description:
      "Choose your risk profile, trading budget, preferred assets, and how much loss you can tolerate before the bot stops.",
    icon: SlidersHorizontal
  },
  {
    title: "Claude Analyses The Market",
    description:
      "Every 30 minutes our AI reads live prices, news, and market sentiment for your assets and picks the best opportunity.",
    icon: Bot
  },
  {
    title: "You Approve On Slack",
    description:
      "We send you a recommendation with full reasoning. Tap Yes and the trade executes. Tap No and we keep watching.",
    icon: BellRing
  }
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="landing-section">
      <div className="landing-container">
        <motion.h2 className="landing-section-title" initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
          How It Works
        </motion.h2>
        <div className="landing-accent-line" />
        <div className="landing-steps-grid">
          {steps.map((step, index) => (
            <motion.article
              key={step.title}
              className="landing-step-card"
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: index * 0.08 }}
            >
              <div className="landing-step-number">0{index + 1}</div>
              <step.icon className="landing-step-icon" />
              <h3>{step.title}</h3>
              <p>{step.description}</p>
              {index < steps.length - 1 ? <div className="landing-step-dash" /> : null}
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

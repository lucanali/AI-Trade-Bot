"use client";

import { motion } from "framer-motion";
import { Bot, FileSearch, Landmark, ShieldCheck, SlidersHorizontal, Wallet } from "lucide-react";

const features = [
  {
    title: "AI Powered Analysis",
    description:
      "AI reads live market data, news, and sentiment across the top 20 liquid assets every 30 minutes.",
    icon: Bot
  },
  {
    title: "You Stay In Control",
    description: "Every single trade requires your approval via Slack before anything executes. No surprises.",
    icon: SlidersHorizontal
  },
  {
    title: "Bank Level Security",
    description:
      "API keys are encrypted with AES-256. Only trade permissions are requested—withdrawals are never enabled.",
    icon: ShieldCheck
  },
  {
    title: "Real Exchange Integration",
    description: "Trades execute directly inside the Binance account. Funds are never held in custody by TradeBot.",
    icon: Wallet
  },
  {
    title: "Full Audit Trail",
    description:
      "Every action the bot takes is logged with a timestamp, AI reasoning, and the outcome. Nothing hidden.",
    icon: FileSearch
  },
  {
    title: "Instant Kill Switch",
    description: "Pause all bot activity with one click at any time from your dashboard. You are always in control.",
    icon: Landmark
  }
];

export function Features() {
  return (
    <section id="features" className="landing-section">
      <div className="landing-container">
        <motion.h2 className="landing-section-title" initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
          Everything You Need To Trade Smarter
        </motion.h2>
        <div className="landing-feature-grid">
          {features.map((feature, index) => (
            <motion.article
              key={feature.title}
              className="landing-feature-card"
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.45, delay: index * 0.06 }}
            >
              <feature.icon size={20} />
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

"use client";

import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { BellRing, Bot, KeyRound, MousePointerClick, SlidersHorizontal } from "lucide-react";
import { cn } from "../../lib/utils";

type HowItWorksStep = {
  title: string;
  description: string;
  icon: LucideIcon;
  optional?: boolean;
};

const steps: HowItWorksStep[] = [
  {
    title: "Connect Your Exchange",
    description:
      "Generate a trade-only API key on Binance and paste it into TradeBot. Exchange login passwords are not collected, and a trade-only key cannot withdraw funds.",
    icon: KeyRound
  },
  {
    title: "Set Your Preferences",
    description:
      "Choose your risk profile, trading budget, preferred assets, and how much loss you can tolerate before the bot stops.",
    icon: SlidersHorizontal
  },
  {
    title: "AI Analyses The Market",
    description:
      "AI reads live prices, news, and market sentiment for your assets and picks the best opportunity on every run.",
    icon: Bot
  },
  {
    title: "Review Recommendations & Trade",
    description:
      "Every 30 minutes fresh recommendations appear in the dashboard with full reasoning. Click Trade to execute like any normal order—or skip and monitoring continues.",
    icon: MousePointerClick
  },
  {
    title: "You Approve On Slack",
    description:
      "With Slack connected, recommendations can also arrive there: tap Yes to execute or No to pass. Without Slack, approval and trading stay entirely inside TradeBot.",
    icon: BellRing,
    optional: true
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
              className={cn("landing-step-card", step.optional && "landing-step-card--optional")}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: index * 0.08 }}
            >
              {step.optional ? (
                <span className="landing-step-optional" aria-label="Optional step">
                  Optional
                </span>
              ) : null}
              <div className="landing-step-number">0{index + 1}</div>
              <step.icon className="landing-step-icon" aria-hidden />
              <div className="landing-step-title-block">
                <h3 className="landing-step-heading">{step.title}</h3>
              </div>
              <p className="landing-step-body">{step.description}</p>
              {index < steps.length - 1 ? <div className="landing-step-dash" /> : null}
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

"use client";

import { motion } from "framer-motion";
import { BellRing, BrainCircuit, ChartCandlestick, ShieldCheck, TimerReset, Workflow } from "lucide-react";

const highlights = [
  {
    title: "AI Market Context",
    copy: "Live price action, sentiment shifts, and volatility zones are summarized into one clean trading context.",
    icon: BrainCircuit
  },
  {
    title: "Risk-First Decisions",
    copy: "Every recommendation includes stop-loss logic, position sizing guidance, and confidence levels before execution.",
    icon: ShieldCheck
  },
  {
    title: "Instant Slack Approval",
    copy: "Approve or skip trade ideas directly in Slack while TradeBot keeps monitoring the market for better setups.",
    icon: BellRing
  }
];

const stats = [
  { label: "Signals generated daily", value: "2.4K+" },
  { label: "Avg response time", value: "< 3s" },
  { label: "Uptime monitoring", value: "99.9%" }
];

const timeline = [
  { title: "Market scan", icon: ChartCandlestick },
  { title: "Strategy check", icon: Workflow },
  { title: "Approval & execute", icon: TimerReset }
];

export function StrategyPreview() {
  return (
    <section className="landing-section landing-section-sm">
      <div className="landing-container">
        <motion.div
          className="landing-custom-block"
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
        >
          <div className="landing-custom-head">
            <h2>Built for disciplined AI trading</h2>
            <p>
              TradeBot focuses on repeatable process: observe the market, validate risk, then execute only when you
              approve.
            </p>
          </div>

          <div className="landing-custom-stats">
            {stats.map((item) => (
              <div key={item.label} className="landing-custom-stat">
                <strong>{item.value}</strong>
                <span>{item.label}</span>
              </div>
            ))}
          </div>

          <div className="landing-custom-grid">
            {highlights.map((item, index) => (
              <motion.article
                key={item.title}
                className="landing-custom-card"
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.35, delay: index * 0.08 }}
              >
                <item.icon size={18} />
                <h3>{item.title}</h3>
                <p>{item.copy}</p>
              </motion.article>
            ))}
          </div>

          <div className="landing-custom-timeline">
            {timeline.map((item, index) => (
              <div key={item.title} className="landing-custom-step">
                <item.icon size={14} />
                <span>{item.title}</span>
                {index < timeline.length - 1 ? <i /> : null}
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}

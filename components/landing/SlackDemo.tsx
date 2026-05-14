"use client";

import { motion } from "framer-motion";
import { CheckCircle2, MessageSquare, XCircle } from "lucide-react";

export function SlackDemo() {
  return (
    <section className="landing-section">
      <div className="landing-container">
        <motion.h2 className="landing-section-title" initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
          Live Slack Recommendation Demo
        </motion.h2>
        <motion.div
          className="landing-slack-card"
          initial={{ opacity: 0, y: 28 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.55 }}
        >
          <div className="landing-slack-header">
            <div className="landing-slack-avatar">TB</div>
            <div>
              <strong>TradeBot AI</strong>
              <p>#trade-signals - 2:31 PM</p>
            </div>
          </div>
          <div className="landing-slack-message">
            <MessageSquare size={16} />
            <p>
              <strong>BTC/USDT opportunity detected.</strong> AI analysis recommends buying BTC.
              <br />
              Reasoning - BTC is showing strong momentum with ETF inflow at a record high today and fear and greed
              index at 72.
              <br />
              Confidence <strong>78%</strong>. Amount - <strong>50 USDT</strong>.
            </p>
          </div>
          <div className="landing-slack-actions">
            <button type="button" className="landing-slack-yes">
              <CheckCircle2 size={16} />
              Yes Execute
            </button>
            <button type="button" className="landing-slack-no">
              <XCircle size={16} />
              Skip
            </button>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

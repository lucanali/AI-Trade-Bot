"use client";

import { motion } from "framer-motion";
import { Bot, Coins, FileCode2, Zap } from "lucide-react";

const stack = [
  { label: "Anthropic Claude", icon: Bot },
  { label: "Binance", icon: Coins },
  { label: "Next.js", icon: Zap },
  { label: "TypeScript", icon: FileCode2 }
];

export function TechStack() {
  return (
    <section className="landing-section landing-section-sm">
      <div className="landing-container">
        <motion.div className="landing-tech-row" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
          {stack.map((item) => (
            <div key={item.label} className="landing-tech-item">
              <item.icon size={16} />
              <span>{item.label}</span>
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

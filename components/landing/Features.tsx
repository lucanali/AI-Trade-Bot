"use client";

import { motion } from "framer-motion";
import { marketingFeatures } from "../../lib/content/marketing";

export function Features() {
  return (
    <section id="features" className="landing-section">
      <div className="landing-container">
        <motion.h2 className="landing-section-title" initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
          Everything You Need To Trade Smarter
        </motion.h2>
        <div className="landing-feature-grid">
          {marketingFeatures.map((feature, index) => (
            <motion.article
              key={feature.title}
              className="landing-feature-card"
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.45, delay: index * 0.06 }}
            >
              <feature.Icon size={20} />
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

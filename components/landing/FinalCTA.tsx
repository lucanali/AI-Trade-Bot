"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Button } from "../ui/button";

export function FinalCTA() {
  return (
    <section className="landing-section landing-final-cta-wrap">
      <div className="landing-container">
        <motion.div className="landing-final-cta" initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
          <h2>Ready To Let AI Trade For You</h2>
          <p>Join traders already using TradeBot AI on Binance Testnet.</p>
          <Button asChild className="landing-cta-primary">
            <Link href="/trade">Start Trading Free</Link>
          </Button>
        </motion.div>
      </div>
    </section>
  );
}

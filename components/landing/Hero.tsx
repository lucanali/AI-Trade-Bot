"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Sparkles, TrendingUp } from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";

export function Hero() {
  return (
    <section className="landing-hero">
      <div className="landing-grid-overlay" />
      <div className="landing-container landing-hero-content">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
          <Badge className="landing-powered-badge">
            <Sparkles size={14} />
            Powered by Claude AI
          </Badge>
        </motion.div>

        <motion.h1
          className="landing-hero-title"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.1 }}
        >
          Let <span className="landing-gradient-text">AI Trade</span>
          <br />
          Crypto For You
        </motion.h1>

        <motion.p
          className="landing-hero-subtitle"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.2 }}
        >
          Connect your Binance account, set your goals, and let Claude AI analyse live markets and recommend trades
          directly to your Slack. You approve, it executes.
        </motion.p>

        <motion.div
          className="landing-hero-actions"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.3 }}
        >
          <Button asChild className="landing-cta-primary">
            <Link href="/trade">Start Trading Free</Link>
          </Button>
          <Button variant="outline" className="landing-cta-secondary">
            Watch How It Works
          </Button>
        </motion.div>

        <motion.p
          className="landing-social-proof"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.7, delay: 0.4 }}
        >
          <TrendingUp size={14} />
          <span>
            <strong>124,320+</strong> trades analysed on Binance Testnet
          </span>
        </motion.p>
      </div>
    </section>
  );
}

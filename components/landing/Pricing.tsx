"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";

const tiers = [
  {
    name: "Starter",
    price: "Free",
    features: ["Up to 5 trades per day", "Binance Testnet sandbox", "Single asset monitoring", "Slack notifications"],
    href: "/trade"
  },
  {
    name: "Pro",
    price: "$29 / month",
    popular: true,
    features: [
      "Unlimited trades",
      "Real Binance trading",
      "Up to 10 assets monitored",
      "Priority analysis every 15 minutes",
      "Email and Slack notifications",
      "Full audit trail"
    ],
    href: "/trade"
  },
  {
    name: "Enterprise",
    price: "Contact us",
    features: [
      "Unlimited everything",
      "Multiple exchange support",
      "Custom analysis frequency",
      "API access",
      "Dedicated support"
    ]
  }
];

export function Pricing() {
  return (
    <section id="pricing" className="landing-section">
      <div className="landing-container">
        <motion.h2 className="landing-section-title" initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
          Pricing
        </motion.h2>
        <div className="landing-pricing-grid">
          {tiers.map((tier, index) => (
            <motion.div
              key={tier.name}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: index * 0.08 }}
            >
              <Card className={`landing-price-card ${tier.popular ? "landing-price-popular" : ""}`}>
                <CardHeader>
                  <div className="landing-price-header">
                    <CardTitle>{tier.name}</CardTitle>
                    {tier.popular ? <span className="landing-price-badge">Most Popular</span> : null}
                  </div>
                  <p className="landing-price-value">{tier.price}</p>
                </CardHeader>
                <CardContent className="landing-price-content">
                  {tier.features.map((feature) => (
                    <p key={feature} className="landing-price-feature">
                      <Check size={16} />
                      {feature}
                    </p>
                  ))}
                  {tier.href ? (
                    <Button asChild className={tier.popular ? "landing-cta-primary" : "landing-cta-secondary"}>
                      <Link href={tier.href}>Get Started</Link>
                    </Button>
                  ) : (
                    <Button variant="outline" className="landing-cta-secondary">
                      Contact Sales
                    </Button>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

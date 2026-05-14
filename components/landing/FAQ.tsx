"use client";

import { motion } from "framer-motion";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../ui/accordion";
import { marketingFaqs } from "../../lib/content/marketing";

export function FAQ() {
  return (
    <section id="faq" className="landing-section">
      <div className="landing-container landing-faq">
        <motion.h2 className="landing-section-title" initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
          Frequently Asked Questions
        </motion.h2>
        <Accordion type="single" collapsible className="landing-faq-accordion">
          {marketingFaqs.map((faq, index) => (
            <AccordionItem key={faq.q} value={`item-${index}`}>
              <AccordionTrigger>{faq.q}</AccordionTrigger>
              <AccordionContent>{faq.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}

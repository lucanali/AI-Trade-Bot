"use client";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../ui/accordion";
import { marketingFaqs } from "../../lib/content/marketing";

export function FaqPageContent() {
  return (
    <Accordion type="single" collapsible className="landing-faq-accordion resource-faq-accordion">
      {marketingFaqs.map((faq, index) => (
        <AccordionItem key={faq.q} value={`item-${index}`}>
          <AccordionTrigger>{faq.q}</AccordionTrigger>
          <AccordionContent>{faq.a}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

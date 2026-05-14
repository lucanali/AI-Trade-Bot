import type { ReactNode } from "react";

type MarketingSubpageProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
};

export function MarketingSubpage({ title, subtitle, children }: MarketingSubpageProps) {
  return (
    <main className="landing-page">
      <section className="landing-section landing-section-sm">
        <div className="landing-container">
          <h1 className="resource-page-title">{title}</h1>
          {subtitle ? <p className="resource-page-lead">{subtitle}</p> : null}
          <div className="resource-page-body">{children}</div>
        </div>
      </section>
    </main>
  );
}

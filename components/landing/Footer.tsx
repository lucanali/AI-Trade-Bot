import Link from "next/link";
import { Globe, Landmark, Zap } from "lucide-react";

export function Footer() {
  return (
    <footer className="landing-footer">
      <div className="landing-container landing-footer-grid">
        <div>
          <Link href="/" className="landing-logo">
            <Zap size={16} />
            <span>TradeBot AI</span>
          </Link>
          <p className="landing-footer-copy">
            AI-powered crypto trade recommendations with human approval before execution.
          </p>
          <div className="landing-footer-social" aria-hidden="true">
            <span className="landing-footer-social-icon">
              <Globe size={16} />
            </span>
            <span className="landing-footer-social-icon">
              <Landmark size={16} />
            </span>
          </div>
        </div>
        <div>
          <h4>Product</h4>
          <Link href="/trade">Dashboard</Link>
          <Link href="/features">Features</Link>
          <Link href="/faq">FAQ</Link>
          <Link href="/changelog">Changelog</Link>
        </div>
        <div>
          <h4>Resources</h4>
          <Link href="/docs">Documentation</Link>
          <Link href="/api-reference">API Reference</Link>
          <Link href="/status">Status</Link>
          <Link href="/support">Support</Link>
        </div>
        <div>
          <h4>Legal</h4>
          <Link href="/legal/privacy">Privacy Policy</Link>
          <Link href="/legal/terms">Terms of Service</Link>
          <Link href="/legal/cookies">Cookie Policy</Link>
        </div>
      </div>
      <div className="landing-footer-bottom">
        <div className="landing-container">
          <p>© {new Date().getFullYear()} TradeBot AI. Not financial advice. Crypto trading involves risk.</p>
        </div>
      </div>
    </footer>
  );
}

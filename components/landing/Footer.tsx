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
          <div className="landing-footer-social">
            <a href="https://twitter.com" target="_blank" rel="noreferrer">
              <Globe size={16} />
            </a>
            <a href="https://github.com" target="_blank" rel="noreferrer">
              <Landmark size={16} />
            </a>
          </div>
        </div>
        <div>
          <h4>Product</h4>
          <Link href="/trade">Dashboard</Link>
          <Link href="#features">Features</Link>
          <Link href="#pricing">Pricing</Link>
          <Link href="#">Changelog</Link>
        </div>
        <div>
          <h4>Resources</h4>
          <Link href="#">Documentation</Link>
          <Link href="#">API Reference</Link>
          <Link href="#">Status</Link>
          <Link href="#">Support</Link>
        </div>
        <div>
          <h4>Legal</h4>
          <Link href="#">Privacy Policy</Link>
          <Link href="#">Terms of Service</Link>
          <Link href="#">Cookie Policy</Link>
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

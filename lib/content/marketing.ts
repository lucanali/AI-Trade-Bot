import type { LucideIcon } from "lucide-react";
import { Bot, FileSearch, Landmark, ShieldCheck, SlidersHorizontal, Wallet } from "lucide-react";

export type MarketingFeature = {
  title: string;
  description: string;
  Icon: LucideIcon;
};

export const marketingFeatures: MarketingFeature[] = [
  {
    title: "AI Powered Analysis",
    description:
      "AI reads live market data, news, and sentiment across the top 20 liquid assets on a regular scan cadence (about every 30 minutes).",
    Icon: Bot
  },
  {
    title: "You Stay In Control",
    description:
      "Trades require your explicit approval in the web dashboard or, when configured, via Slack actions—nothing executes without you.",
    Icon: SlidersHorizontal
  },
  {
    title: "Bank Level Security",
    description:
      "API keys are encrypted. Only trade permissions are requested—withdrawals are never enabled on the keys TradeBot expects.",
    Icon: ShieldCheck
  },
  {
    title: "Real Exchange Integration",
    description:
      "Orders are sent to your connected Binance account. TradeBot does not custody balances; funds stay at the exchange.",
    Icon: Wallet
  },
  {
    title: "Full Audit Trail",
    description:
      "Recommendations, approvals, and executions are tied to timestamps and reasoning so you can review what happened and when.",
    Icon: FileSearch
  },
  {
    title: "Instant Kill Switch",
    description:
      "Pause automated flows from the dashboard when you want a break. You can resume when you are ready.",
    Icon: Landmark
  }
];

export type MarketingFaq = { q: string; a: string };

export const marketingFaqs: MarketingFaq[] = [
  {
    q: "Is my money safe?",
    a: "TradeBot is built around trade-only API keys that cannot withdraw funds, and stored secrets are encrypted. You should still follow exchange best practices and only enable permissions you are comfortable with."
  },
  {
    q: "How do I approve or execute trades?",
    a: "Use the in-app dashboard to review recommendations and confirm trades. If Slack is connected, you can also approve or skip from Slack; both paths respect the same checks."
  },
  {
    q: "How often are recommendations refreshed?",
    a: "The scanner and portfolio flows run on a schedule—about every 30 minutes—so you get fresh context without constant noise."
  },
  {
    q: "How does the AI decide what to trade?",
    a: "Models consume live prices, headlines, and sentiment-style signals for liquid markets, then surface a ranked opportunity with human-readable reasoning. Final execution always waits on you."
  },
  {
    q: "How do I get started?",
    a: "Create an account, connect a trade-only Binance API key through onboarding, set strategy preferences, and optionally wire Slack. Slack is optional if you prefer to stay entirely in the browser."
  }
];

export type ChangelogEntry = {
  version: string;
  date: string;
  items: string[];
};

export const marketingChangelog: ChangelogEntry[] = [
  {
    version: "0.4.0",
    date: "2026-05-01",
    items: [
      "Slack preview and integration guide page for clearer expectations before connecting alerts.",
      "Portfolio notifications and scanner hooks aligned with monitored positions."
    ]
  },
  {
    version: "0.3.0",
    date: "2026-04-12",
    items: [
      "Onboarding flow for exchange keys, strategy presets, and optional Slack channel and member IDs.",
      "Dashboard trade shell with open positions and market context sidebar."
    ]
  },
  {
    version: "0.2.0",
    date: "2026-03-20",
    items: [
      "Authenticated API routes for balances, positions, and user Slack settings.",
      "Encrypted storage for exchange credentials."
    ]
  },
  {
    version: "0.1.0",
    date: "2026-02-01",
    items: ["Initial landing experience, authentication, and Binance testnet wiring."]
  }
];

export type ApiRouteDoc = {
  method: string;
  path: string;
  summary: string;
};

export const marketingApiRoutes: ApiRouteDoc[] = [
  { method: "POST", path: "/api/auth/login", summary: "Email/password session login." },
  { method: "POST", path: "/api/auth/signup", summary: "Register a new account." },
  { method: "POST", path: "/api/auth/logout", summary: "End the current session." },
  { method: "GET", path: "/api/auth/me", summary: "Return the signed-in user profile." },
  { method: "GET", path: "/api/balance", summary: "Quote balances for the connected exchange account." },
  { method: "GET", path: "/api/user/positions", summary: "List open positions for the current user." },
  { method: "GET", path: "/api/user/trades", summary: "Recent trade history." },
  { method: "GET", path: "/api/user/stats", summary: "Aggregated trading stats." },
  { method: "GET", path: "/api/user/slack", summary: "Read Slack channel and member ids for notifications." },
  { method: "POST", path: "/api/user/slack", summary: "Update Slack routing ids after onboarding." },
  { method: "GET", path: "/api/onboarding/status", summary: "Onboarding checklist state." },
  { method: "POST", path: "/api/onboarding/exchange", summary: "Save exchange API credentials (encrypted)." },
  { method: "POST", path: "/api/onboarding/strategy", summary: "Persist strategy and risk preferences." },
  { method: "POST", path: "/api/onboarding/complete", summary: "Mark onboarding finished." },
  { method: "POST", path: "/api/trade", summary: "Submit a trade intent from the dashboard." },
  { method: "POST", path: "/api/sell", summary: "Close or reduce a position per validated rules." },
  { method: "POST", path: "/api/portfolio/analyse", summary: "Trigger portfolio analysis pipeline." },
  { method: "POST", path: "/api/portfolio/notify", summary: "Send portfolio summary notifications." },
  { method: "GET", path: "/api/portfolio/report", summary: "Fetch latest portfolio report payload." },
  { method: "POST", path: "/api/scanner/trigger", summary: "Ad-hoc opportunity scan (guarded / privileged)." },
  { method: "POST", path: "/api/monitor/cycle", summary: "Run monitoring cycle for open positions." },
  { method: "POST", path: "/api/monitor/test", summary: "Diagnostic monitor invocation." },
  { method: "POST", path: "/api/slack/actions", summary: "Slack interactive payload endpoint (signature verified)." }
];

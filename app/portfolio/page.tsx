"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bell,
  BarChart3,
  Check,
  ChevronRight,
  Clock3,
  Layers,
  Loader2,
  LogOut,
  RefreshCw,
  Sparkles,
  Star,
  TrendingUp,
  Zap
} from "lucide-react";
import { ProtectedRoute } from "../../components/auth/ProtectedRoute";
import { Button } from "../../components/ui/button";
import { useAuth } from "../../lib/context/AuthContext";
import { apiCall } from "../../lib/api";
import {
  type PortfolioAssetAnalysis,
  type PortfolioBestOpportunity,
  usePortfolioReport
} from "../../hooks/usePortfolioReport";
import { formatRelativeTime } from "../../components/trade/types";

const STEPS = [
  "Connecting to Binance",
  "Fetching your balances",
  "Selecting assets to analyse",
  "Gathering market data",
  "Reading latest news",
  "Asking Claude AI",
  "Preparing your report"
];

function statusColors(status: PortfolioAssetAnalysis["status"]) {
  if (status === "Opportunity") {
    return { bg: "rgba(34,197,94,0.06)", text: "#74c69d", border: "rgba(34,197,94,0.18)", accent: "rgba(34,197,94,0.55)" };
  }
  if (status === "Hold") {
    return { bg: "rgba(245,158,11,0.08)", text: "#fcd34d", border: "rgba(245,158,11,0.24)", accent: "#d97706" };
  }
  if (status === "Avoid") {
    return { bg: "rgba(239,68,68,0.08)", text: "#fca5a5", border: "rgba(239,68,68,0.24)", accent: "#dc2626" };
  }
  return { bg: "rgba(59,130,246,0.06)", text: "#8ab4f8", border: "rgba(59,130,246,0.18)", accent: "rgba(59,130,246,0.52)" };
}

function actionColors(action: PortfolioAssetAnalysis["action"]) {
  if (action === "Buy") return { bg: "rgba(34,197,94,0.06)", text: "#74c69d", border: "rgba(34,197,94,0.18)" };
  if (action === "Avoid") return { bg: "rgba(239,68,68,0.08)", text: "#fca5a5", border: "rgba(239,68,68,0.25)" };
  if (action === "Deploy") return { bg: "rgba(59,130,246,0.06)", text: "#8ab4f8", border: "rgba(59,130,246,0.18)" };
  return { bg: "rgba(255,255,255,0.03)", text: "#a1a1aa", border: "rgba(255,255,255,0.1)" };
}

function confidenceColor(confidence: number): string {
  if (confidence > 75) return "#74c69d";
  if (confidence >= 50) return "#fcd34d";
  return "#fca5a5";
}

function formatMoney(value: number, maximumFractionDigits = 2): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits
  }).format(value);
}

export default function PortfolioPage() {
  return (
    <ProtectedRoute>
      <PortfolioPageContent />
    </ProtectedRoute>
  );
}

function PortfolioPageContent() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { report, isLoading, isGenerating, error, generateReport, lastGenerated } = usePortfolioReport();
  const [stepIndex, setStepIndex] = useState(0);
  const [dismissedBest, setDismissedBest] = useState(false);
  const [sendingSlack, setSendingSlack] = useState(false);
  const [slackSent, setSlackSent] = useState(false);
  const [slackError, setSlackError] = useState<string | null>(null);
  const [riskProfile, setRiskProfile] = useState("moderate");

  useEffect(() => {
    if (!isGenerating) return;
    const timer = window.setInterval(() => setStepIndex((s) => (s + 1) % STEPS.length), 2000);
    return () => window.clearInterval(timer);
  }, [isGenerating]);

  useEffect(() => {
    if (!report) return;
    setDismissedBest(false);
    setSlackSent(false);
    setSlackError(null);
  }, [report]);

  useEffect(() => {
    const loadRiskProfile = async () => {
      try {
        const res = await apiCall("/api/onboarding/strategy", { method: "GET", logout });
        if (!res.ok) return;
        const data = (await res.json()) as {
          strategy?: { riskProfile?: string };
        };
        if (data.strategy?.riskProfile) {
          setRiskProfile(data.strategy.riskProfile);
        }
      } catch {
        // Ignore non-critical sidebar meta failure.
      }
    };
    void loadRiskProfile();
  }, [logout]);

  const generatedText = useMemo(
    () => (lastGenerated ? `Generated ${formatRelativeTime(lastGenerated)}` : "No report generated yet"),
    [lastGenerated]
  );

  const userInitial = useMemo(() => {
    const n = user?.name?.trim();
    if (!n) return "T";
    return n.slice(0, 1).toUpperCase();
  }, [user?.name]);

  const placeOrder = (best: PortfolioBestOpportunity) => {
    const fromAssetRaw = (best as PortfolioBestOpportunity & { fromAsset?: string }).fromAsset;
    const toAssetRaw =
      (best as PortfolioBestOpportunity & { toAsset?: string }).toAsset ||
      best.asset;
    const fromAsset = (fromAssetRaw || "USDT").toUpperCase();
    const toAsset = (toAssetRaw || best.asset || "").toUpperCase();
    const fromAmountRaw = (best as PortfolioBestOpportunity & { fromAmount?: number }).fromAmount;
    const fromAmount =
      typeof fromAmountRaw === "number" && Number.isFinite(fromAmountRaw) && fromAmountRaw > 0
        ? fromAmountRaw
        : best.suggestedAmount;
    const isSwap = Boolean(fromAsset && !["USDT", "USDC"].includes(fromAsset));
    const stableQuote = fromAsset === "USDC" ? "USDC" : "USDT";
    const prompt = isSwap
      ? `swap ${fromAmount} ${fromAsset} into ${toAsset} for maximum profit`
      : `invest ${best.suggestedAmount} ${fromAsset || stableQuote} in ${toAsset || best.asset} for maximum profit`;

    const params = new URLSearchParams({
      prompt,
      asset: toAsset || best.asset,
      amount: String(isSwap ? fromAmount : best.suggestedAmount),
      quote: isSwap ? fromAsset : stableQuote
    });
    if (report?.id) {
      params.set("reportId", report.id);
    }
    router.push(`/trade?${params.toString()}`);
  };

  const sendToSlack = async () => {
    setSendingSlack(true);
    setSlackError(null);
    try {
      const res = await apiCall("/api/portfolio/notify", {
        method: "POST",
        logout
      });
      if (!res.ok) {
        setSlackError("Failed to send — please try again.");
        return;
      }
      setSlackSent(true);
      window.setTimeout(() => setSlackSent(false), 3000);
    } catch {
      setSlackError("Failed to send — please try again.");
    } finally {
      setSendingSlack(false);
    }
  };

  return (
    <div className="trade-v2-page">
      <div className="pro-topbar-bleed">
        <div className="landing-container">
          <section className="pro-topbar">
            <div className="pro-topbar-left">
              <Link href="/" className="pro-logo">
                <Zap size={15} />
                TradeBot AI
              </Link>
              <div className="pro-nav-links">
                <Link href="/trade" className="pro-nav-link">Trade</Link>
                <Link href="/portfolio" className="pro-nav-link active">Portfolio</Link>
              </div>
            </div>
            <div className="pro-topbar-right">
              <div className="pro-user-cluster">
                <div className="pro-user-strip" title="Signed in">
                  <span className="pro-user-avatar" aria-hidden>
                    {userInitial}
                  </span>
                  <span className="pro-user-name">{user?.name ?? "Trader"}</span>
                </div>
                <button type="button" className="pro-signout-btn" onClick={logout} aria-label="Log out">
                  <LogOut size={16} strokeWidth={2} aria-hidden />
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      <div className="landing-container trade-v2-container">
        <section className="portfolio-header">
          <div>
            <h1>Portfolio Analysis</h1>
            <p>AI-powered analysis of your holdings to find the best opportunities.</p>
          </div>
          <div className="portfolio-header-actions">
            <span>{generatedText}</span>
            <Button
              onClick={() => void generateReport()}
              disabled={isGenerating}
              className="portfolio-primary-btn"
            >
              {isGenerating ? (
                <>
                  <Loader2 size={14} className="spin" />
                  Analysing
                </>
              ) : (
                <>
                  <Sparkles size={14} />
                  Generate Report
                </>
              )}
            </Button>
          </div>
        </section>

        {!isGenerating && !isLoading && !report ? (
          <section className="portfolio-empty-state">
            <BarChart3 size={64} color="#52525b" />
            <h2>Your Portfolio Report</h2>
            <p>
              Click Generate Report to analyse your current holdings. Claude AI will review each
              asset and identify your best opportunity.
            </p>
            <Button
              onClick={() => void generateReport()}
              className="portfolio-primary-btn portfolio-empty-cta"
            >
              <Sparkles size={15} />
              Generate Report
            </Button>
            <div className="portfolio-pill-row">
              <span><Sparkles size={12} /> AI Powered Analysis</span>
              <span><Layers size={12} /> Live Market Data</span>
              <span><Bell size={12} /> Slack Notification</span>
            </div>
          </section>
        ) : null}

        {isGenerating ? (
          <section className="portfolio-generating">
            <div className="portfolio-spinner" />
            <h3>Analysing Your Portfolio</h3>
            <p className="step">{STEPS[stepIndex]}</p>
            <p className="note">This usually takes 15 to 30 seconds</p>
          </section>
        ) : null}

        {error && !isGenerating ? (
          <section className="portfolio-error">
            <p>{error}</p>
            <Button onClick={() => void generateReport()}>Try Again</Button>
          </section>
        ) : null}

        {isLoading ? (
          <section className="portfolio-loading-grid">
            {[0, 1, 2].map((k) => (
              <div key={k} className="portfolio-skeleton-card" />
            ))}
          </section>
        ) : null}

        {report && !isGenerating ? (
          <section
            className={`portfolio-layout${
              !dismissedBest && report.bestOpportunity ? " portfolio-layout--with-sidebar" : ""
            }`}
          >
            <div className="portfolio-report-header">
              <div className="portfolio-meta-bar">
                <span><Clock3 size={12} /> {new Date(report.generatedAt).toLocaleString()}</span>
                <span><Layers size={12} /> {report.assetsAnalysed.length} assets analysed</span>
                <button type="button" onClick={() => void generateReport()} disabled={isGenerating}>
                  <RefreshCw size={12} className={isGenerating ? "spin" : ""} />
                  Regenerate
                </button>
              </div>

              <p className="portfolio-section-title">Assets Analysed</p>
              <p className="portfolio-section-note">Randomly selected from your Binance holdings</p>
            </div>

            <div className="portfolio-assets-grid">
                {report.assetsAnalysed.map((asset) => {
                  const status = statusColors(asset.status);
                  const action = actionColors(asset.action);
                  const changeClass =
                    asset.change24h > 0 ? "is-positive" : asset.change24h < 0 ? "is-negative" : "is-neutral";
                  return (
                    <article
                      key={asset.asset}
                      className="portfolio-asset-card"
                      style={{ borderLeftColor: status.accent }}
                    >
                      <div className="asset-card-top">
                        <span className="portfolio-asset-pill" style={{ background: status.bg, color: status.text, borderColor: status.border }}>
                          {asset.asset}
                        </span>
                        <span className="portfolio-asset-status" style={{ color: status.text }}>
                          {asset.status}
                        </span>
                      </div>
                      <div className="portfolio-asset-price-row">
                        <p>{formatMoney(asset.currentPrice, 6)}</p>
                        <span className={`portfolio-asset-change ${changeClass}`}>
                          {asset.change24h >= 0 ? "+" : ""}
                          {asset.change24h.toFixed(2)}%
                        </span>
                      </div>
                      <div className="portfolio-asset-action-wrap">
                        <span className="portfolio-asset-action" style={{ background: action.bg, color: action.text, borderColor: action.border }}>
                          {asset.action}
                        </span>
                      </div>
                      <p className="portfolio-asset-reasoning">{asset.reasoning}</p>
                      <div className="portfolio-asset-divider" />
                      <div className="portfolio-asset-foot">
                        <p>Balance: {asset.balance.toFixed(6)} {asset.asset}</p>
                        <p>{formatMoney(asset.usdtValue)} value</p>
                      </div>
                    </article>
                  );
                })}
            </div>

            {!dismissedBest && report.bestOpportunity ? (
              <aside className="portfolio-sidebar">
                <div className="portfolio-best-opportunity">
                <div className="portfolio-best-header">
                  <Star size={16} color="#c084fc" />
                  <h3>Best Opportunity</h3>
                </div>
                <p className="portfolio-best-generated">Generated {formatRelativeTime(report.generatedAt)}</p>

                <p className="portfolio-best-asset">
                  {(report.bestOpportunity as PortfolioBestOpportunity & { toAsset?: string }).toAsset || report.bestOpportunity.asset}
                </p>
                {(() => {
                  const best = report.bestOpportunity as PortfolioBestOpportunity & { fromAsset?: string };
                  const rawAction = String(best.action || "").toUpperCase();
                  const fromAsset = (best.fromAsset || "").toUpperCase();
                  const shouldDisplayBuy =
                    rawAction === "SWAP" && (!fromAsset || fromAsset === "USDT" || fromAsset === "USDC");
                  const displayAction = shouldDisplayBuy ? "BUY" : (rawAction || "BUY");
                  const isCryptoSwap = displayAction === "SWAP";
                  const actionStyle = isCryptoSwap
                    ? { background: "rgba(59,130,246,0.08)", border: "1px solid rgba(59,130,246,0.28)", color: "#93c5fd" }
                    : { background: "rgba(34,197,94,0.08)", border: "1px solid rgba(34,197,94,0.25)", color: "#86efac" };
                  const tooltip = isCryptoSwap
                    ? "Exchange one asset for another."
                    : "Buy with your available stablecoin balance.";

                  return (
                <div className="portfolio-best-action-row">
                  <span className="portfolio-best-action" style={actionStyle}>{displayAction}</span>
                  <span
                    className="portfolio-best-info-badge"
                    title={tooltip}
                  >
                    i
                  </span>
                </div>
                  );
                })()}
                <p className="portfolio-best-confidence" style={{ color: confidenceColor(report.bestOpportunity.confidence) }}>
                  {report.bestOpportunity.confidence}% <small>confidence</small>
                </p>

                <div className="portfolio-best-details">
                  {(() => {
                    const fromAsset =
                      (
                        report.bestOpportunity as PortfolioBestOpportunity & {
                          fromAsset?: string;
                        }
                      ).fromAsset || report.bestOpportunity.quoteAsset || "USDT";
                    const toAsset =
                      (
                        report.bestOpportunity as PortfolioBestOpportunity & {
                          toAsset?: string;
                        }
                      ).toAsset || report.bestOpportunity.asset;
                    const fromAmount =
                      (
                        report.bestOpportunity as PortfolioBestOpportunity & {
                          fromAmount?: number;
                        }
                      ).fromAmount || report.bestOpportunity.suggestedAmount;
                    const isSwap = !["USDT", "USDC"].includes(String(fromAsset).toUpperCase());

                    if (isSwap) {
                      return (
                        <>
                          <div>
                            <span>From</span>
                            <strong>{fromAmount} {String(fromAsset).toUpperCase()}</strong>
                          </div>
                          <div>
                            <span>To</span>
                            <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <ArrowRight size={13} />
                              {String(toAsset).toUpperCase()}
                            </strong>
                          </div>
                        </>
                      );
                    }

                    return (
                      <div>
                        <span>Invest</span>
                        <strong>
                          {report.bestOpportunity.suggestedAmount}{" "}
                          {String(fromAsset || "USDT").toUpperCase()}
                        </strong>
                      </div>
                    );
                  })()}
                  <div><span>Hold for</span><strong>{report.bestOpportunity.holdingPeriod}</strong></div>
                  <div><span>Expected gain</span><strong style={{ color: "#74c69d" }}>{report.bestOpportunity.expectedGain}</strong></div>
                  <div><span>Risk profile</span><strong style={{ textTransform: "capitalize" }}>{riskProfile}</strong></div>
                </div>

                <div className="portfolio-why-box">
                  <p>Why this pick</p>
                  <div>{report.bestOpportunity.reasoning}</div>
                </div>

                {(report as { status?: string }).status === "acted" ? (
                  <div className="portfolio-acted-state">
                    <div className="portfolio-acted-check">✓</div>
                    <h4>Order Placed</h4>
                    <p>
                      You placed this order on{" "}
                      {(report as { actedAt?: string }).actedAt
                        ? new Date((report as { actedAt?: string }).actedAt as string).toLocaleString()
                        : "—"}
                    </p>
                    <Button
                      variant="ghost"
                      onClick={() => router.push("/trade")}
                      className="portfolio-secondary-btn"
                    >
                      View Position
                    </Button>
                  </div>
                ) : (
                  <>
                    <Button
                      onClick={() => {
                        const b = report.bestOpportunity;
                        if (b) placeOrder(b);
                      }}
                      className="portfolio-primary-btn portfolio-sidebar-cta"
                    >
                      <TrendingUp size={15} />
                      Place Order Now
                    </Button>
                    {slackSent ? (
                      <div className="portfolio-slack-sent" role="status">
                        <Check size={16} strokeWidth={2.5} aria-hidden />
                        <span>Sent to Slack</span>
                      </div>
                    ) : (
                      <>
                        <Button
                          variant="ghost"
                          onClick={() => void sendToSlack()}
                          disabled={sendingSlack}
                          className="portfolio-secondary-btn"
                        >
                          {sendingSlack ? <Loader2 size={14} className="spin" /> : <Bell size={14} />}
                          Send To Slack
                        </Button>
                        {slackError ? (
                          <p className="portfolio-slack-error">{slackError}</p>
                        ) : null}
                      </>
                    )}
                  </>
                )}
                <button type="button" className="portfolio-dismiss" onClick={() => setDismissedBest(true)}>
                  Dismiss
                </button>
                </div>
              </aside>
            ) : null}
          </section>
        ) : null}
      </div>

      <style jsx>{`
        .pro-nav-links { display: flex; align-items: center; gap: 6px; margin-left: 6px; }
        .pro-nav-link {
          font-size: 12px;
          color: var(--text-muted);
          text-decoration: none;
          padding: 6px 10px;
          border-radius: 6px;
          border: 1px solid transparent;
          transition: all .15s ease;
        }
        .pro-nav-link:hover { color: var(--text-primary); background: rgba(255,255,255,0.04); }
        .pro-nav-link.active { color: var(--accent-blue-on); background: rgba(173,198,255,0.1); border-color: rgba(173,198,255,0.22); }
        .portfolio-header {
          margin-top: 16px;
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          gap: 16px;
          flex-wrap: wrap;
        }
        .portfolio-header h1 { margin: 0; color: white; font-size: 32px; font-weight: 700; }
        .portfolio-header p { margin: 8px 0 0; color: #a1a1aa; }
        .portfolio-header-actions { display: flex; align-items: center; gap: 10px; color: #71717a; font-size: 12px; margin-left: auto; }
        :global(.portfolio-primary-btn) {
          min-width: 180px;
          min-height: 42px;
          border-radius: 10px !important;
          border: 1px solid rgba(125, 80, 255, 0.45) !important;
          background: linear-gradient(110deg, #6933db 0%, #5b21b6 60%, #4f1d95 100%) !important;
          color: #f8f7ff !important;
          box-shadow: 0 10px 24px rgba(59, 21, 120, 0.35), inset 0 1px 0 rgba(220, 206, 255, 0.22);
          font-weight: 600 !important;
        }
        :global(.portfolio-primary-btn:hover:not(:disabled)) {
          filter: brightness(1.06);
        }
        :global(.portfolio-empty-cta) { margin-top: 12px; min-width: 220px; }
        :global(.portfolio-sidebar-cta) { width: 100%; min-height: 48px; margin-top: 12px; }
        :global(.portfolio-secondary-btn) {
          width: 100%;
          min-height: 42px;
          border-radius: 10px !important;
          border: 1px solid rgba(148, 163, 184, 0.22) !important;
          background: rgba(22, 28, 45, 0.88) !important;
          color: #c8d2e8 !important;
          margin-top: 8px;
        }
        :global(.portfolio-secondary-btn:hover:not(:disabled)) {
          border-color: rgba(173, 198, 255, 0.35) !important;
          background: rgba(30, 39, 61, 0.95) !important;
          color: #e6efff !important;
        }
        .portfolio-empty-state {
          min-height: 56vh;
          margin-top: 16px;
          border-radius: 18px;
          border: 1px solid rgba(127, 153, 196, 0.24);
          background: radial-gradient(circle at top, rgba(88, 78, 190, 0.1), rgba(12, 18, 30, 0.95) 44%), rgba(9, 14, 24, 0.96);
          display: grid;
          place-items: center;
          text-align: center;
          padding: 30px;
          box-shadow: 0 24px 48px rgba(2, 6, 18, 0.32), inset 0 1px 0 rgba(210, 225, 255, 0.08);
        }
        .portfolio-empty-state h2 { margin: 12px 0 8px; color: white; font-size: 22px; }
        .portfolio-empty-state p { margin: 0; color: #71717a; max-width: 640px; font-size: 15px; line-height: 1.6; }
        .portfolio-pill-row { margin-top: 12px; display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
        .portfolio-pill-row span {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          border-radius: 999px;
          background: #27272a;
          border: 1px solid #3f3f46;
          color: #a1a1aa;
          padding: 4px 10px;
          font-size: 11px;
        }
        .portfolio-generating {
          margin-top: 16px;
          border-radius: 16px;
          border: 1px solid #3f3f46;
          background: #18181b;
          text-align: center;
          padding: 36px 16px;
        }
        .portfolio-spinner {
          width: 44px;
          height: 44px;
          border: 4px solid #a855f7;
          border-top-color: transparent;
          border-radius: 50%;
          margin: 0 auto 12px;
          animation: spin 1s linear infinite;
        }
        .portfolio-generating h3 { margin: 0; color: white; font-size: 20px; }
        .portfolio-generating .step { margin: 10px 0 0; color: #a78bfa; min-height: 24px; }
        .portfolio-generating .note { margin: 8px 0 0; color: #71717a; font-size: 12px; }
        .portfolio-error {
          margin-top: 16px;
          border-radius: 12px;
          border: 1px solid #ef4444;
          background: #450a0a;
          color: #fca5a5;
          padding: 14px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .portfolio-loading-grid {
          margin-top: 16px;
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }
        .portfolio-skeleton-card {
          height: 190px;
          border-radius: 14px;
          border: 1px solid #3f3f46;
          background: #18181b;
          animation: pulse 1.5s ease-in-out infinite;
        }
        .portfolio-layout {
          margin-top: 16px;
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 14px;
          align-items: start;
        }
        .portfolio-layout--with-sidebar {
          grid-template-columns: minmax(0, 65%) minmax(0, 35%);
        }
        .portfolio-report-header {
          grid-column: 1 / -1;
        }
        .portfolio-meta-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
          border: 1px solid #3f3f46;
          background: rgba(39,39,42,0.5);
          border-radius: 10px;
          padding: 8px 12px;
          color: #71717a;
          font-size: 12px;
          margin-bottom: 12px;
        }
        .portfolio-meta-bar span { display: inline-flex; align-items: center; gap: 5px; }
        .portfolio-meta-bar button {
          border: 1px solid #3f3f46;
          background: #27272a;
          color: #a1a1aa;
          border-radius: 8px;
          height: 28px;
          padding: 0 10px;
          font-size: 12px;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          cursor: pointer;
        }
        .portfolio-section-title {
          margin: 0;
          font-size: 12px;
          color: #a1a1aa;
          text-transform: uppercase;
          letter-spacing: 0.12em;
        }
        .portfolio-section-note { margin: 4px 0 12px; color: #71717a; font-size: 12px; }
        .portfolio-assets-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        .portfolio-asset-card {
          border: 1px solid rgba(141, 157, 182, 0.24);
          border-left: 3px solid rgba(120, 140, 170, 0.4);
          border-radius: 14px;
          padding: 18px;
          background: linear-gradient(180deg, rgba(16, 24, 40, 0.97), rgba(10, 17, 29, 0.95));
          box-shadow: inset 0 1px 0 rgba(160, 183, 220, 0.06), 0 10px 22px rgba(2, 6, 18, 0.25);
          transition: transform 0.2s ease, border-color 0.2s ease;
        }
        .portfolio-asset-card:hover {
          transform: translateY(-1px);
          border-color: rgba(173, 198, 255, 0.34);
        }
        .portfolio-sidebar {
          align-self: start;
        }
        .asset-card-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 10px;
          gap: 10px;
        }
        .portfolio-asset-pill {
          border-radius: 999px;
          padding: 4px 10px;
          border: 1px solid;
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.02em;
        }
        .portfolio-asset-status { font-size: 12px; font-weight: 500; }
        .portfolio-asset-price-row {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 8px;
        }
        .portfolio-asset-price-row p {
          margin: 0;
          color: #f8fbff;
          font-size: 20px;
          font-weight: 650;
          letter-spacing: -0.01em;
        }
        .portfolio-asset-change { font-size: 13px; font-weight: 500; }
        .portfolio-asset-change.is-positive { color: #74c69d; }
        .portfolio-asset-change.is-negative { color: #f87171; }
        .portfolio-asset-change.is-neutral { color: #a1a1aa; }
        .portfolio-asset-action-wrap { margin-bottom: 10px; }
        .portfolio-asset-action {
          border-radius: 999px;
          padding: 3px 10px;
          border: 1px solid;
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 0.02em;
        }
        .portfolio-asset-reasoning {
          margin: 0 0 10px;
          color: #b9c6df;
          font-size: 13px;
          line-height: 1.55;
        }
        .portfolio-asset-divider {
          height: 1px;
          background: rgba(128, 146, 176, 0.24);
          margin-bottom: 8px;
        }
        .portfolio-asset-foot {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .portfolio-asset-foot p {
          margin: 0;
          color: #8191ad;
          font-size: 12px;
        }
        .portfolio-best-opportunity {
          position: sticky;
          top: 52px;
          border-radius: 16px;
          border: 1px solid rgba(145, 92, 255, 0.32);
          background: linear-gradient(150deg, rgba(86, 44, 178, 0.28) 0%, rgba(14, 22, 35, 0.96) 68%);
          padding: 24px;
          box-shadow: 0 18px 40px rgba(8, 10, 26, 0.35), inset 0 1px 0 rgba(255,255,255,0.06);
        }
        .portfolio-best-header {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .portfolio-best-header h3 { margin: 0; color: white; font-size: 18px; }
        .portfolio-best-generated { margin: 6px 0 10px; color: #71717a; font-size: 12px; }
        .portfolio-best-asset { margin: 0; color: white; font-size: 36px; font-weight: 700; line-height: 1; }
        .portfolio-best-action {
          display: inline-block;
          margin-top: 8px;
          border-radius: 999px;
          padding: 4px 11px;
          background: rgba(34,197,94,0.08);
          border: 1px solid rgba(34,197,94,0.25);
          color: #86efac;
          font-size: 12px;
        }
        .portfolio-best-action-row {
          margin-top: 8px;
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        .portfolio-best-info-badge {
          width: 17px;
          height: 17px;
          border-radius: 999px;
          display: inline-grid;
          place-items: center;
          background: rgba(255,255,255,0.08);
          border: 1px solid rgba(255,255,255,0.18);
          color: #d4d4d8;
          font-size: 11px;
          cursor: help;
          user-select: none;
        }
        .portfolio-best-confidence {
          margin: 12px 0 10px;
          font-size: 28px;
          font-weight: 700;
          line-height: 1;
        }
        .portfolio-best-confidence small {
          color: #a1a1aa;
          font-size: 12px;
          font-weight: 500;
        }
        .portfolio-best-details {
          display: grid;
          gap: 8px;
          border-top: 1px solid rgba(255,255,255,0.08);
          border-bottom: 1px solid rgba(255,255,255,0.08);
          padding: 10px 0;
        }
        .portfolio-best-details div {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          gap: 8px;
        }
        .portfolio-best-details span {
          color: #71717a;
          font-size: 12px;
        }
        .portfolio-best-details strong {
          color: white;
          font-size: 14px;
          font-weight: 600;
          text-align: right;
        }
        .portfolio-why-box {
          margin-top: 12px;
          border-radius: 10px;
          border: 1px solid rgba(149, 115, 241, 0.25);
          background: rgba(76, 29, 149, 0.2);
          padding: 10px;
        }
        .portfolio-why-box p {
          margin: 0 0 6px;
          color: #a1a1aa;
          font-size: 12px;
          text-transform: uppercase;
          letter-spacing: 0.08em;
        }
        .portfolio-why-box div {
          color: #d4d4d8;
          font-size: 14px;
          line-height: 1.55;
        }
        .portfolio-slack-sent {
          margin-top: 8px;
          border: 1px solid rgba(22,163,74,0.25);
          background: rgba(22,163,74,0.12);
          color: #86efac;
          border-radius: 8px;
          font-size: 12px;
          padding: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          font-weight: 500;
        }
        .portfolio-slack-error {
          margin: 6px 0 0;
          color: #f87171;
          font-size: 12px;
          text-align: center;
          line-height: 1.4;
        }
        .portfolio-dismiss {
          margin-top: 8px;
          border: none;
          background: transparent;
          color: #71717a;
          font-size: 12px;
          cursor: pointer;
          width: 100%;
        }
        .portfolio-dismiss:hover { color: #a1a1aa; }
        .portfolio-acted-state {
          margin-top: 10px;
          border: 1px solid rgba(34,197,94,0.22);
          background: rgba(34,197,94,0.08);
          border-radius: 10px;
          padding: 12px;
          text-align: center;
        }
        .portfolio-acted-check {
          width: 30px;
          height: 30px;
          border-radius: 50%;
          margin: 0 auto 8px;
          display: grid;
          place-items: center;
          background: rgba(34,197,94,0.18);
          color: #86efac;
          font-weight: 700;
        }
        .portfolio-acted-state h4 {
          margin: 0 0 4px;
          color: #86efac;
          font-size: 18px;
        }
        .portfolio-acted-state p {
          margin: 0;
          color: #a1a1aa;
          font-size: 12px;
          line-height: 1.45;
        }
        @media (max-width: 1024px) {
          .portfolio-layout--with-sidebar { grid-template-columns: 1fr; }
          .portfolio-best-opportunity { position: static; }
        }
        @media (max-width: 880px) {
          .pro-nav-links { display: none; }
          .portfolio-header-actions { width: 100%; justify-content: space-between; }
          .portfolio-header-actions :global(button) { width: 100%; }
          .portfolio-assets-grid { grid-template-columns: 1fr; }
          .portfolio-loading-grid { grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  );
}


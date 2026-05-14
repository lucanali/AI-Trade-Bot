"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Loader2,
  Sparkles,
  Star,
  TrendingUp
} from "lucide-react";
import { Button } from "../ui/button";
import {
  type PortfolioAssetAnalysis,
  type PortfolioBestOpportunity,
  usePortfolioReport
} from "../../hooks/usePortfolioReport";
import { formatRelativeTime } from "./types";

const GENERATING_STEPS = [
  "Fetching your Binance balance",
  "Selecting assets for analysis",
  "Gathering market data and news",
  "Asking Claude AI",
  "Preparing your report"
];

function statusStyle(status: PortfolioAssetAnalysis["status"]) {
  if (status === "Opportunity") {
    return { bg: "#052e16", text: "#4ade80", border: "#4ade80", accent: "#22c55e" };
  }
  if (status === "Hold") {
    return { bg: "#451a03", text: "#fbbf24", border: "#f59e0b", accent: "#f59e0b" };
  }
  if (status === "Avoid") {
    return { bg: "#450a0a", text: "#f87171", border: "#ef4444", accent: "#ef4444" };
  }
  return { bg: "#172554", text: "#60a5fa", border: "#3b82f6", accent: "#3b82f6" };
}

function actionStyle(action: PortfolioAssetAnalysis["action"]) {
  if (action === "Buy") return { bg: "#052e16", color: "#4ade80", border: "#22c55e" };
  if (action === "Avoid") return { bg: "#450a0a", color: "#f87171", border: "#ef4444" };
  if (action === "Deploy") return { bg: "#172554", color: "#60a5fa", border: "#3b82f6" };
  return { bg: "#27272a", color: "#a1a1aa", border: "#3f3f46" };
}

function confidenceStyle(confidence: number) {
  if (confidence > 75) return { bg: "#052e16", text: "#4ade80", border: "#22c55e" };
  if (confidence >= 50) return { bg: "#451a03", text: "#fbbf24", border: "#f59e0b" };
  return { bg: "#27272a", text: "#a1a1aa", border: "#3f3f46" };
}

export function PortfolioAnalysis() {
  const { report, isLoading, isGenerating, error, generateReport, lastGenerated } =
    usePortfolioReport();
  const [stepIndex, setStepIndex] = useState(0);
  const [dismissedBest, setDismissedBest] = useState(false);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!isGenerating) return;
    const timer = window.setInterval(() => {
      setStepIndex((curr) => (curr + 1) % GENERATING_STEPS.length);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [isGenerating]);

  useEffect(() => {
    if (report) {
      setDismissedBest(false);
      setExpandedCards({});
    }
  }, [report]);

  const headerTime = useMemo(() => {
    if (!lastGenerated) return "No report yet";
    return `Generated ${formatRelativeTime(lastGenerated)}`;
  }, [lastGenerated]);

  const handlePlaceOrder = (bestOpportunity: PortfolioBestOpportunity) => {
    try {
      const payload = {
        asset: bestOpportunity.asset,
        quoteAsset: bestOpportunity.quoteAsset,
        amount: bestOpportunity.suggestedAmount,
        action: bestOpportunity.action
      };
      sessionStorage.setItem("tradebot_portfolio_best_opportunity", JSON.stringify(payload));
      window.dispatchEvent(new CustomEvent("tradebot:portfolio-place-order", { detail: payload }));
      const commandPanel = document.getElementById("trade-command-section");
      commandPanel?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch {
      // No-op: this action is best-effort for session-level UX.
    }
  };

  return (
    <section className="trade-v2-card pro-card" style={{ padding: 20 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 14
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <BarChart3 size={16} style={{ color: "var(--text-primary)" }} />
          <h3 style={{ margin: 0, color: "var(--text-primary)", fontSize: 18 }}>
            Portfolio Analysis
          </h3>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginLeft: "auto" }}>
          <span style={{ color: "#71717a", fontSize: 12 }}>{headerTime}</span>
          <Button
            onClick={() => void generateReport()}
            disabled={isGenerating}
            style={{
              background: "#7e22ce",
              color: "white",
              width: "100%",
              maxWidth: 280,
              justifyContent: "center"
            }}
          >
            {isGenerating ? (
              <>
                <Loader2 size={14} className="spin" />
                Analysing your portfolio
              </>
            ) : (
              <>
                <Sparkles size={14} />
                Generate Report
              </>
            )}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="portfolio-grid">
          {[0, 1, 2].map((k) => (
            <div
              key={k}
              style={{
                height: 200,
                borderRadius: 16,
                border: "1px solid #3f3f46",
                background: "#18181b",
                animation: "pulse 1.5s ease-in-out infinite"
              }}
            />
          ))}
        </div>
      ) : null}

      {!isLoading && !isGenerating && error ? (
        <div
          style={{
            borderRadius: 14,
            border: "1px solid #ef4444",
            background: "#450a0a",
            color: "#fca5a5",
            padding: 16,
            display: "flex",
            flexDirection: "column",
            gap: 10
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <AlertCircle size={16} color="#f87171" />
            <span>{error}</span>
          </div>
          <Button onClick={() => void generateReport()} style={{ width: 120 }}>
            Try Again
          </Button>
        </div>
      ) : null}

      {!isLoading && !isGenerating && !report ? (
        <div
          style={{
            minHeight: 200,
            borderRadius: 16,
            border: "1px solid #3f3f46",
            background: "#18181b",
            display: "grid",
            placeItems: "center",
            textAlign: "center",
            padding: 20
          }}
        >
          <div style={{ maxWidth: 460 }}>
            <BarChart3 size={40} style={{ color: "#52525b", margin: "0 auto 10px" }} />
            <h4 style={{ margin: "0 0 6px", color: "white", fontSize: 16 }}>
              No report generated yet
            </h4>
            <p style={{ margin: "0 0 12px", color: "#71717a" }}>
              Click Generate Report to analyse your portfolio and find opportunities.
            </p>
            <Button
              onClick={() => void generateReport()}
              style={{ background: "#7e22ce", color: "white" }}
            >
              <Sparkles size={14} />
              Generate Report
            </Button>
          </div>
        </div>
      ) : null}

      {isGenerating ? (
        <div
          style={{
            width: "100%",
            borderRadius: 16,
            border: "1px solid #3f3f46",
            background: "#18181b",
            padding: "30px 18px",
            textAlign: "center"
          }}
        >
          <div
            style={{
              margin: "0 auto 12px",
              width: 34,
              height: 34,
              border: "3px solid #a855f7",
              borderTopColor: "transparent",
              borderRadius: "50%",
              animation: "spin 1s linear infinite"
            }}
          />
          <p style={{ color: "white", margin: "0 0 8px", fontSize: 16 }}>Analysing your portfolio</p>
          <p style={{ color: "#c084fc", margin: 0, minHeight: 20, transition: "opacity .3s ease" }}>
            {GENERATING_STEPS[stepIndex]}
          </p>
          <p style={{ color: "#71717a", margin: "10px 0 0", fontSize: 12 }}>
            This usually takes 15 to 30 seconds.
          </p>
        </div>
      ) : null}

      {!isLoading && !isGenerating && report ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <p
            style={{
              margin: 0,
              fontSize: 12,
              letterSpacing: "0.12em",
              color: "#a1a1aa",
              textTransform: "uppercase"
            }}
          >
            Assets Analysed
          </p>

          <div className="portfolio-grid">
            {report.assetsAnalysed.map((asset) => {
              const s = statusStyle(asset.status);
              const a = actionStyle(asset.action);
              const isExpanded = expandedCards[asset.asset] ?? false;
              const canExpand = asset.reasoning.length > 140;
              return (
                <article
                  key={asset.asset}
                  style={{
                    background: "#18181b",
                    border: "1px solid #3f3f46",
                    borderLeft: `3px solid ${s.accent}`,
                    borderRadius: 16,
                    padding: 20
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: 12
                    }}
                  >
                    <span
                      style={{
                        borderRadius: 999,
                        padding: "4px 10px",
                        fontSize: 12,
                        background: s.bg,
                        color: s.text,
                        border: `1px solid ${s.border}`
                      }}
                    >
                      {asset.asset}
                    </span>
                    <span style={{ color: s.text, fontSize: 12, fontWeight: 600 }}>{asset.status}</span>
                  </div>

                  <div style={{ marginBottom: 12 }}>
                    <p style={{ margin: 0, color: "white", fontSize: 18, fontWeight: 600 }}>
                      {asset.currentPrice.toFixed(6)}
                    </p>
                    <p
                      style={{
                        margin: "2px 0 0",
                        color:
                          asset.change24h > 0
                            ? "#4ade80"
                            : asset.change24h < 0
                              ? "#f87171"
                              : "#a1a1aa",
                        fontSize: 13
                      }}
                    >
                      {asset.change24h >= 0 ? "+" : ""}
                      {asset.change24h.toFixed(2)}%
                    </p>
                    <p style={{ margin: "4px 0 0", color: "#71717a", fontSize: 13 }}>
                      Balance: {asset.balance.toFixed(6)} ({asset.usdtValue.toFixed(2)} USDT)
                    </p>
                  </div>

                  <div style={{ marginBottom: 10 }}>
                    <span
                      style={{
                        borderRadius: 999,
                        padding: "3px 10px",
                        fontSize: 11,
                        background: a.bg,
                        color: a.color,
                        border: `1px solid ${a.border}`
                      }}
                    >
                      {asset.action}
                    </span>
                  </div>

                  <p
                    style={{
                      margin: 0,
                      color: "#a1a1aa",
                      fontSize: 13,
                      fontStyle: "italic",
                      lineHeight: 1.45,
                      ...(isExpanded
                        ? {}
                        : {
                            display: "-webkit-box",
                            WebkitLineClamp: 3,
                            WebkitBoxOrient: "vertical",
                            overflow: "hidden"
                          })
                    }}
                  >
                    {asset.reasoning}
                  </p>
                  {canExpand ? (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCards((prev) => ({ ...prev, [asset.asset]: !isExpanded }))
                      }
                      style={{
                        marginTop: 8,
                        border: "none",
                        background: "transparent",
                        color: "#a1a1aa",
                        fontSize: 12,
                        cursor: "pointer",
                        padding: 0,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4
                      }}
                    >
                      {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      {isExpanded ? "Show less" : "Show more"}
                    </button>
                  ) : null}
                </article>
              );
            })}
          </div>

          {!dismissedBest && report.bestOpportunity ? (
            <div
              style={{
                width: "100%",
                borderRadius: 16,
                border: "1px solid #7e22ce",
                background:
                  "linear-gradient(135deg, rgba(59,7,100,0.35) 0%, rgba(24,24,27,1) 65%)",
                padding: 24
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 16,
                  flexWrap: "wrap"
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Star size={18} color="#c084fc" />
                  <h4 style={{ margin: 0, color: "white", fontSize: 20, fontWeight: 600 }}>
                    Best Opportunity
                  </h4>
                </div>
                {(() => {
                  const conf = confidenceStyle(report.bestOpportunity.confidence);
                  return (
                    <span
                      style={{
                        borderRadius: 999,
                        padding: "4px 12px",
                        fontSize: 12,
                        border: `1px solid ${conf.border}`,
                        background: conf.bg,
                        color: conf.text
                      }}
                    >
                      {report.bestOpportunity.confidence}% confidence
                    </span>
                  );
                })()}
              </div>

              <div className="best-opportunity-grid">
                <div>
                  <p style={{ margin: "0 0 6px", color: "white", fontSize: 32, fontWeight: 700 }}>
                    {report.bestOpportunity.asset}
                  </p>
                  <span
                    style={{
                      display: "inline-block",
                      marginBottom: 10,
                      borderRadius: 999,
                      padding: "4px 11px",
                      background: "#052e16",
                      color: "#4ade80",
                      border: "1px solid #22c55e",
                      fontSize: 12
                    }}
                  >
                    {report.bestOpportunity.action}
                  </span>
                  <p style={{ margin: "0 0 4px", color: "white", fontSize: 18 }}>
                    Invest {report.bestOpportunity.suggestedAmount} {report.bestOpportunity.quoteAsset}
                  </p>
                  <p style={{ margin: 0, color: "#a1a1aa", fontSize: 13 }}>
                    Hold for {report.bestOpportunity.holdingPeriod}
                  </p>
                </div>
                <div>
                  <p
                    style={{
                      margin: "0 0 2px",
                      color: "#71717a",
                      fontSize: 12,
                      textTransform: "uppercase",
                      letterSpacing: "0.08em"
                    }}
                  >
                    Expected gain
                  </p>
                  <p style={{ margin: "0 0 10px", color: "#4ade80", fontSize: 20, fontWeight: 600 }}>
                    {report.bestOpportunity.expectedGain}
                  </p>
                  <div style={{ height: 1, background: "rgba(255,255,255,0.08)", marginBottom: 10 }} />
                  <p style={{ margin: 0, color: "#d4d4d8", fontSize: 14, lineHeight: 1.55 }}>
                    {report.bestOpportunity.reasoning}
                  </p>
                </div>
              </div>

              <div className="best-opportunity-actions">
                <Button
                  onClick={() => {
                    const b = report.bestOpportunity;
                    if (b) handlePlaceOrder(b);
                  }}
                  style={{ background: "#7e22ce", color: "white", flex: 3 }}
                >
                  <TrendingUp size={14} />
                  Place Order
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setDismissedBest(true)}
                  style={{
                    background: "#27272a",
                    color: "#a1a1aa",
                    border: "1px solid #3f3f46",
                    flex: 2
                  }}
                >
                  Dismiss
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <style jsx>{`
        .portfolio-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }
        .best-opportunity-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
          margin-bottom: 16px;
        }
        .best-opportunity-actions {
          display: flex;
          gap: 10px;
        }
        @media (max-width: 1024px) {
          .portfolio-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 768px) {
          .portfolio-grid {
            grid-template-columns: 1fr;
          }
          .best-opportunity-grid {
            grid-template-columns: 1fr;
          }
          .best-opportunity-actions {
            flex-direction: column;
          }
        }
      `}</style>
    </section>
  );
}


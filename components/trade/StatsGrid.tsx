"use client";

import { Brain, ChartColumnBig, Gauge, PieChart, RefreshCw } from "lucide-react";
import { Badge } from "../ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import type { BalanceData, BalanceItem, UserStats } from "./types";
import { formatBalance, formatRelativeTime } from "./types";
import type { UserTrade } from "./types";

type Props = {
  selectedAsset: string;
  balances: BalanceItem[];
  headerBalance: BalanceData | null;
  displayFreeBalance: number;
  balanceLoading: boolean;
  assetBalanceLoading: boolean;
  analysisTick: number;
  userStats: UserStats | null;
  statsLoading: boolean;
  latestTrade: UserTrade | null;
  tradesLoading: boolean;
  onAssetChange: (asset: string) => void;
  onRefreshBalance: () => void;
};

export function StatsGrid({
  selectedAsset,
  balances,
  headerBalance,
  displayFreeBalance,
  balanceLoading,
  assetBalanceLoading,
  analysisTick,
  userStats,
  statsLoading,
  latestTrade,
  tradesLoading,
  onAssetChange,
  onRefreshBalance,
}: Props) {
  const usedPct = headerBalance && headerBalance.total > 0
    ? Math.min(100, (headerBalance.used / headerBalance.total) * 100)
    : 0;

  return (
    <section className="pro-stats-grid">

      {/* ── Available Balance ── */}
      <div className="trade-v2-card pro-card" style={{ padding: 16, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(135deg, rgba(78,222,163,0.05), transparent)", pointerEvents: "none" }} />
        <div className="pro-card-head">
          <span className="stat-label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <ChartColumnBig size={12} style={{ color: "var(--accent-green-on)" }} />
            Available Balance
          </span>
          <button type="button" className="trade-v2-refresh" onClick={onRefreshBalance}>
            <RefreshCw size={12} className={assetBalanceLoading ? "spin" : ""} />
          </button>
        </div>
        {balanceLoading || assetBalanceLoading ? (
          <div className="pro-skeleton-line" style={{ width: "70%", height: 28, marginBottom: 6 }} />
        ) : (
          <div className="stat-value green">{formatBalance(displayFreeBalance)}</div>
        )}
        <Select value={selectedAsset} onValueChange={onAssetChange}>
          <SelectTrigger className="balance-select" style={{ marginTop: 6, height: 28, fontSize: 12 }}>
            <SelectValue placeholder="Asset" />
          </SelectTrigger>
          <SelectContent>
            {balances.map((item) => (
              <SelectItem key={item.asset} value={item.asset}>{item.asset}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="stat-sub">
          Used <strong style={{ color: "var(--text-secondary)" }}>{headerBalance ? formatBalance(headerBalance.used) : "—"}</strong>
          {" · "}Total <strong style={{ color: "var(--text-secondary)" }}>{headerBalance ? formatBalance(headerBalance.total) : "—"}</strong>
        </div>
        <div className="stat-bar-track">
          <div className="stat-bar-fill" style={{ width: `${usedPct}%`, background: "var(--accent-green-on)" }} />
        </div>
      </div>

      {/* ── AI Engine ── */}
      <div className="trade-v2-card pro-card" style={{ padding: 16, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(135deg, rgba(173,198,255,0.05), transparent)", pointerEvents: "none" }} />
        <div className="pro-card-head">
          <span className="stat-label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Brain size={12} style={{ color: "var(--accent-blue-on)" }} />
            AI Engine
          </span>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--accent-green-on)", display: "inline-block" }} className="pulse-dot" />
        </div>
        <div className="stat-value blue" style={{ fontSize: 20 }}>Claude Sonnet</div>
        <div className="stat-sub" style={{ marginTop: 6 }}>Analyses top 20 live markets</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 10 }}>
          {["Live Prices", "News Feed", "Sentiment"].map((tag) => (
            <span key={tag} style={{ fontSize: 10, fontWeight: 600, letterSpacing: "0.06em", padding: "2px 7px", borderRadius: 3, border: "1px solid rgba(173,198,255,0.2)", color: "var(--accent-blue-on)", background: "rgba(173,198,255,0.07)" }}>
              {tag}
            </span>
          ))}
        </div>
        <div className="stat-bar-track">
          <div className="stat-bar-fill" style={{ width: "100%", background: "var(--accent-blue-on)", opacity: 0.5 }} />
        </div>
        <div className="stat-sub">Last scan: {new Date(analysisTick).toLocaleTimeString()}</div>
      </div>

      {/* ── Last Trade ── */}
      <div className="trade-v2-card pro-card" style={{ padding: 16, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(135deg, rgba(255,185,95,0.05), transparent)", pointerEvents: "none" }} />
        <div className="pro-card-head">
          <span className="stat-label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Gauge size={12} style={{ color: "var(--accent-yellow-on)" }} />
            Last Trade
          </span>
        </div>
        {tradesLoading ? (
          <div className="pro-stack">
            <div className="pro-skeleton-line" style={{ width: "60%" }} />
            <div className="pro-skeleton-line" style={{ width: "40%" }} />
          </div>
        ) : latestTrade ? (
          <>
            <div className="stat-value" style={{ fontSize: 20 }}>{latestTrade.symbol}</div>
            <div className="stat-sub" style={{ marginTop: 6 }}>
              {formatBalance(latestTrade.amountUsdt)} · {formatRelativeTime(latestTrade.executedAt)}
            </div>
            <div style={{ marginTop: 10 }}>
              <Badge variant={latestTrade.action === "BUY" ? "success" : "destructive"} style={{ fontSize: 10, letterSpacing: "0.08em" }}>
                {latestTrade.action}
              </Badge>
            </div>
          </>
        ) : (
          <div className="trade-v2-empty" style={{ flexDirection: "column", gap: 4, marginTop: 8 }}>
            <ChartColumnBig size={20} style={{ opacity: 0.3 }} />
            <span style={{ fontSize: 12 }}>No trades yet</span>
          </div>
        )}
        <div className="stat-bar-track" style={{ marginTop: 14 }}>
          <div className="stat-bar-fill" style={{ width: latestTrade ? "100%" : "0%", background: "var(--accent-yellow-on)", opacity: 0.6 }} />
        </div>
      </div>

      {/* ── Portfolio Summary ── */}
      <div className="trade-v2-card pro-card" style={{ padding: 16, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(135deg, rgba(124,58,237,0.05), transparent)", pointerEvents: "none" }} />
        <div className="pro-card-head">
          <span className="stat-label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <PieChart size={12} style={{ color: "var(--accent-purple-on)" }} />
            Portfolio
          </span>
        </div>
        {statsLoading ? (
          <div className="pro-stack">
            <div className="pro-skeleton-line" style={{ width: "80%" }} />
            <div className="pro-skeleton-line" style={{ width: "60%" }} />
            <div className="pro-skeleton-line" style={{ width: "50%" }} />
          </div>
        ) : (
          <>
            <div className="stat-value" style={{ fontSize: 28 }}>{userStats?.openPositions ?? 0}</div>
            <div className="stat-sub" style={{ marginTop: 4 }}>Open positions</div>
            <div className="pro-summary-rows" style={{ marginTop: 10 }}>
              <div>
                <span>Total Trades</span>
                <strong>{userStats?.totalTrades ?? 0}</strong>
              </div>
              <div>
                <span>Invested</span>
                <strong>{formatBalance(userStats?.totalAmountInvested ?? 0)}</strong>
              </div>
            </div>
          </>
        )}
      </div>

    </section>
  );
}

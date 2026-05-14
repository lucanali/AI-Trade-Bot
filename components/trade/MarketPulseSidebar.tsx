"use client";

import { RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import type { PulseItem, UserStats } from "./types";
import { formatBalance } from "./types";
import { SlackNotificationsCard } from "./SlackNotificationsCard";

type Props = {
  pulseData: PulseItem[];
  pulseFlash: boolean;
  pulseRefreshing: boolean;
  pulseUpdatedAt: number | null;
  userStats: UserStats | null;
  statsLoading: boolean;
  logout: () => void;
};

export function MarketPulseSidebar({
  pulseData,
  pulseFlash,
  pulseRefreshing,
  pulseUpdatedAt,
  userStats,
  statsLoading,
  logout,
}: Props) {
  return (
    <aside className="trade-v2-sidebar" style={{ display: "flex", flexDirection: "column", gap: 12 }}>

      <SlackNotificationsCard logout={logout} />

      {/* ── Top Assets ── */}
      <div className={`trade-v2-card pro-card${pulseFlash ? " glow-green" : ""}`} style={{ padding: 16, transition: "box-shadow .3s" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, paddingBottom: 10, borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
          <span className="pro-section-label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <TrendingUp size={11} />
            Top Assets
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <RefreshCw size={11} className={pulseRefreshing ? "spin" : ""} style={{ color: "var(--text-muted)" }} />
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--accent-green-on)", display: "inline-block" }} className="pulse-dot" />
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {pulseData.length === 0 ? (
            <div style={{ color: "var(--text-muted)", fontSize: 12, textAlign: "center", padding: "12px 0" }}>
              Loading market data…
            </div>
          ) : (
            pulseData.map((asset) => (
              <div key={asset.symbol} className="asset-row">
                <div className="asset-row-left">
                  <div className="asset-row-avatar">
                    {asset.symbol.replace("USDT", "").slice(0, 3)}
                  </div>
                  <div>
                    <div className="asset-row-name">{asset.symbol.replace("USDT", "")}</div>
                    <div className="asset-row-sub">{asset.symbol}</div>
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div className="asset-row-price">{formatBalance(asset.price)}</div>
                  <div className={asset.change >= 0 ? "asset-row-change-pos" : "asset-row-change-neg"}>
                    {asset.change >= 0 ? "+" : ""}{asset.change.toFixed(2)}%
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div style={{ marginTop: 10, fontSize: 10, color: "var(--text-muted)", textAlign: "right" }}>
          {pulseUpdatedAt ? `Updated ${new Date(pulseUpdatedAt).toLocaleTimeString()}` : "—"}
        </div>
      </div>

      {/* ── Portfolio Snapshot ── */}
      <div className="trade-v2-card pro-card" style={{ padding: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
          <TrendingDown size={11} style={{ color: "var(--text-muted)" }} />
          <span className="pro-section-label">Portfolio Snapshot</span>
        </div>
        {statsLoading ? (
          <div className="pro-stack">
            <div className="pro-skeleton-line" />
            <div className="pro-skeleton-line" style={{ width: "70%" }} />
            <div className="pro-skeleton-line" style={{ width: "55%" }} />
          </div>
        ) : (
          <div className="pro-summary-rows">
            <div>
              <span>Total Trades</span>
              <strong>{userStats?.totalTrades ?? 0}</strong>
            </div>
            <div>
              <span>Total Invested</span>
              <strong>{formatBalance(userStats?.totalAmountInvested ?? 0)}</strong>
            </div>
            <div>
              <span>Open Positions</span>
              <strong style={{ color: (userStats?.openPositions ?? 0) > 0 ? "var(--accent-blue-on)" : "var(--text-primary)" }}>
                {userStats?.openPositions ?? 0}
              </strong>
            </div>
            <div>
              <span>Closed</span>
              <strong>{userStats?.closedPositions ?? 0}</strong>
            </div>
          </div>
        )}
      </div>

    </aside>
  );
}

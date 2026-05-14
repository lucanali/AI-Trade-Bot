"use client";

import { Bot, Briefcase, RefreshCw, TrendingDown } from "lucide-react";
import { Button } from "../ui/button";
import type { SellConfirmationPosition } from "./SellConfirmationModal";
import type { OpenPosition } from "./types";
import { formatRelativeTime } from "./types";

type Props = {
  positions: OpenPosition[];
  loading: boolean;
  error: boolean;
  positionsUpdatedAt: number | null;
  positionsRefreshing: boolean;
  onRefresh: () => void;
  onSellClick: (position: SellConfirmationPosition & { openedAt: string }) => void;
};

function AssetAvatar({ symbol }: { symbol: string }) {
  const label = symbol.replace("/USDT", "").replace("USDT", "").slice(0, 3);
  return (
    <div className="pos-asset-avatar">{label}</div>
  );
}

export function OpenPositions({ positions, loading, error, positionsUpdatedAt, positionsRefreshing, onRefresh, onSellClick }: Props) {
  return (
    <section className="trade-v2-card pro-card" style={{ padding: 0, overflow: "hidden" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 20px", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="pro-section-label">Open Positions</span>
          <span style={{ fontSize: 11, fontWeight: 700, padding: "1px 7px", borderRadius: 99, background: "rgba(173,198,255,0.1)", color: "var(--accent-blue-on)", border: "1px solid rgba(173,198,255,0.2)" }}>
            {positions.length}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="trade-v2-muted" style={{ fontSize: 11 }}>
            {positionsUpdatedAt ? `Updated ${formatRelativeTime(positionsUpdatedAt)}` : "Loading…"}
          </span>
          <Button variant="outline" size="sm" onClick={onRefresh} style={{ height: 28, fontSize: 11, padding: "0 10px", borderColor: "rgba(255,255,255,0.1)" }}>
            <RefreshCw size={12} className={positionsRefreshing ? "spin" : ""} style={{ marginRight: 4 }} />
            Refresh
          </Button>
        </div>
      </div>

      {error ? (
        <div className="trade-v2-error" style={{ margin: 16 }}>
          <span>Could not load positions.</span>
          <Button variant="outline" onClick={onRefresh} style={{ marginLeft: 8 }}>Retry</Button>
        </div>
      ) : loading ? (
        <div style={{ display: "grid", gap: 8, padding: 16 }}>
          {[0, 1].map((i) => <div key={i} className="pro-position-skeleton" />)}
        </div>
      ) : positions.length === 0 ? (
        <div className="pro-empty-state" style={{ margin: 16 }}>
          <Briefcase size={36} style={{ opacity: 0.25 }} />
          <p className="title">No open positions</p>
          <p className="trade-v2-muted" style={{ fontSize: 12 }}>Execute a trade below to start your portfolio.</p>
        </div>
      ) : (
        <div className="pos-table-wrap">
          <table className="pos-table">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Entry Price</th>
                <th>Current Price</th>
                <th className="right">P&amp;L</th>
                <th className="center">Status</th>
                <th>Progress</th>
                <th>Last Checked</th>
                <th className="right">Action</th>
              </tr>
            </thead>
            <tbody>
              {positions.map((position) => {
                const pnl = position.profitLoss ?? 0;
                const pnlPct = position.profitLossPct ?? 0;
                const isPendingSell = position.status === "pending_sell";
                const isMeaningfulPositive = pnlPct > 0.01;
                const isMeaningfulNegative = pnlPct < -0.01;
                const isNeutral = !isMeaningfulPositive && !isMeaningfulNegative;
                const pnlClass = isNeutral ? "pos-pnl-zero" : isMeaningfulPositive ? "pos-pnl-pos" : "pos-pnl-neg";
                const targetPct = Math.max(0, Math.min(100, 100 - (position.distanceToTarget ?? 100)));
                const stopPct = Math.max(0, Math.min(100, 100 - (position.distanceToStopLoss ?? 100)));

                return (
                  <tr key={position.id}>
                    {/* Asset */}
                    <td>
                      <div className="pos-asset-cell">
                        <AssetAvatar symbol={position.symbol} />
                        <div>
                          <div className="pos-asset-name">{position.symbol}</div>
                          <div className="pos-asset-meta">Opened {formatRelativeTime(position.openedAt)}</div>
                          {isPendingSell ? (
                            <span className="pro-pending-sell-badge">Pending Slack</span>
                          ) : null}
                        </div>
                      </div>
                    </td>

                    {/* Entry */}
                    <td style={{ color: "var(--text-muted)", fontSize: 13 }}>
                      {position.entryPrice.toFixed(4)}
                    </td>

                    {/* Current */}
                    <td style={{ color: "var(--text-primary)", fontSize: 13, fontWeight: 500 }}>
                      {position.currentPrice?.toFixed(4) ?? "—"}
                    </td>

                    {/* P&L */}
                    <td className="right">
                      <div className={pnlClass}>{isNeutral ? "—" : `${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)}`}</div>
                      <div className={`pos-pnl-pct ${pnlClass}`}>
                        {isNeutral ? "" : `${pnlPct >= 0 ? "+" : ""}${pnlPct.toFixed(2)}%`}
                      </div>
                    </td>

                    {/* Status */}
                    <td className="center">
                      {isPendingSell ? (
                        <span className="pos-chip pending">
                          <span className="pos-chip-dot" />
                          PENDING SELL
                        </span>
                      ) : (
                        <span className="pos-chip hold">
                          <span className="pos-chip-dot" />
                          HOLD
                        </span>
                      )}
                    </td>

                    {/* Progress */}
                    <td>
                      <div className="pos-bars">
                        <div className="pos-bar-row">
                          <span style={{ width: 28 }}>T</span>
                          <div className="pos-bar-track">
                            <div className="pos-bar-fill-green" style={{ width: `${targetPct}%` }} />
                          </div>
                          <span style={{ width: 28, textAlign: "right" }}>{(position.distanceToTarget ?? 0).toFixed(0)}%</span>
                        </div>
                        <div className="pos-bar-row">
                          <span style={{ width: 28 }}>SL</span>
                          <div className="pos-bar-track">
                            <div className="pos-bar-fill-red" style={{ width: `${stopPct}%` }} />
                          </div>
                          <span style={{ width: 28, textAlign: "right" }}>{(position.distanceToStopLoss ?? 0).toFixed(0)}%</span>
                        </div>
                      </div>
                    </td>

                    {/* Last Checked */}
                    <td style={{ color: "var(--text-muted)", fontSize: 12 }}>
                      {position.lastMonitoredAt ? formatRelativeTime(position.lastMonitoredAt) : "—"}
                      {position.monitoringNotes ? (
                        <div className="pro-monitoring-notes" style={{ marginTop: 4, borderTop: "none", paddingTop: 0 }}>
                          <Bot size={10} className="pro-monitoring-icon" />
                          <p style={{ fontSize: 10, opacity: 0.7 }}>{position.monitoringNotes}</p>
                        </div>
                      ) : null}
                    </td>

                    {/* Action */}
                    <td className="right">
                      <Button
                        size="sm"
                        disabled={isPendingSell}
                        title={isPendingSell ? "Sell pending on Slack." : undefined}
                        style={{
                          height: 28, fontSize: 11, padding: "0 10px",
                          background: isPendingSell ? "transparent" : "rgba(239,68,68,0.1)",
                          border: "1px solid rgba(239,68,68,0.3)",
                          color: isPendingSell ? "var(--text-muted)" : "var(--accent-red-on)",
                          borderRadius: 4,
                        }}
                        onClick={() => {
                          if (isPendingSell) return;
                          onSellClick({
                            id: position.id,
                            asset: position.asset,
                            symbol: position.symbol,
                            quantity: position.quantity,
                            entryPrice: position.entryPrice,
                            currentPrice: position.currentPrice,
                            amountSpent: position.amountSpent,
                            profitLoss: position.profitLoss,
                            profitLossPct: position.profitLossPct,
                            quoteAsset: position.quoteAsset,
                            openedAt: position.openedAt,
                            monitoringNotes: position.monitoringNotes,
                            distanceToStopLoss: position.distanceToStopLoss,
                            distanceToTarget: position.distanceToTarget,
                            maxLossPctUsed: position.maxLossPctUsed,
                            profitTargetPctUsed: position.profitTargetPctUsed,
                          });
                        }}
                      >
                        <TrendingDown size={11} style={{ marginRight: 3 }} />
                        Sell
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

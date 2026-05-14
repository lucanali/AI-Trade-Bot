"use client";

import { Bot, Loader2, TrendingDown, X } from "lucide-react";

export type SellConfirmationPosition = {
  id: string;
  asset: string;
  symbol: string;
  quantity: number;
  entryPrice: number;
  currentPrice: number | null;
  amountSpent: number;
  profitLoss: number | null;
  profitLossPct: number | null;
  quoteAsset: string;
  // enriched fields
  monitoringNotes?: string | null;
  distanceToStopLoss?: number | null;
  distanceToTarget?: number | null;
  maxLossPctUsed?: number;
  profitTargetPctUsed?: number;
};

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  position: (SellConfirmationPosition & { openedAt: string }) | null;
  isSelling?: boolean;
  errorMessage?: string | null;
};

function fmt(v: number, d = 4) {
  return Number.isFinite(v) ? v.toFixed(d) : "0." + "0".repeat(d);
}

function StatRow({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="sell-stat-row">
      <span className="sell-stat-label">{label}</span>
      <span className="sell-stat-value" style={danger ? { color: "var(--accent-red-on)" } : undefined}>{value}</span>
    </div>
  );
}

export function SellConfirmationModal({ isOpen, onClose, onConfirm, position, isSelling = false, errorMessage = null }: Props) {
  if (!isOpen || !position) return null;

  const pnl = Number(position.profitLoss ?? 0);
  const pnlPct = Number(position.profitLossPct ?? 0);
  const pnlPositive = pnl >= 0;
  const pnlColor = pnl > 0.01 ? "var(--accent-green-on)" : pnl < -0.01 ? "var(--accent-red-on)" : "var(--text-muted)";

  const stopPct = Math.max(0, Math.min(100, 100 - (position.distanceToStopLoss ?? 100)));
  const targetPct = Math.max(0, Math.min(100, 100 - (position.distanceToTarget ?? 100)));

  return (
    <div className="sell-backdrop" onClick={isSelling ? undefined : onClose}>
      <div className="sell-modal" onClick={(e) => e.stopPropagation()}>

        {/* Header */}
        <div className="sell-modal-header">
          <div>
            <div className="sell-modal-symbol">{position.symbol}</div>
            <div className="sell-modal-meta">
              <span className="sell-asset-badge">{position.asset}</span>
              <span className="sell-modal-subtitle">Market Sell — Executes immediately via API</span>
            </div>
          </div>
          <button type="button" className="sell-close-btn" onClick={onClose} disabled={isSelling}>
            <X size={15} />
          </button>
        </div>

        {/* Body: 2 columns */}
        <div className="sell-modal-body">

          {/* ── Left ── */}
          <div className="sell-col-left">

            {/* AI Analysis */}
            {position.monitoringNotes ? (
              <div className="sell-analysis-card">
                <div className="sell-analysis-head">
                  <Bot size={13} style={{ color: "var(--accent-blue-on)" }} />
                  <span>AI Decision Analysis</span>
                  <span className="sell-confidence-badge">SELL REC.</span>
                </div>
                <p className="sell-analysis-body">{position.monitoringNotes}</p>
              </div>
            ) : null}

            {/* P&L display */}
            <div className="sell-pnl-card">
              <div className="sell-pnl-row">
                <div>
                  <span className="sell-pnl-label">Expected Exit P&amp;L</span>
                  <div className="sell-pnl-value" style={{ color: pnlColor }}>
                    {pnlPositive ? "+" : ""}{fmt(pnl, 2)} {position.quoteAsset}
                  </div>
                  <div className="sell-pnl-pct" style={{ color: pnlColor }}>
                    {pnlPositive ? "+" : ""}{fmt(pnlPct, 2)}%
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span className="sell-pnl-label">Amount Spent</span>
                  <div className="sell-pnl-spent">{fmt(position.amountSpent, 2)} {position.quoteAsset}</div>
                </div>
              </div>
              <p className="sell-pnl-note">Final amount may vary slightly due to market price movement.</p>
            </div>

            {errorMessage ? (
              <p className="sell-error-msg">{errorMessage}</p>
            ) : null}

            {/* Actions */}
            <div className="sell-actions">
              <button type="button" className="sell-cancel-btn" onClick={onClose} disabled={isSelling}>
                Cancel
              </button>
              <button type="button" className="sell-confirm-btn" onClick={onConfirm} disabled={isSelling}>
                {isSelling ? (
                  <>
                    <Loader2 size={14} className="spin" />
                    Executing sell…
                  </>
                ) : (
                  <>
                    <TrendingDown size={14} />
                    Confirm SELL Position
                  </>
                )}
              </button>
            </div>
          </div>

          {/* ── Right ── */}
          <div className="sell-col-right">

            {/* Position stats */}
            <div className="sell-stats-card">
              <h4 className="sell-card-title">Position Stats</h4>
              <StatRow label="Entry Price" value={`$${fmt(position.entryPrice, 4)}`} />
              <StatRow label="Current Price" value={position.currentPrice ? `$${fmt(position.currentPrice, 4)}` : "—"} />
              <StatRow label="Quantity" value={String(position.quantity)} />
              <StatRow label="Quote Asset" value={position.quoteAsset} />
            </div>

            {/* Risk parameters */}
            <div className="sell-risk-card">
              <h4 className="sell-card-title">Risk Parameters</h4>
              <div className="sell-risk-rows">
                <div className="sell-risk-row">
                  <div className="sell-risk-row-head">
                    <span style={{ color: "var(--accent-red-on)" }}>Stop-Loss Distance</span>
                    <span style={{ fontVariantNumeric: "tabular-nums" }}>{(position.distanceToStopLoss ?? 0).toFixed(1)}% remaining</span>
                  </div>
                  <div className="sell-bar-track">
                    <div className="sell-bar-fill red" style={{ width: `${stopPct}%` }} />
                  </div>
                </div>
                <div className="sell-risk-row" style={{ opacity: pnl < 0 ? 0.4 : 1 }}>
                  <div className="sell-risk-row-head">
                    <span style={{ color: "var(--accent-green-on)" }}>Profit Target Distance</span>
                    <span style={{ fontVariantNumeric: "tabular-nums" }}>{(position.distanceToTarget ?? 0).toFixed(1)}% remaining</span>
                  </div>
                  <div className="sell-bar-track">
                    <div className="sell-bar-fill green" style={{ width: `${targetPct}%` }} />
                  </div>
                </div>
                {position.maxLossPctUsed !== undefined && (
                  <div className="sell-risk-limits">
                    <span>Stop limit: {position.maxLossPctUsed}%</span>
                    <span>Profit target: {position.profitTargetPctUsed}%</span>
                  </div>
                )}
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}

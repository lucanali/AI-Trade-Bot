"use client";

import { Scale, Shield, Flame, Timer, SlidersHorizontal, Filter, X } from "lucide-react";
import type { StrategyState } from "./types";

type Props = {
  strategy: StrategyState;
  excludedInput: string;
  preferredInput: string;
  preferencesSaving: boolean;
  preferencesMessage: string | null;
  hasChanges: boolean;
  onStrategyChange: <K extends keyof StrategyState>(key: K, value: StrategyState[K]) => void;
  onExcludedInputChange: (value: string) => void;
  onPreferredInputChange: (value: string) => void;
  onAddExcluded: (value: string) => void;
  onAddPreferred: (value: string) => void;
  onRemoveExcluded: (asset: string) => void;
  onRemovePreferred: (asset: string) => void;
  onSave: () => void;
  onClose: () => void;
};

const RISK_OPTIONS = [
  {
    id: "conservative" as const,
    label: "Conservative",
    desc: "Capital preservation focused. Tight stop-losses, lower frequency trades.",
    icon: Shield,
    color: "var(--accent-green-on)",
  },
  {
    id: "moderate" as const,
    label: "Balanced",
    desc: "Optimized risk/reward ratio. Standard volatility tolerance.",
    icon: Scale,
    color: "var(--accent-blue-on)",
  },
  {
    id: "aggressive" as const,
    label: "Aggressive",
    desc: "High growth target. Wider stops, opportunistic entry on high volatility.",
    icon: Flame,
    color: "var(--accent-red-on)",
  },
] as const;

const HORIZON_OPTIONS = [
  { id: "today" as const, label: "Short-term (Scalp)", badge: "1m – 15m" },
  { id: "few_days" as const, label: "Medium-term (Swing)", badge: "1h – 4h" },
  { id: "one_week" as const, label: "Long-term (Trend)", badge: "1D+" },
  { id: "one_month" as const, label: "Extended (Position)", badge: "1W+" },
] as const;

export function PreferencesPanel({
  strategy,
  excludedInput,
  preferredInput,
  preferencesSaving,
  preferencesMessage,
  hasChanges,
  onStrategyChange,
  onExcludedInputChange,
  onPreferredInputChange,
  onAddExcluded,
  onAddPreferred,
  onRemoveExcluded,
  onRemovePreferred,
  onSave,
  onClose,
}: Props) {
  return (
    <section id="trade-preferences-panel" className="pref-panel">
      {/* Header */}
      <div className="pref-header">
        <div>
          <h2 className="pref-title">Strategy Configuration</h2>
          <p className="pref-subtitle">Define algorithmic parameters, risk tolerances, and asset exposure for automated execution.</p>
        </div>
        <button type="button" className="pref-close-btn" onClick={onClose}>
          <X size={16} />
        </button>
      </div>

      <div className="pref-grid">
        {/* ── Left Column ── */}
        <div className="pref-col-left">

          {/* Risk Profile */}
          <div className="pref-card">
            <h3 className="pref-section-label">
              <SlidersHorizontal size={13} style={{ color: "var(--accent-blue-on)" }} />
              Risk Profile
            </h3>
            <div className="pref-risk-cards">
              {RISK_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const isActive = strategy.riskProfile === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`pref-risk-card${isActive ? " active" : ""}${isActive && opt.id === "aggressive" ? " aggressive" : ""}`}
                    onClick={() => onStrategyChange("riskProfile", opt.id)}
                  >
                    <div className="pref-risk-card-head">
                      <span>{opt.label}</span>
                      <Icon size={16} style={{ color: opt.color }} />
                    </div>
                    <p className="pref-risk-card-desc">{opt.desc}</p>
                    {isActive && <span className="pref-risk-dot" style={{ background: opt.color, boxShadow: `0 0 6px ${opt.color}` }} />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quantitative Limits */}
          <div className="pref-card">
            <h3 className="pref-section-label">
              <Timer size={13} style={{ color: "var(--accent-blue-on)" }} />
              Quantitative Limits
            </h3>
            <div className="pref-quant-grid">
              {/* Max Loss slider */}
              <div className="pref-slider-wrap">
                <div className="pref-slider-head">
                  <span>Max Loss % (Account)</span>
                  <span style={{ color: "var(--accent-red-on)", fontVariantNumeric: "tabular-nums" }}>
                    -{strategy.maxLossPct.toFixed(1)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={50}
                  value={strategy.maxLossPct}
                  className="pref-slider loss"
                  onChange={(e) => onStrategyChange("maxLossPct", Number(e.target.value))}
                />
              </div>

              {/* Profit Target slider */}
              <div className="pref-slider-wrap">
                <div className="pref-slider-head">
                  <span>Profit Target %</span>
                  <span style={{ color: "var(--accent-green-on)", fontVariantNumeric: "tabular-nums" }}>
                    +{strategy.profitTargetPct.toFixed(1)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={200}
                  value={strategy.profitTargetPct}
                  className="pref-slider profit"
                  onChange={(e) => onStrategyChange("profitTargetPct", Number(e.target.value))}
                />
              </div>

              {/* Max per trade */}
              <div className="pref-input-wrap">
                <label>Max Allocation Per Trade</label>
                <div className="pref-input-row">
                  <span className="pref-input-prefix">$</span>
                  <input
                    type="number"
                    value={strategy.maxPerTrade}
                    className="pref-number-input"
                    onChange={(e) => onStrategyChange("maxPerTrade", Number(e.target.value) || 0)}
                  />
                </div>
              </div>

              {/* Stop loss floor */}
              <div className="pref-input-wrap">
                <label>Global Stop-Loss Floor</label>
                <div className="pref-input-row">
                  <span className="pref-input-prefix">$</span>
                  <input
                    type="number"
                    value={strategy.stopLossFloor}
                    className="pref-number-input danger"
                    onChange={(e) => onStrategyChange("stopLossFloor", Number(e.target.value) || 0)}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── Right Column ── */}
        <div className="pref-col-right">

          {/* Time Horizon */}
          <div className="pref-card">
            <h3 className="pref-section-label">
              <Timer size={13} style={{ color: "var(--accent-blue-on)" }} />
              Time Horizon
            </h3>
            <div className="pref-horizon-list">
              {HORIZON_OPTIONS.map((opt) => {
                const isActive = strategy.timeHorizon === opt.id;
                return (
                  <label key={opt.id} className={`pref-horizon-row${isActive ? " active" : ""}`}>
                    <div className="pref-horizon-left">
                      <input
                        type="radio"
                        name="horizon"
                        value={opt.id}
                        checked={isActive}
                        className="pref-radio"
                        onChange={() => onStrategyChange("timeHorizon", opt.id)}
                      />
                      <span className="pref-horizon-label">{opt.label}</span>
                    </div>
                    <span className="pref-horizon-badge">{opt.badge}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Asset Filters */}
          <div className="pref-card">
            <h3 className="pref-section-label">
              <Filter size={13} style={{ color: "var(--accent-blue-on)" }} />
              Asset Filters
            </h3>

            <div className="pref-asset-section">
              <label className="pref-asset-label">Preferred Assets (Whitelist)</label>
              <div className="pref-tag-row">
                {strategy.preferredAssets.map((asset) => (
                  <span key={asset} className="pref-tag preferred">
                    {asset}
                    <button type="button" onClick={() => onRemovePreferred(asset)}>
                      <X size={10} />
                    </button>
                  </span>
                ))}
              </div>
              <input
                type="text"
                placeholder="Type symbol and press Enter…"
                value={preferredInput}
                className="pref-filter-input"
                onChange={(e) => onPreferredInputChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    onAddPreferred(preferredInput);
                  }
                }}
              />
            </div>

            <div className="pref-asset-section" style={{ marginTop: 14 }}>
              <label className="pref-asset-label">Excluded Assets (Blacklist)</label>
              <div className="pref-tag-row">
                {strategy.excludedAssets.map((asset) => (
                  <span key={asset} className="pref-tag excluded">
                    {asset}
                    <button type="button" onClick={() => onRemoveExcluded(asset)}>
                      <X size={10} />
                    </button>
                  </span>
                ))}
              </div>
              <input
                type="text"
                placeholder="Type symbol and press Enter…"
                value={excludedInput}
                className="pref-filter-input"
                onChange={(e) => onExcludedInputChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    onAddExcluded(excludedInput);
                  }
                }}
              />
            </div>
          </div>

          {/* Action Bar */}
          <div className="pref-actions">
            <button type="button" className="pref-discard-btn" onClick={onClose}>
              Discard
            </button>
            <button
              type="button"
              className="pref-deploy-btn"
              disabled={preferencesSaving || !hasChanges}
              onClick={onSave}
            >
              {preferencesSaving ? "Saving…" : "Deploy Strategy"}
            </button>
          </div>

          {preferencesMessage ? (
            <p className="pref-message">{preferencesMessage}</p>
          ) : null}
        </div>
      </div>
    </section>
  );
}

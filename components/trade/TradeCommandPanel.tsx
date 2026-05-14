"use client";

import type { FormEvent } from "react";
import { Zap } from "lucide-react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { LOADING_STEPS, PRESETS } from "./types";

type Props = {
  prompt: string;
  loading: boolean;
  loadingStep: number;
  detectedSpend: { amount: number; quoteAsset: string } | undefined;
  onPromptChange: (value: string) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
};

export function TradeCommandPanel({ prompt, loading, loadingStep, detectedSpend, onPromptChange, onSubmit }: Props) {
  return (
    <div className="pro-command-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 24, height: 24, borderRadius: 6, background: "rgba(173,198,255,0.12)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Zap size={13} style={{ color: "var(--accent-blue-on)" }} />
        </span>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--text-secondary)" }}>
          AI Trade Command
        </span>
        {detectedSpend ? (
          <Badge variant="secondary" style={{ marginLeft: "auto", fontSize: 10, padding: "1px 7px" }}>
            {detectedSpend.amount} {detectedSpend.quoteAsset} detected
          </Badge>
        ) : null}
      </div>

      {/* Form */}
      <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ position: "relative" }}>
          <textarea
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            placeholder="Enter your trade instruction — e.g. invest 50 USDT for maximum profit"
            className="trade-v2-textarea pro-textarea"
            style={{ width: "100%", display: "block" }}
          />
        </div>

        {/* Preset chips */}
        <div>
          <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-muted)", display: "block", marginBottom: 6 }}>
            Quick Presets
          </span>
          <div className="pro-preset-chips">
            {PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`pro-preset-chip${prompt === preset ? " active" : ""}`}
                onClick={() => onPromptChange(preset)}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Button
            variant="ghost"
            type="button"
            onClick={() => onPromptChange("")}
            style={{ height: 36, fontSize: 12, padding: "0 12px", color: "var(--text-muted)" }}
          >
            Clear
          </Button>
          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="pro-execute-btn"
            style={{ flex: 1, height: 44 }}
          >
            <Zap size={16} />
            {loading ? LOADING_STEPS[loadingStep] : "EXECUTE TRADE"}
          </button>
        </div>
      </form>
    </div>
  );
}

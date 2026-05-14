"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Shield, Zap } from "lucide-react";
import { ProtectedRoute } from "../../components/auth/ProtectedRoute";
import { useAuth } from "../../lib/context/AuthContext";
import { apiCall } from "../../lib/api";

type StrategyState = {
  riskProfile: "conservative" | "moderate" | "aggressive";
  maxLossPct: number;
  profitTargetPct: number;
  timeHorizon: "today" | "few_days" | "one_week" | "one_month";
  excludedAssets: string[];
  maxPerTrade: number;
  stopLossFloor: number;
};

const defaultStrategy: StrategyState = {
  riskProfile: "moderate",
  maxLossPct: 15,
  profitTargetPct: 20,
  timeHorizon: "few_days",
  excludedAssets: [],
  maxPerTrade: 100,
  stopLossFloor: 0,
};

const STEPS = [
  { id: 1, label: "Account" },
  { id: 2, label: "Exchange" },
  { id: 3, label: "Strategy" },
  { id: 4, label: "Verify" },
];

export default function OnboardingPage() {
  return (
    <ProtectedRoute>
      <OnboardingContent />
    </ProtectedRoute>
  );
}

function OnboardingContent() {
  const router = useRouter();
  const { user, logout, refreshUser } = useAuth();
  // internal step 1 = Exchange, 2 = Strategy, 3 = Done
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [exchangeLoading, setExchangeLoading] = useState(false);
  const [exchangeError, setExchangeError] = useState("");
  const [exchangeSuccess, setExchangeSuccess] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [usdtBalance, setUsdtBalance] = useState<number | null>(null);
  const [usdcBalance, setUsdcBalance] = useState<number | null>(null);
  const [strategy, setStrategy] = useState<StrategyState>(defaultStrategy);
  const [saveLoading, setSaveLoading] = useState(false);
  const [strategyError, setStrategyError] = useState("");
  const [excludedInput, setExcludedInput] = useState("");
  // connection status
  const [binanceStatus, setBinanceStatus] = useState<"offline" | "connecting" | "online">("offline");

  useEffect(() => {
    if (user?.isOnboarded) router.replace("/trade");
  }, [router, user?.isOnboarded]);

  useEffect(() => {
    const load = async () => {
      const res = await apiCall("/api/onboarding/strategy", { logout });
      if (!res.ok) return;
      const data = (await res.json()) as { strategy: StrategyState };
      if (data.strategy) setStrategy(data.strategy);
    };
    void load();
  }, [logout]);

  useEffect(() => {
    if (step === 3) void fetchUsdtBalance();
  }, [step]);

  // Map internal step to Stitch visual step (Account always done since logged in)
  const visualStep = step === 1 ? 2 : step === 2 ? 3 : 4;

  const connectExchange = async () => {
    setExchangeError("");
    setExchangeSuccess("");
    if (!apiKey.trim()) { setExchangeError("API key is required."); return; }
    if (!apiSecret.trim()) { setExchangeError("API secret is required."); return; }
    setExchangeLoading(true);
    setBinanceStatus("connecting");
    try {
      const res = await apiCall("/api/onboarding/exchange", {
        method: "POST",
        body: { apiKey: apiKey.trim(), apiSecret: apiSecret.trim() },
        logout,
      });
      const data = (await res.json()) as { message?: string; balance?: { USDT?: number; USDC?: number } };
      if (!res.ok) {
        setExchangeError(data.message ?? "Could not connect exchange.");
        setBinanceStatus("offline");
        return;
      }
      setUsdtBalance(data.balance?.USDT ?? 0);
      setUsdcBalance(data.balance?.USDC ?? 0);
      setExchangeSuccess("Connected successfully.");
      setBinanceStatus("online");
      await refreshUser();
      window.setTimeout(() => setStep(2), 1800);
    } catch {
      setExchangeError("Could not connect exchange.");
      setBinanceStatus("offline");
    } finally {
      setExchangeLoading(false);
    }
  };

  const saveStrategy = async () => {
    setStrategyError("");
    setSaveLoading(true);
    try {
      const res = await apiCall("/api/onboarding/strategy", { method: "POST", body: strategy, logout });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) { setStrategyError(data.message ?? "Failed to save strategy."); return; }
      setStep(3);
    } catch {
      setStrategyError("Failed to save strategy.");
    } finally {
      setSaveLoading(false);
    }
  };

  const fetchUsdtBalance = async () => {
    const res = await apiCall("/api/balance", { method: "POST", body: { quoteAsset: "USDT" }, logout });
    if (!res.ok) return;
    const data = (await res.json()) as { free?: number };
    setUsdtBalance(data.free ?? 0);
  };

  const addExcludedAsset = () => {
    const value = excludedInput.trim().toUpperCase();
    if (!value) return;
    setStrategy((prev) => ({ ...prev, excludedAssets: prev.excludedAssets.includes(value) ? prev.excludedAssets : [...prev.excludedAssets, value] }));
    setExcludedInput("");
  };

  const goToDashboard = async () => {
    await refreshUser();
    router.push("/trade");
  };

  return (
    <main className="ob-page">
      {/* Logo */}
      <div className="ob-logo">
        <Zap size={18} style={{ color: "var(--accent-blue-on)" }} />
        <span>TradeBot AI</span>
      </div>

      {/* Stepper */}
      <div className="ob-stepper">
        {STEPS.map((s, idx) => {
          const done = visualStep > s.id;
          const active = visualStep === s.id;
          return (
            <div key={s.id} className="ob-step">
              <div className={`ob-step-dot${done ? " done" : active ? " active" : ""}`}>
                {done ? <Check size={14} /> : s.id}
              </div>
              <span className={`ob-step-label${active ? " active" : done ? " done" : ""}`}>{s.label}</span>
              {idx < STEPS.length - 1 && <div className={`ob-step-connector${done ? " done" : ""}`} />}
            </div>
          );
        })}
      </div>

      {/* Step 1 — Exchange */}
      {step === 1 && (
        <div className="ob-workspace">
          <div className="ob-card">
            <div className="ob-card-icon">
              <KeyRound size={18} style={{ color: "var(--accent-blue-on)" }} />
            </div>
            <h2 className="ob-card-title">Connect Exchange</h2>
            <p className="ob-card-desc">Provide your Binance Testnet API credentials to allow TradeBot AI to execute trades on your behalf. Keys are encrypted end-to-end.</p>

            <div className="ob-field">
              <label className="ob-label">API Key</label>
              <input
                type="text"
                className="ob-input"
                placeholder="Paste your API key here"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
            </div>

            <div className="ob-field">
              <label className="ob-label">API Secret</label>
              <div className="ob-input-row">
                <input
                  type={showSecret ? "text" : "password"}
                  className="ob-input"
                  placeholder="••••••••••••••••••••"
                  value={apiSecret}
                  onChange={(e) => setApiSecret(e.target.value)}
                />
                <button type="button" className="ob-eye-btn" onClick={() => setShowSecret((v) => !v)}>
                  {showSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="ob-notice">
              <Shield size={14} style={{ color: "var(--accent-yellow-on)", flexShrink: 0, marginTop: 1 }} />
              <div>
                <strong>Security Notice</strong>
                <p>Ensure your API key restricts withdrawal permissions. We only require reading and trading access.</p>
              </div>
            </div>

            {exchangeError && <p className="ob-error">{exchangeError}</p>}
            {exchangeSuccess && <p className="ob-success"><CheckCircle2 size={13} /> {exchangeSuccess}</p>}

            <div className="ob-card-actions">
              <button type="button" className="ob-skip-btn" onClick={() => setStep(2)}>Skip for now</button>
              <button type="button" className="ob-primary-btn" disabled={exchangeLoading} onClick={() => void connectExchange()}>
                {exchangeLoading ? <Loader2 size={14} className="spin" /> : null}
                Secure Connection →
              </button>
            </div>
          </div>

          {/* Connection Status sidebar */}
          <div className="ob-status-card">
            <h3 className="ob-status-title">Connection Status</h3>
            <div className="ob-status-item">
              <div className="ob-status-icon">
                <Zap size={13} />
              </div>
              <span className="ob-status-name">Binance Testnet</span>
              <span className={`ob-status-badge ${binanceStatus}`}>
                {binanceStatus === "online" ? "ONLINE" : binanceStatus === "connecting" ? "CONNECTING" : "OFFLINE"}
              </span>
            </div>
            <div className="ob-status-item">
              <div className="ob-status-icon">
                <KeyRound size={13} />
              </div>
              <span className="ob-status-name">Slack Alerts</span>
              <span className="ob-status-badge pending">PENDING</span>
            </div>
            {usdtBalance !== null && (
              <div className="ob-balance-preview">
                <div className="ob-balance-row">
                  <span>USDT</span>
                  <strong>{usdtBalance.toFixed(2)}</strong>
                </div>
                {usdcBalance !== null && (
                  <div className="ob-balance-row">
                    <span>USDC</span>
                    <strong>{usdcBalance.toFixed(2)}</strong>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Step 2 — Strategy */}
      {step === 2 && (
        <div className="ob-card ob-card-wide">
          <h2 className="ob-card-title">Set Your Trading Strategy</h2>
          <p className="ob-card-desc">Define how aggressively the AI should trade on your behalf.</p>

          <div className="ob-risk-grid">
            {(["conservative", "moderate", "aggressive"] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                className={`ob-risk-btn${strategy.riskProfile === opt ? " active" : ""}${strategy.riskProfile === opt && opt === "aggressive" ? " danger" : ""}`}
                onClick={() => setStrategy((prev) => ({ ...prev, riskProfile: opt }))}
              >
                {opt.charAt(0).toUpperCase() + opt.slice(1)}
              </button>
            ))}
          </div>

          <div className="ob-grid-2">
            <div className="ob-field">
              <label className="ob-label">Max Loss % (per position)</label>
              <input type="number" className="ob-input" value={strategy.maxLossPct} onChange={(e) => setStrategy((prev) => ({ ...prev, maxLossPct: Number(e.target.value) || 0 }))} />
            </div>
            <div className="ob-field">
              <label className="ob-label">Profit Target %</label>
              <input type="number" className="ob-input" value={strategy.profitTargetPct} onChange={(e) => setStrategy((prev) => ({ ...prev, profitTargetPct: Number(e.target.value) || 0 }))} />
            </div>
            <div className="ob-field">
              <label className="ob-label">Time Horizon</label>
              <select className="ob-input" value={strategy.timeHorizon} onChange={(e) => setStrategy((prev) => ({ ...prev, timeHorizon: e.target.value as StrategyState["timeHorizon"] }))}>
                <option value="today">Today (Short-term)</option>
                <option value="few_days">Few Days (Swing)</option>
                <option value="one_week">One Week (Trend)</option>
                <option value="one_month">One Month (Position)</option>
              </select>
            </div>
            <div className="ob-field">
              <label className="ob-label">Max Per Trade (USDT)</label>
              <input type="number" className="ob-input" value={strategy.maxPerTrade} onChange={(e) => setStrategy((prev) => ({ ...prev, maxPerTrade: Number(e.target.value) || 0 }))} />
            </div>
          </div>

          <div className="ob-field">
            <label className="ob-label">Excluded Assets</label>
            <div className="ob-exclude-row">
              <input className="ob-input" placeholder="e.g. SHIB, DOGE" value={excludedInput} onChange={(e) => setExcludedInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addExcludedAsset(); } }} />
              <button type="button" className="ob-add-btn" onClick={addExcludedAsset}>Add</button>
            </div>
            <div className="ob-chips">
              {strategy.excludedAssets.map((a) => (
                <button key={a} type="button" className="ob-chip" onClick={() => setStrategy((prev) => ({ ...prev, excludedAssets: prev.excludedAssets.filter((x) => x !== a) }))}>{a} ×</button>
              ))}
            </div>
          </div>

          {strategyError && <p className="ob-error">{strategyError}</p>}

          <div className="ob-card-actions">
            <button type="button" className="ob-skip-btn" onClick={() => setStep(3)}>Skip</button>
            <button type="button" className="ob-primary-btn" disabled={saveLoading} onClick={() => void saveStrategy()}>
              {saveLoading ? <Loader2 size={14} className="spin" /> : null}
              Save & Continue →
            </button>
          </div>
        </div>
      )}

      {/* Step 3 — Done */}
      {step === 3 && (
        <div className="ob-card ob-done-card">
          <div className="ob-done-icon">
            <CheckCircle2 size={40} style={{ color: "var(--accent-green-on)" }} />
          </div>
          <h2 className="ob-done-title">You&apos;re all set!</h2>
          <p className="ob-card-desc">Your Binance account is connected and your strategy is configured.</p>
          <div className="ob-summary">
            <div className="ob-summary-row"><span>Account</span><strong>{user?.name ?? "—"}</strong></div>
            <div className="ob-summary-row"><span>Exchange</span><strong>Binance Testnet</strong></div>
            <div className="ob-summary-row"><span>Risk Profile</span><strong style={{ textTransform: "capitalize" }}>{strategy.riskProfile}</strong></div>
            {usdtBalance !== null && <div className="ob-summary-row"><span>USDT Balance</span><strong>{usdtBalance.toFixed(2)}</strong></div>}
          </div>
          <button type="button" className="ob-primary-btn ob-primary-full" onClick={() => void goToDashboard()}>
            Go to Dashboard →
          </button>
        </div>
      )}
    </main>
  );
}

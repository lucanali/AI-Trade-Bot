"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Check, CheckCircle2, Eye, EyeOff, Hash, KeyRound, Loader2, Lock as LockIcon, Shield, User, Zap } from "lucide-react";
import { ProtectedRoute } from "../../components/auth/ProtectedRoute";
import { useAuth } from "../../lib/context/AuthContext";
import { apiCall } from "../../lib/api";

const STEPS = [
  { id: 1, label: "Account" },
  { id: 2, label: "Exchange" },
  { id: 3, label: "Alerts" },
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
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [exchangeLoading, setExchangeLoading] = useState(false);
  const [exchangeError, setExchangeError] = useState("");
  const [exchangeSuccess, setExchangeSuccess] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [usdtBalance, setUsdtBalance] = useState<number | null>(null);
  const [usdcBalance, setUsdcBalance] = useState<number | null>(null);
  const [binanceNetwork, setBinanceNetwork] = useState<"testnet" | "mainnet" | null>(null);

  const [slackChannelInput, setSlackChannelInput] = useState("");
  const [slackMemberInput, setSlackMemberInput] = useState("");
  const [slackChannelErr, setSlackChannelErr] = useState("");
  const [slackMemberErr, setSlackMemberErr] = useState("");
  const [slackBannerErr, setSlackBannerErr] = useState("");
  const [slackSuccessMsg, setSlackSuccessMsg] = useState("");
  const [slackSaving, setSlackSaving] = useState(false);
  type SlackSidebarStatus = "pending" | "connected" | "skipped";
  const [slackAlertsStatus, setSlackAlertsStatus] = useState<SlackSidebarStatus>("pending");

  const [dashboardSubmitting, setDashboardSubmitting] = useState(false);
  const [dashboardError, setDashboardError] = useState("");

  const [binanceStatus, setBinanceStatus] = useState<"offline" | "connecting" | "online">("offline");

  useEffect(() => {
    if (user?.isOnboarded) router.replace("/trade");
  }, [router, user?.isOnboarded]);

  useEffect(() => {
    if (step === 3) void fetchUsdtBalance();
  }, [step]);

  const visualStep = step === 1 ? 2 : step === 2 ? 3 : 4;

  const connectExchange = async () => {
    setExchangeError("");
    setExchangeSuccess("");
    if (!apiKey.trim()) {
      setExchangeError("API key is required.");
      return;
    }
    if (!apiSecret.trim()) {
      setExchangeError("API secret is required.");
      return;
    }
    setExchangeLoading(true);
    setBinanceStatus("connecting");
    try {
      const res = await apiCall("/api/onboarding/exchange", {
        method: "POST",
        body: { apiKey: apiKey.trim(), apiSecret: apiSecret.trim() },
        logout,
      });
      const data = (await res.json()) as {
        message?: string;
        balance?: { USDT?: number; USDC?: number };
        network?: "testnet" | "mainnet";
      };
      if (!res.ok) {
        setExchangeError(data.message ?? "Could not connect exchange.");
        setBinanceStatus("offline");
        return;
      }
      setUsdtBalance(data.balance?.USDT ?? 0);
      setUsdcBalance(data.balance?.USDC ?? 0);
      if (data.network === "testnet" || data.network === "mainnet") {
        setBinanceNetwork(data.network);
      }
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

  const validateSlackClient = (): boolean => {
    setSlackChannelErr("");
    setSlackMemberErr("");
    let ok = true;
    const c = slackChannelInput.trim();
    const u = slackMemberInput.trim();
    if (!c.startsWith("D") || c.length < 8) {
      setSlackChannelErr("Channel ID must start with D and be at least 8 characters.");
      ok = false;
    }
    if (!u.startsWith("U") || u.length < 8) {
      setSlackMemberErr("Member ID must start with U and be at least 8 characters.");
      ok = false;
    }
    return ok;
  };

  const saveSlackAndContinue = async () => {
    setSlackBannerErr("");
    setSlackSuccessMsg("");
    if (!validateSlackClient()) return;
    setSlackSaving(true);
    try {
      const res = await apiCall("/api/user/slack", {
        method: "POST",
        body: { slackChannelId: slackChannelInput.trim(), slackUserId: slackMemberInput.trim() },
        logout,
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok) {
        setSlackBannerErr(data.error ?? "Could not save Slack settings.");
        return;
      }
      setSlackSuccessMsg("Slack configured successfully.");
      setSlackAlertsStatus("connected");
      window.setTimeout(() => setStep(3), 1000);
    } catch {
      setSlackBannerErr("Could not save Slack settings.");
    } finally {
      setSlackSaving(false);
    }
  };

  const skipSlack = () => {
    setSlackAlertsStatus("skipped");
    setStep(3);
  };

  const fetchUsdtBalance = async () => {
    const res = await apiCall("/api/balance", { method: "POST", body: { quoteAsset: "USDT" }, logout });
    if (!res.ok) return;
    const data = (await res.json()) as { free?: number };
    setUsdtBalance(data.free ?? 0);
  };

  const goToDashboard = async () => {
    setDashboardError("");
    setDashboardSubmitting(true);
    try {
      const res = await apiCall("/api/onboarding/complete", { method: "POST", logout });
      const data = (await res.json()) as { success?: boolean; message?: string };
      if (!res.ok) {
        setDashboardError(data.message ?? "Could not complete onboarding. Try again.");
        return;
      }
      await refreshUser();
      router.push("/trade");
    } catch {
      setDashboardError("Could not complete onboarding. Try again.");
    } finally {
      setDashboardSubmitting(false);
    }
  };

  return (
    <main className="ob-page">
      <div className="ob-inner">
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

        {step === 1 && (
          <div className="ob-workspace">
            <div className="ob-card ob-card--center">
              <div className="ob-card-icon">
                <KeyRound size={18} style={{ color: "var(--accent-blue-on)" }} />
              </div>
              <h2 className="ob-card-title">Connect Exchange</h2>
              <p className="ob-card-desc">
                Provide your Binance API credentials to allow TradeBot AI to execute trades on your behalf. Keys are encrypted end-to-end. The network (Testnet vs Mainnet) is set server-side via the `BINANCE_TESTNET` environment variable.
              </p>

              <div className="ob-field">
                <label className="ob-label">API Key</label>
                <div className="ob-input-wrap">
                  <span className="ob-input-rail" aria-hidden>
                    <KeyRound size={17} strokeWidth={2} />
                  </span>
                  <input
                    type="text"
                    className="ob-input-field"
                    placeholder="Paste your API key here"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    autoComplete="off"
                  />
                </div>
              </div>

              <div className="ob-field">
                <label className="ob-label">API Secret</label>
                <div className="ob-input-wrap">
                  <span className="ob-input-rail" aria-hidden>
                    <LockIcon size={17} strokeWidth={2} />
                  </span>
                  <input
                    type={showSecret ? "text" : "password"}
                    className="ob-input-field"
                    placeholder="••••••••••••••••••••"
                    value={apiSecret}
                    onChange={(e) => setApiSecret(e.target.value)}
                    autoComplete="off"
                  />
                  <span className="ob-input-suffix">
                    <button type="button" className="ob-toggle" aria-label={showSecret ? "Hide secret" : "Show secret"} onClick={() => setShowSecret((v) => !v)}>
                      {showSecret ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </span>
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
            {exchangeSuccess && (
              <p className="ob-success">
                <CheckCircle2 size={13} /> {exchangeSuccess}
              </p>
            )}

            <div className="ob-card-actions">
              <button type="button" className="ob-outline-btn" onClick={() => setStep(2)}>
                Skip for now
              </button>
              <button type="button" className="ob-primary-btn" disabled={exchangeLoading} onClick={() => void connectExchange()}>
                {exchangeLoading ? <Loader2 size={14} className="spin" /> : null}
                Secure Connection →
              </button>
            </div>
          </div>

          <div className="ob-status-card">
            <h3 className="ob-status-title">Connection Status</h3>
            <div className="ob-status-item">
              <div className="ob-status-icon">
                <Zap size={13} />
              </div>
              <span className="ob-status-name">Binance</span>
              <span className={`ob-status-badge ${binanceStatus}`}>
                {binanceStatus === "online" ? "ONLINE" : binanceStatus === "connecting" ? "CONNECTING" : "OFFLINE"}
              </span>
            </div>
            <div className="ob-status-item">
              <div className="ob-status-icon">
                <Bell size={13} />
              </div>
              <span className="ob-status-name">Slack Alerts</span>
              <span className={`ob-status-badge slack-${slackAlertsStatus}`}>
                {slackAlertsStatus === "connected" ? "CONNECTED" : slackAlertsStatus === "skipped" ? "SKIPPED" : "PENDING"}
              </span>
            </div>
            {usdtBalance !== null && step === 1 && (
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

        {step === 2 && (
          <div className="ob-workspace">
            <div className="ob-card ob-card-wide ob-card--center">
              <div className="ob-card-icon">
                <Bell size={18} style={{ color: "var(--accent-yellow-on)" }} />
              </div>
              <h2 className="ob-card-title">Configure Slack Alerts</h2>
              <p className="ob-card-desc">Receive real-time trade notifications directly in your Slack DM.</p>

            <div className="ob-slack-info">
              <ol style={{ margin: 0, paddingLeft: 18 }}>
                <li>Open your Slack workspace and search for TradeBot AI in the search bar. Start a direct message with the bot.</li>
                <li>
                  Right click on the TradeBot AI conversation in your left sidebar. Click View conversation details. Scroll to the bottom and copy the Channel ID starting with D.
                </li>
                <li>
                  To find your Member ID click your profile picture in the top right of Slack. Click Profile. Click the three dots More options button. Click Copy member ID. It starts with U.
                </li>
              </ol>
            </div>

            <div className="ob-field">
              <label className="ob-label">Slack Channel ID</label>
              <div className="ob-input-wrap">
                <span className="ob-input-rail" aria-hidden>
                  <Hash size={17} strokeWidth={2} />
                </span>
                <input
                  type="text"
                  className="ob-input-field"
                  placeholder="D0B219JE2DD"
                  value={slackChannelInput}
                  onChange={(e) => setSlackChannelInput(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <p className="ob-helper-zinc">The DM channel between you and the TradeBot AI bot. Starts with D.</p>
              {slackChannelErr ? <p className="ob-field-error">{slackChannelErr}</p> : null}
            </div>

            <div className="ob-field">
              <label className="ob-label">Your Slack Member ID</label>
              <div className="ob-input-wrap">
                <span className="ob-input-rail" aria-hidden>
                  <User size={17} strokeWidth={2} />
                </span>
                <input
                  type="text"
                  className="ob-input-field"
                  placeholder="U0123456789"
                  value={slackMemberInput}
                  onChange={(e) => setSlackMemberInput(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <p className="ob-helper-zinc">Your personal Slack identifier. Starts with U.</p>
              {slackMemberErr ? <p className="ob-field-error">{slackMemberErr}</p> : null}
            </div>

            {slackBannerErr ? <p className="ob-error">{slackBannerErr}</p> : null}
            {slackSuccessMsg ? <p className="ob-success">{slackSuccessMsg}</p> : null}

            <div className="ob-card-actions ob-card-actions--start">
              <button type="button" className="ob-primary-btn" disabled={slackSaving} onClick={() => void saveSlackAndContinue()}>
                {slackSaving ? <Loader2 size={14} className="spin" /> : null}
                Save and Continue
              </button>
            </div>
            <div className="ob-skip-row">
              <button type="button" className="ob-outline-btn" onClick={skipSlack}>
                Skip for now
              </button>
              <span className="ob-helper-zinc ob-skip-hint">You can configure this later from your dashboard settings.</span>
            </div>
          </div>

          <div className="ob-status-card">
            <h3 className="ob-status-title">Connection Status</h3>
            <div className="ob-status-item">
              <div className="ob-status-icon">
                <Zap size={13} />
              </div>
              <span className="ob-status-name">Binance</span>
              <span className={`ob-status-badge ${binanceStatus}`}>
                {binanceStatus === "online" ? "ONLINE" : binanceStatus === "connecting" ? "CONNECTING" : "OFFLINE"}
              </span>
            </div>
            <div className="ob-status-item">
              <div className="ob-status-icon">
                <Bell size={13} />
              </div>
              <span className="ob-status-name">Slack Alerts</span>
              <span className={`ob-status-badge slack-${slackAlertsStatus}`}>
                {slackAlertsStatus === "connected" ? "CONNECTED" : slackAlertsStatus === "skipped" ? "SKIPPED" : "PENDING"}
              </span>
            </div>
          </div>
          </div>
        )}

        {step === 3 && (
          <div className="ob-card ob-done-card">
          <div className="ob-done-icon">
            <CheckCircle2 size={40} style={{ color: "var(--accent-green-on)" }} />
          </div>
          <h2 className="ob-done-title">You&apos;re all set!</h2>
          <p className="ob-card-desc">Your Binance account is connected{slackAlertsStatus === "connected" ? " and Slack alerts are configured" : ""}.</p>
          <div className="ob-summary">
            <div className="ob-summary-row">
              <span>Account</span>
              <strong>{user?.name ?? "—"}</strong>
            </div>
            <div className="ob-summary-row">
              <span>Exchange</span>
              <strong>
                {binanceNetwork === "mainnet"
                  ? "Binance Mainnet"
                  : binanceNetwork === "testnet"
                    ? "Binance Testnet"
                    : "Binance"}
              </strong>
            </div>
            <div className="ob-summary-row">
              <span>Slack Alerts</span>
              <strong>
                {slackAlertsStatus === "connected"
                  ? "Configured"
                  : slackAlertsStatus === "skipped"
                    ? "Skipped"
                    : "Not set"}
              </strong>
            </div>
            {usdtBalance !== null && (
              <div className="ob-summary-row">
                <span>USDT Balance</span>
                <strong>{usdtBalance.toFixed(2)}</strong>
              </div>
            )}
          </div>
          {dashboardError ? <p className="ob-error" style={{ width: "100%" }}>{dashboardError}</p> : null}
          <button
            type="button"
            className="ob-primary-btn"
            disabled={dashboardSubmitting}
            onClick={() => void goToDashboard()}
          >
            {dashboardSubmitting ? <Loader2 size={14} className="spin" /> : null}
            Go to Dashboard →
          </button>
          </div>
        )}
      </div>
    </main>
  );
}

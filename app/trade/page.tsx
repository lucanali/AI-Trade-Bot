"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  LogOut,
  PieChart,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import { ProtectedRoute } from "../../components/auth/ProtectedRoute";
import { useAuth } from "../../lib/context/AuthContext";
import { apiCall } from "../../lib/api";
import { useOpenPositions, useTradeHistory, useUserStats } from "../../hooks/useUserData";
import { SellConfirmationModal, type SellConfirmationPosition } from "../../components/trade/SellConfirmationModal";
import { StatsGrid } from "../../components/trade/StatsGrid";
import { OpenPositions } from "../../components/trade/OpenPositions";
import { TradeCommandPanel } from "../../components/trade/TradeCommandPanel";
import { TradeResultCard } from "../../components/trade/TradeResultCard";
import { MarketPulseSidebar } from "../../components/trade/MarketPulseSidebar";
import { PreferencesPanel } from "../../components/trade/PreferencesPanel";
import { TradeHistory } from "../../components/trade/TradeHistory";
import type { BalanceData, BalanceItem, PulseItem, SellApiResponse, StrategyState, TradeRecord } from "../../components/trade/types";
import { formatBalance } from "../../components/trade/types";

type TradeApiResponse = {
  output?: string;
  error?: string;
  recommendation?: { asset: string; reasoning: string; confidence: number };
  order?: { id?: string | number; status?: string; average?: number; filled?: number };
  requestedAmountToSpend?: number;
  effectiveAmountToSpend?: number;
  quoteAsset?: string;
  minNotional?: number;
  availableQuoteBalance?: number;
  fearAndGreed?: { score: number; label: string; trend: "Rising" | "Falling" | "Stable"; previousScore: number; weeklyAverage: number };
};

type BalanceApiResponse = {
  balances: BalanceItem[];
  defaultAsset: string;
  error?: string;
};

const LOADING_STEPS = ["Connecting to Binance", "Analysing 20 markets", "Asking Claude", "Executing order"];
const OPEN_POSITIONS_REFRESH_INTERVAL_MS = 60000;
const PORTFOLIO_COLORS = ["var(--accent-purple)", "var(--accent-green)", "var(--accent-yellow)", "var(--accent-red)", "var(--accent-blue)", "#06b6d4"];

function extractSpendFromPrompt(prompt: string): { amount: number; quoteAsset: string } | undefined {
  const match = prompt.match(/(\d+(?:\.\d+)?)\s*([a-z]{2,10})\b/i);
  if (!match) return undefined;
  const amount = Number(match[1]);
  const quoteAsset = match[2].toUpperCase();
  if (!Number.isFinite(amount) || amount <= 0) return undefined;
  return { amount, quoteAsset };
}

export default function TradePage() {
  const { user, logout, token } = useAuth();
  const [prompt, setPrompt] = useState("invest 10 USDT for maximum profit");
  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState(0);
  const [result, setResult] = useState<TradeRecord | null>(null);
  const [balances, setBalances] = useState<BalanceItem[]>([]);
  const [selectedAsset, setSelectedAsset] = useState<string>("");
  const [headerBalance, setHeaderBalance] = useState<BalanceData | null>(null);
  const [displayFreeBalance, setDisplayFreeBalance] = useState(0);
  const [balanceLoading, setBalanceLoading] = useState(true);
  const [assetBalanceLoading, setAssetBalanceLoading] = useState(false);
  const [botActive] = useState(true);
  const [clock, setClock] = useState(Date.now());
  const [analysisTick, setAnalysisTick] = useState(Date.now());
  const [strategy, setStrategy] = useState<StrategyState>({
    riskProfile: "moderate",
    maxLossPct: 15,
    profitTargetPct: 20,
    timeHorizon: "few_days",
    preferredAssets: [],
    excludedAssets: [],
    maxPerTrade: 50,
    stopLossFloor: 0,
  });
  const [excludedInput, setExcludedInput] = useState("");
  const [preferredInput, setPreferredInput] = useState("");
  const [preferencesSaving, setPreferencesSaving] = useState(false);
  const [preferencesMessage, setPreferencesMessage] = useState<string | null>(null);
  const [showPreferences, setShowPreferences] = useState(false);
  const [initialStrategy, setInitialStrategy] = useState<StrategyState | null>(null);
  const [pulseData, setPulseData] = useState<PulseItem[]>([]);
  const [pulseUpdatedAt, setPulseUpdatedAt] = useState<number | null>(null);
  const [pulseFlash, setPulseFlash] = useState(false);
  const [pulseRefreshing, setPulseRefreshing] = useState(false);
  const [tradePage, setTradePage] = useState(1);
  const [expandedTradeId, setExpandedTradeId] = useState<string | null>(null);
  const [positionsRefreshing, setPositionsRefreshing] = useState(false);
  const [positionsUpdatedAt, setPositionsUpdatedAt] = useState<number | null>(null);
  const [selectedPosition, setSelectedPosition] = useState<SellConfirmationPosition & { openedAt: string } | null>(null);
  const [isSellModalOpen, setIsSellModalOpen] = useState(false);
  const [isSelling, setIsSelling] = useState(false);
  const [sellResult, setSellResult] = useState<SellApiResponse | null>(null);
  const [sellErrorMessage, setSellErrorMessage] = useState<string | null>(null);

  const { data: tradeHistoryData, isLoading: tradesLoading, error: tradesError, refetch: refetchTradeHistory } = useTradeHistory(token, tradePage, 10);
  const { data: openPositionsData, isLoading: openPositionsLoading, error: openPositionsError, refetch: refetchOpenPositions } = useOpenPositions(token);
  const { data: userStats, isLoading: statsLoading, refetch: refetchStats } = useUserStats(token);

  useEffect(() => { void fetchAllBalances(); }, []);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await apiCall("/api/onboarding/strategy", { method: "GET", logout });
        if (!res.ok) return;
        const data = (await res.json()) as { strategy?: Partial<StrategyState> & { excludedAssets?: string[] } };
        if (!data.strategy) return;
        const s = data.strategy;
        setStrategy((prev) => ({
          ...prev,
          riskProfile: s.riskProfile ?? prev.riskProfile,
          maxLossPct: Number(s.maxLossPct ?? prev.maxLossPct),
          profitTargetPct: Number(s.profitTargetPct ?? prev.profitTargetPct),
          timeHorizon: s.timeHorizon ?? prev.timeHorizon,
          excludedAssets: Array.isArray(s.excludedAssets) ? s.excludedAssets.map((v) => String(v).toUpperCase()) : prev.excludedAssets,
          maxPerTrade: Number(s.maxPerTrade ?? prev.maxPerTrade),
          stopLossFloor: Number(s.stopLossFloor ?? prev.stopLossFloor),
        }));
        setInitialStrategy((prev) => ({
          riskProfile: s.riskProfile ?? prev?.riskProfile ?? "moderate",
          maxLossPct: Number(s.maxLossPct ?? prev?.maxLossPct ?? 15),
          profitTargetPct: Number(s.profitTargetPct ?? prev?.profitTargetPct ?? 20),
          timeHorizon: s.timeHorizon ?? prev?.timeHorizon ?? "few_days",
          preferredAssets: prev?.preferredAssets ?? [],
          excludedAssets: Array.isArray(s.excludedAssets) ? s.excludedAssets.map((v) => String(v).toUpperCase()) : prev?.excludedAssets ?? [],
          maxPerTrade: Number(s.maxPerTrade ?? prev?.maxPerTrade ?? 50),
          stopLossFloor: Number(s.stopLossFloor ?? prev?.stopLossFloor ?? 0),
        }));
      } catch { /* use defaults */ }
    };
    void load();
  }, [logout]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setAnalysisTick(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const fetchSingleAssetBalance = async (asset: string) => {
    setAssetBalanceLoading(true);
    try {
      const res = await apiCall("/api/balance", { method: "POST", body: { quoteAsset: asset }, logout });
      const data = (await res.json()) as BalanceData & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Failed to fetch balance.");
      setHeaderBalance(data);
    } catch { setHeaderBalance(null); }
    finally { setAssetBalanceLoading(false); }
  };

  const fetchAllBalances = async () => {
    setBalanceLoading(true);
    try {
      const res = await apiCall("/api/balance", { method: "POST", body: {}, logout });
      const data = (await res.json()) as BalanceApiResponse;
      if (!res.ok) throw new Error(data.error ?? "Failed to fetch balances.");
      setBalances(data.balances);
      const defaultAsset = data.balances.some((a) => a.asset === "USDT") ? "USDT" : (data.defaultAsset || data.balances[0]?.asset || "");
      setSelectedAsset(defaultAsset);
      const current = data.balances.find((a) => a.asset === defaultAsset);
      if (current) {
        setHeaderBalance({ free: current.free, used: current.used, total: current.total });
        setStrategy((prev) => ({ ...prev, stopLossFloor: prev.stopLossFloor > 0 ? prev.stopLossFloor : current.total * 0.8 }));
      } else {
        setHeaderBalance(null);
      }
    } finally { setBalanceLoading(false); }
  };

  useEffect(() => {
    if (!selectedAsset) return;
    void fetchSingleAssetBalance(selectedAsset);
  }, [selectedAsset]);

  useEffect(() => {
    const target = headerBalance?.free ?? 0;
    const duration = 600;
    const start = performance.now();
    const from = displayFreeBalance;
    let frame = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      setDisplayFreeBalance(from + (target - from) * p);
      if (p < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headerBalance?.free, selectedAsset]);

  const fetchMarketPulse = async () => {
    setPulseRefreshing(true);
    try {
      const res = await fetch("https://api.binance.com/api/v3/ticker/24hr");
      const data = (await res.json()) as Array<{ symbol: string; lastPrice: string; priceChangePercent: string }>;
      const top = data
        .filter((item) => item.symbol.endsWith("USDT"))
        .map((item) => ({ symbol: item.symbol, price: Number(item.lastPrice), change: Number(item.priceChangePercent) }))
        .filter((item) => Number.isFinite(item.price) && Number.isFinite(item.change))
        .sort((a, b) => b.change - a.change)
        .slice(0, 5);
      setPulseData(top);
      setPulseUpdatedAt(Date.now());
      setPulseFlash(true);
      window.setTimeout(() => setPulseFlash(false), 450);
    } catch { setPulseData([]); }
    finally { setPulseRefreshing(false); }
  };

  useEffect(() => {
    void fetchMarketPulse();
    const timer = window.setInterval(() => void fetchMarketPulse(), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let intervalId: number | null = null;
    const refresh = async () => {
      setPositionsRefreshing(true);
      await refetchOpenPositions();
      setPositionsUpdatedAt(Date.now());
      setPositionsRefreshing(false);
    };
    const start = () => { if (!intervalId) intervalId = window.setInterval(() => void refresh(), OPEN_POSITIONS_REFRESH_INTERVAL_MS); };
    const stop = () => { if (intervalId) { window.clearInterval(intervalId); intervalId = null; } };
    const onVisibility = () => { if (document.hidden) { stop(); } else { void refresh(); start(); } };
    void refresh();
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => { document.removeEventListener("visibilitychange", onVisibility); stop(); };
  }, [refetchOpenPositions]);

  const updateStrategy = <K extends keyof StrategyState>(key: K, value: StrategyState[K]) =>
    setStrategy((prev) => ({ ...prev, [key]: value }));

  const addExcludedAsset = (raw: string) => {
    const parsed = raw.trim().replace(/,/g, "").toUpperCase();
    if (!parsed) return;
    setStrategy((prev) => prev.excludedAssets.includes(parsed) ? prev : { ...prev, excludedAssets: [...prev.excludedAssets, parsed] });
    setExcludedInput("");
  };

  const addPreferredAsset = (raw: string) => {
    const parsed = raw.trim().replace(/,/g, "").toUpperCase();
    if (!parsed) return;
    setStrategy((prev) => prev.preferredAssets.includes(parsed) ? prev : { ...prev, preferredAssets: [...prev.preferredAssets, parsed] });
    setPreferredInput("");
  };

  const savePreferences = async () => {
    setPreferencesSaving(true);
    setPreferencesMessage(null);
    try {
      const res = await apiCall("/api/onboarding/strategy", {
        method: "POST",
        body: {
          riskProfile: strategy.riskProfile,
          maxLossPct: strategy.maxLossPct,
          profitTargetPct: strategy.profitTargetPct,
          timeHorizon: strategy.timeHorizon,
          excludedAssets: strategy.excludedAssets,
          maxPerTrade: strategy.maxPerTrade,
          stopLossFloor: strategy.stopLossFloor,
        },
        logout,
      });
      const data = (await res.json()) as { success?: boolean; message?: string };
      if (!res.ok) {
        setPreferencesMessage(data.message ?? "Could not save preferences.");
      } else {
        setPreferencesMessage("Preferences saved successfully.");
        setInitialStrategy(strategy);
      }
    } catch { setPreferencesMessage("Could not save preferences."); }
    finally { setPreferencesSaving(false); }
  };

  const hasPreferenceChanges = useMemo(() => {
    if (!initialStrategy) return false;
    const normalize = (v: StrategyState) => ({ ...v, preferredAssets: [...v.preferredAssets].sort(), excludedAssets: [...v.excludedAssets].sort() });
    return JSON.stringify(normalize(initialStrategy)) !== JSON.stringify(normalize(strategy));
  }, [initialStrategy, strategy]);

  const handleTrade = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!prompt.trim() || loading) return;
    setLoading(true);
    setLoadingStep(0);
    const spend = extractSpendFromPrompt(prompt);
    const ts = Date.now();
    try {
      const stepTimer = window.setInterval(() => setLoadingStep((c) => (c < LOADING_STEPS.length - 1 ? c + 1 : c)), 1500);
      const [res] = await Promise.all([
        apiCall("/api/trade", { method: "POST", body: { prompt, amount: spend?.amount, quoteAsset: spend?.quoteAsset, strategy }, logout }),
        new Promise((resolve) => window.setTimeout(resolve, 6000)),
      ]);
      window.clearInterval(stepTimer);
      const data = (await (res as Response).json()) as TradeApiResponse;
      if (!(res as Response).ok) {
        const record: TradeRecord = {
          kind: "error",
          message: data.error ?? "Trade rejected.",
          requested: data.requestedAmountToSpend,
          minNotional: data.minNotional,
          available: data.availableQuoteBalance,
          symbol: data.quoteAsset ? `${data.recommendation?.asset ?? ""}/${data.quoteAsset}` : undefined,
          quoteAsset: data.quoteAsset,
          fearAndGreed: data.fearAndGreed,
          timestamp: ts,
        };
        setResult(record);
      } else {
        const rec = data.recommendation;
        const order = data.order;
        const resolvedQuote = data.quoteAsset ?? spend?.quoteAsset ?? selectedAsset ?? "—";
        const record: TradeRecord = {
          kind: "success",
          asset: rec?.asset ?? "—",
          symbol: rec ? `${rec.asset}/${resolvedQuote}` : "—",
          reasoning: rec?.reasoning ?? "",
          confidence: rec?.confidence ?? 0,
          amountSpent: data.effectiveAmountToSpend ?? data.requestedAmountToSpend ?? 0,
          quoteAsset: resolvedQuote,
          price: Number(order?.average ?? 0),
          qty: Number(order?.filled ?? 0),
          orderId: String(order?.id ?? "—"),
          orderStatus: String(order?.status ?? "—").toUpperCase(),
          fearAndGreed: data.fearAndGreed,
          timestamp: ts,
        };
        setResult(record);
        void fetchAllBalances();
        void Promise.all([refetchOpenPositions(), refetchTradeHistory(), refetchStats()]);
      }
    } catch (err) {
      setResult({ kind: "error", message: err instanceof Error ? err.message : "Network error.", timestamp: ts });
    } finally {
      setLoading(false);
      setLoadingStep(0);
    }
  };

  const handleSell = async () => {
    if (!selectedPosition || isSelling) return;
    setIsSelling(true);
    setSellErrorMessage(null);
    try {
      const res = await apiCall("/api/sell", { method: "POST", body: { positionId: selectedPosition.id }, logout });
      const data = (await res.json()) as SellApiResponse;
      if (!res.ok) { setSellErrorMessage(data.error ?? "Failed to sell position."); return; }
      const heldForMs = new Date(data.closedAt).getTime() - new Date(selectedPosition.openedAt).getTime();
      setSellResult({ ...data, heldForMs });
      setIsSellModalOpen(false);
      setSelectedPosition(null);
      await Promise.all([refetchOpenPositions(), refetchTradeHistory(), refetchStats()]);
    } catch (error) {
      setSellErrorMessage(error instanceof Error ? error.message : "Failed to sell position.");
    } finally { setIsSelling(false); }
  };

  const detected = extractSpendFromPrompt(prompt);
  const latestDbTrade = tradeHistoryData.trades[0];
  const greetingHour = new Date().getHours();
  const greeting = greetingHour < 12 ? "Good morning" : greetingHour < 18 ? "Good afternoon" : "Good evening";

  const portfolioTotals = useMemo(() => {
    const totals = openPositionsData.reduce((acc, pos) => { acc.spent += pos.amountSpent ?? 0; acc.pnl += pos.profitLoss ?? 0; return acc; }, { spent: 0, pnl: 0 });
    return { ...totals, pct: totals.spent > 0 ? (totals.pnl / totals.spent) * 100 : 0 };
  }, [openPositionsData]);

  const heroSubtitle = useMemo(() => {
    if ((userStats?.openPositions ?? 0) > 0) return `Monitoring ${userStats?.openPositions ?? 0} active positions`;
    if ((userStats?.totalTrades ?? 0) === 0) return "Ready to make your first AI trade";
    return portfolioTotals.pct >= 0
      ? `Your portfolio is up ${portfolioTotals.pct.toFixed(2)}% overall`
      : `Your portfolio is down ${Math.abs(portfolioTotals.pct).toFixed(2)}% overall`;
  }, [portfolioTotals.pct, userStats?.openPositions, userStats?.totalTrades]);

  const localPositions = useMemo(() => {
    return openPositionsData.map((pos) => ({
      id: pos.id,
      symbol: pos.symbol,
      qty: pos.quantity,
      current: pos.currentPrice ?? pos.entryPrice,
    }));
  }, [openPositionsData]);

  return (
    <ProtectedRoute>
      <div className="trade-v2-page">
        <div className="landing-container trade-v2-container">
          <section className="pro-topbar">
            <div className="pro-topbar-left">
              <Link href="/" className="pro-logo">
                <Zap size={15} />
                TradeBot AI
              </Link>
              <div className="pro-status">
                <span className={`trade-v2-status-dot ${botActive ? "active" : "paused"}`} />
                {botActive ? "Bot Active" : "Bot Paused"}
              </div>
            </div>
            <div className="pro-topbar-right">
              <button
                type="button"
                className="pro-user-pill"
                onClick={() => { setShowPreferences((v) => !v); setPreferencesMessage(null); }}
              >
                <SlidersHorizontal size={14} />
                <span>My Preferences</span>
              </button>
              <span className="pro-time">{new Date(clock).toLocaleString()}</span>
              <button type="button" className="pro-user-pill" onClick={logout}>
                <span>{user?.name ?? "User"}</span>
                <LogOut size={14} />
              </button>
            </div>
          </section>

          {showPreferences ? (
            <PreferencesPanel
              strategy={strategy}
              excludedInput={excludedInput}
              preferredInput={preferredInput}
              preferencesSaving={preferencesSaving}
              preferencesMessage={preferencesMessage}
              hasChanges={hasPreferenceChanges}
              onStrategyChange={updateStrategy}
              onExcludedInputChange={setExcludedInput}
              onPreferredInputChange={setPreferredInput}
              onAddExcluded={addExcludedAsset}
              onAddPreferred={addPreferredAsset}
              onRemoveExcluded={(asset) => setStrategy((prev) => ({ ...prev, excludedAssets: prev.excludedAssets.filter((v) => v !== asset) }))}
              onRemovePreferred={(asset) => setStrategy((prev) => ({ ...prev, preferredAssets: prev.preferredAssets.filter((v) => v !== asset) }))}
              onSave={savePreferences}
              onClose={() => setShowPreferences(false)}
            />
          ) : null}

          <section className="pro-hero">
            <div>
              <h1>{greeting}, {user?.name ?? "Trader"}</h1>
              <p>{heroSubtitle}</p>
            </div>
            <div className="pro-hero-pills">
              <span><strong>{userStats?.totalTrades ?? 0}</strong>Total Trades</span>
              <span><strong>{formatBalance(userStats?.totalAmountInvested ?? 0)}</strong>Total Invested</span>
              <span><strong>{userStats?.openPositions ?? 0}</strong>Open Positions</span>
            </div>
          </section>

          <StatsGrid
            selectedAsset={selectedAsset}
            balances={balances}
            headerBalance={headerBalance}
            displayFreeBalance={displayFreeBalance}
            balanceLoading={balanceLoading}
            assetBalanceLoading={assetBalanceLoading}
            analysisTick={analysisTick}
            userStats={userStats}
            statsLoading={statsLoading}
            latestTrade={latestDbTrade ?? null}
            tradesLoading={tradesLoading}
            onAssetChange={setSelectedAsset}
            onRefreshBalance={() => void fetchSingleAssetBalance(selectedAsset)}
          />

          <OpenPositions
            positions={openPositionsData}
            loading={openPositionsLoading}
            error={!!openPositionsError}
            positionsUpdatedAt={positionsUpdatedAt}
            positionsRefreshing={positionsRefreshing}
            onRefresh={() => void refetchOpenPositions()}
            onSellClick={(position) => {
              setSelectedPosition(position);
              setSellErrorMessage(null);
              setIsSellModalOpen(true);
            }}
          />

          <section className="trade-v2-layout">
            <div className="trade-v2-main">
              <TradeCommandPanel
                prompt={prompt}
                loading={loading}
                loadingStep={loadingStep}
                detectedSpend={detected}
                onPromptChange={setPrompt}
                onSubmit={handleTrade}
              />
              <TradeResultCard
                result={result}
                loading={loading}
                loadingStep={loadingStep}
                sellResult={sellResult}
                onTradeAgain={setPrompt}
              />
            </div>
            <MarketPulseSidebar
              pulseData={pulseData}
              pulseFlash={pulseFlash}
              pulseRefreshing={pulseRefreshing}
              pulseUpdatedAt={pulseUpdatedAt}
              userStats={userStats}
              statsLoading={statsLoading}
            />
          </section>

          <section className="trade-v2-portfolio">
            <div className="trade-v2-card pro-card">
              <div className="pro-card-inner">
                <div className="pro-section-head">
                  <h3>Portfolio Overview</h3>
                </div>
                {localPositions.length === 0 ? (
                  <div className="pro-empty-state">
                    <PieChart size={40} />
                    <p className="title">Your portfolio is empty</p>
                    <div className="pro-stack">
                      <div className="pro-skeleton-line" />
                      <div className="pro-skeleton-line" />
                      <div className="pro-skeleton-line" />
                    </div>
                  </div>
                ) : (
                  <div className="pro-portfolio-chart">
                    {(() => {
                      const totalValue = localPositions.reduce((sum, pos) => sum + Math.max(0, pos.qty * pos.current), 0);
                      return (
                        <>
                          <div className="pro-holdings-bar">
                            {localPositions.map((pos, idx) => {
                              const value = Math.max(0, pos.qty * pos.current);
                              const pct = totalValue > 0 ? (value / totalValue) * 100 : 0;
                              return <div key={pos.id} style={{ width: `${Math.max(4, pct)}%`, background: PORTFOLIO_COLORS[idx % PORTFOLIO_COLORS.length] }} />;
                            })}
                          </div>
                          <div className="pro-holdings-labels">
                            {localPositions.map((pos) => {
                              const value = Math.max(0, pos.qty * pos.current);
                              const pct = totalValue > 0 ? (value / totalValue) * 100 : 0;
                              return <span key={pos.id}>{pos.symbol}: {pct.toFixed(1)}%</span>;
                            })}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>
          </section>

          <TradeHistory
            trades={tradeHistoryData.trades}
            totalCount={tradeHistoryData.totalCount}
            currentPage={tradeHistoryData.currentPage}
            totalPages={tradeHistoryData.totalPages}
            loading={tradesLoading}
            error={!!tradesError}
            expandedTradeId={expandedTradeId}
            onPageChange={setTradePage}
            onToggleExpand={(id) => setExpandedTradeId((current) => (current === id ? null : id))}
            onRetry={() => void refetchTradeHistory()}
          />
        </div>
      </div>

      <SellConfirmationModal
        isOpen={isSellModalOpen}
        onClose={() => {
          if (isSelling) return;
          setIsSellModalOpen(false);
          setSelectedPosition(null);
          setSellErrorMessage(null);
        }}
        onConfirm={handleSell}
        position={selectedPosition}
        isSelling={isSelling}
        errorMessage={sellErrorMessage}
      />
    </ProtectedRoute>
  );
}

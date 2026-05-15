"use client";

import { FormEvent, Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  LogOut,
  PieChart,
  SlidersHorizontal,
  Star,
  X,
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
import { formatBalance, formatRelativeTime } from "../../components/trade/types";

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

type PortfolioReportStatusResponse = {
  report: { id?: string; generatedAt?: string; status?: string; actedAt?: string } | null;
  message?: string;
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
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center text-sm text-zinc-400" aria-live="polite">
          Loading trade desk…
        </div>
      }
    >
      <TradePageContent />
    </Suspense>
  );
}

function TradePageContent() {
  const { user, logout, token } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tradeCommandRef = useRef<HTMLDivElement | null>(null);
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
  const [hasActivePortfolioReport, setHasActivePortfolioReport] = useState(false);
  const [portfolioReportGeneratedAt, setPortfolioReportGeneratedAt] = useState<string | null>(null);
  const [prefillAsset, setPrefillAsset] = useState<string | null>(null);
  const [prefillAmount, setPrefillAmount] = useState<number | null>(null);
  const [prefillQuote, setPrefillQuote] = useState<string>("USDT");
  const [prefillReportId, setPrefillReportId] = useState<string | null>(null);
  const [prefillBannerVisible, setPrefillBannerVisible] = useState(false);
  const [prefillPromptSeed, setPrefillPromptSeed] = useState<string | null>(null);
  const [prefillBalanceWarning, setPrefillBalanceWarning] = useState<string | null>(null);
  const [tradeFromPortfolioSuccess, setTradeFromPortfolioSuccess] = useState(false);

  const { data: tradeHistoryData, isLoading: tradesLoading, error: tradesError, refetch: refetchTradeHistory } = useTradeHistory(token, tradePage, 10);
  const { data: openPositionsData, isLoading: openPositionsLoading, error: openPositionsError, refetch: refetchOpenPositions } = useOpenPositions(token);
  const { data: userStats, isLoading: statsLoading, refetch: refetchStats } = useUserStats(token);

  useEffect(() => {
    if (!user || !user.isOnboarded) return;
    void fetchAllBalances();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.isOnboarded]);

  useEffect(() => {
    const asset = searchParams.get("asset")?.trim().toUpperCase();
    const amountRaw = searchParams.get("amount")?.trim();
    const quote = searchParams.get("quote")?.trim().toUpperCase() || "USDT";
    const reportId = searchParams.get("reportId")?.trim() ?? null;
    const amount = amountRaw ? Number(amountRaw) : NaN;
    if (asset && Number.isFinite(amount) && amount > 0) {
      const prefillPrompt = `invest ${amount} ${quote} in ${asset} for maximum profit`;
      setPrompt(prefillPrompt);
      setSelectedAsset(quote);
      setPrefillAsset(asset);
      setPrefillAmount(amount);
      setPrefillQuote(quote);
      setPrefillReportId(reportId);
      setPrefillBannerVisible(true);
      setPrefillPromptSeed(prefillPrompt);
      setTradeFromPortfolioSuccess(false);
      window.setTimeout(() => {
        tradeCommandRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!user) return;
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
  }, [user, logout]);

  useEffect(() => {
    if (!user) return;
    const loadPortfolioStatus = async () => {
      try {
        const res = await apiCall("/api/portfolio/report", { method: "GET", logout });
        const data = (await res.json()) as PortfolioReportStatusResponse;
        if (!res.ok || !data.report) {
          setHasActivePortfolioReport(false);
          setPortfolioReportGeneratedAt(null);
          return;
        }
        setHasActivePortfolioReport(data.report.status === "active");
        setPortfolioReportGeneratedAt(data.report.generatedAt ?? null);
      } catch {
        setHasActivePortfolioReport(false);
        setPortfolioReportGeneratedAt(null);
      }
    };
    void loadPortfolioStatus();
  }, [user, logout]);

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
    } catch {
      setBalances([]);
      setHeaderBalance(null);
    } finally { setBalanceLoading(false); }
  };

  useEffect(() => {
    if (!selectedAsset) return;
    void fetchSingleAssetBalance(selectedAsset);
  }, [selectedAsset]);

  useEffect(() => {
    if (!prefillBannerVisible || prefillAmount === null) return;
    if (prefillQuote.toUpperCase() !== selectedAsset.toUpperCase()) return;
    const available = Number(headerBalance?.free ?? 0);
    if (!Number.isFinite(available) || available <= 0) return;
    if (prefillAmount <= available) {
      setPrefillBalanceWarning(null);
      return;
    }
    const adjusted = Math.max(0, Math.floor((available - 1) * 10000) / 10000);
    if (adjusted <= 0) return;
    setPrefillAmount(adjusted);
    if (prefillAsset) {
      const adjustedPrompt = `invest ${adjusted} ${prefillQuote} in ${prefillAsset} for maximum profit`;
      setPrompt(adjustedPrompt);
      setPrefillPromptSeed(adjustedPrompt);
    }
    setPrefillBalanceWarning(
      `Suggested amount of ${prefillAmount} ${prefillQuote} exceeds your available balance of ${available.toFixed(2)} ${prefillQuote}. The amount has been adjusted.`
    );
  }, [headerBalance?.free, prefillAmount, prefillAsset, prefillBannerVisible, prefillQuote, selectedAsset]);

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
    if (!user || !user.isOnboarded) return;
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
  }, [user?.id, user?.isOnboarded, refetchOpenPositions]);

  const updateStrategy = <K extends keyof StrategyState>(key: K, value: StrategyState[K]) =>
    setStrategy((prev) => ({ ...prev, [key]: value }));

  const clearPortfolioPrefill = (clearPrompt = false) => {
    setPrefillBannerVisible(false);
    setPrefillAsset(null);
    setPrefillAmount(null);
    setPrefillReportId(null);
    setPrefillPromptSeed(null);
    setPrefillBalanceWarning(null);
    if (clearPrompt) {
      setPrompt("");
    }
  };

  const handlePromptChange = (value: string) => {
    setPrompt(value);
    if (
      prefillBannerVisible &&
      prefillPromptSeed &&
      value.trim() !== prefillPromptSeed.trim()
    ) {
      clearPortfolioPrefill(false);
    }
  };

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
        apiCall("/api/trade", {
          method: "POST",
          body: {
            prompt,
            asset: prefillBannerVisible ? prefillAsset ?? undefined : undefined,
            amount: spend?.amount,
            quoteAsset: spend?.quoteAsset,
            strategy,
            reportId: prefillBannerVisible ? prefillReportId : undefined
          },
          logout
        }),
        new Promise((resolve) => window.setTimeout(resolve, 6000)),
      ]);
      window.clearInterval(stepTimer);
      const data = (await (res as Response).json()) as TradeApiResponse;
      if (!(res as Response).ok) {
        setTradeFromPortfolioSuccess(false);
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
        setTradeFromPortfolioSuccess(Boolean(prefillBannerVisible && prefillReportId));
        if (prefillBannerVisible && prefillReportId) {
          clearPortfolioPrefill(false);
          try {
            const statusRes = await apiCall("/api/portfolio/report", { method: "GET", logout });
            const statusData = (await statusRes.json()) as PortfolioReportStatusResponse;
            if (statusRes.ok && statusData.report) {
              setHasActivePortfolioReport(statusData.report.status === "active");
              setPortfolioReportGeneratedAt(statusData.report.generatedAt ?? null);
            } else {
              setHasActivePortfolioReport(false);
            }
          } catch {
            // Ignore non-critical refresh failures.
          }
        } else {
          setTradeFromPortfolioSuccess(false);
        }
        void fetchAllBalances();
        void Promise.all([refetchOpenPositions(), refetchTradeHistory(), refetchStats()]);
      }
    } catch (err) {
      setTradeFromPortfolioSuccess(false);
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

  const userInitial = useMemo(() => {
    const n = user?.name?.trim();
    if (!n) return "T";
    return n.slice(0, 1).toUpperCase();
  }, [user?.name]);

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
        <div className="pro-topbar-bleed">
          <div className="landing-container">
            <section className="pro-topbar">
              <div className="pro-topbar-left">
                <Link href="/" className="pro-logo">
                  <Zap size={15} />
                  TradeBot AI
                </Link>
                <div className="pro-nav-links">
                  <Link href="/trade" className="pro-nav-link active">Trade</Link>
                  <Link href="/portfolio" className="pro-nav-link">Portfolio</Link>
                </div>
                <div className="pro-status">
                  <span className={`trade-v2-status-dot ${botActive ? "active" : "paused"}`} />
                  {botActive ? "Bot Active" : "Bot Paused"}
                </div>
              </div>
              <div className="pro-topbar-right">
                <button
                  type="button"
                  className={`pro-prefs-btn${showPreferences ? " active" : ""}`}
                  aria-expanded={showPreferences}
                  onClick={() => {
                    setShowPreferences((v) => !v);
                    setPreferencesMessage(null);
                  }}
                >
                  <SlidersHorizontal size={15} strokeWidth={2} aria-hidden />
                  <span className="pro-prefs-btn-label">My Preferences</span>
                </button>
                <span className="pro-topbar-divider" aria-hidden />
                <div className="pro-clock-pill" role="status" aria-live="polite" title="Local time">
                  <span className="pro-clock-pill-label">Local</span>
                  <span className="pro-clock-pill-value">{new Date(clock).toLocaleString()}</span>
                </div>
                <span className="pro-topbar-divider" aria-hidden />
                <div className="pro-user-cluster">
                  <div className="pro-user-strip" title="Signed in">
                    <span className="pro-user-avatar" aria-hidden>
                      {userInitial}
                    </span>
                    <span className="pro-user-name">{user?.name ?? "Trader"}</span>
                  </div>
                  <button type="button" className="pro-signout-btn" onClick={logout} aria-label="Log out">
                    <LogOut size={16} strokeWidth={2} aria-hidden />
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>

        <div className="landing-container trade-v2-container">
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
          <Link href="/portfolio" className="portfolio-nav-card">
            <div className="portfolio-nav-left">
              <div className="portfolio-nav-icon">
                <BarChart3 size={16} />
              </div>
              <div>
                <p className="portfolio-nav-title">Portfolio Analysis</p>
                <p className="portfolio-nav-subtitle">AI analysis of your holdings</p>
              </div>
            </div>
            <div className="portfolio-nav-right">
              {hasActivePortfolioReport && portfolioReportGeneratedAt ? (
                <span className="portfolio-nav-status updated">
                  <span className="dot" />
                  Updated {formatRelativeTime(portfolioReportGeneratedAt)}
                </span>
              ) : (
                <span className="portfolio-nav-status generate">Generate</span>
              )}
              <span className="portfolio-nav-btn">
                View Report <ArrowRight size={13} />
              </span>
            </div>
          </Link>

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
              <div ref={tradeCommandRef} id="trade-command-section" />
              {prefillBannerVisible && prefillAsset ? (
                <div
                  style={{
                    border: "1px solid rgba(168,85,247,0.35)",
                    background: "rgba(76,29,149,0.22)",
                    color: "#c4b5fd",
                    borderRadius: 10,
                    padding: "10px 12px",
                    marginBottom: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10
                  }}
                >
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                    <Star size={14} />
                    <span>Pre-filled from your Portfolio Analysis — asset {prefillAsset}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => clearPortfolioPrefill(true)}
                    aria-label="Dismiss prefill"
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "#c4b5fd",
                      cursor: "pointer",
                      display: "inline-flex"
                    }}
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : null}
              {prefillBannerVisible && prefillBalanceWarning ? (
                <div
                  style={{
                    border: "1px solid rgba(245,158,11,0.32)",
                    background: "rgba(120,53,15,0.24)",
                    color: "#fcd34d",
                    borderRadius: 10,
                    padding: "9px 11px",
                    marginBottom: 10,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    width: "100%"
                  }}
                >
                  <AlertTriangle size={14} />
                  <span>{prefillBalanceWarning}</span>
                </div>
              ) : null}
              <TradeCommandPanel
                prompt={prompt}
                loading={loading}
                loadingStep={loadingStep}
                detectedSpend={detected}
                onPromptChange={handlePromptChange}
                onSubmit={handleTrade}
              />
              <TradeResultCard
                result={result}
                loading={loading}
                loadingStep={loadingStep}
                sellResult={sellResult}
                onTradeAgain={handlePromptChange}
              />
              {tradeFromPortfolioSuccess && result?.kind === "success" ? (
                <div
                  style={{
                    marginTop: 10,
                    border: "1px solid rgba(168,85,247,0.28)",
                    background: "rgba(76,29,149,0.16)",
                    color: "#c4b5fd",
                    borderRadius: 10,
                    padding: "8px 10px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    flexWrap: "wrap"
                  }}
                >
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <Star size={13} />
                    <span>This trade was recommended by your Portfolio Analysis.</span>
                  </div>
                  <Link href="/portfolio" style={{ color: "#c4b5fd", textDecoration: "underline", fontSize: 12 }}>
                    View Report
                  </Link>
                </div>
              ) : null}
            </div>
            <MarketPulseSidebar
              pulseData={pulseData}
              pulseFlash={pulseFlash}
              pulseRefreshing={pulseRefreshing}
              pulseUpdatedAt={pulseUpdatedAt}
              userStats={userStats}
              statsLoading={statsLoading}
              logout={logout}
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

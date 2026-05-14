"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { ArrowUpRight, ArrowDownRight, Activity, Bot, Zap, LogOut, SlidersHorizontal } from "lucide-react";
import { ProtectedRoute } from "../../components/auth/ProtectedRoute";
import { useAuth } from "../../lib/context/AuthContext";
import { apiCall } from "../../lib/api";
import { useOpenPositions, useTradeHistory } from "../../hooks/useUserData";
import type { BalanceItem } from "../../components/trade/types";

type BalanceApiResponse = {
  balances: BalanceItem[];
  defaultAsset: string;
  error?: string;
};

type PriceMap = Record<string, number>;

type ActivityItem = {
  id: string;
  time: string;
  type: "decision" | "alert" | "system";
  title: string;
  body: string;
  confidence?: number;
  symbol?: string;
};

const STABLECOIN_PRICES: Record<string, number> = { USDT: 1, USDC: 1, BUSD: 1, TUSD: 1, DAI: 1 };

function formatUsd(v: number): string {
  if (!Number.isFinite(v)) return "$—";
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `$${v.toFixed(2)}`;
}

function timeLabel(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "—" : d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) + " UTC";
}

export default function MarketsPage() {
  const { user, logout, token } = useAuth();
  const [balances, setBalances] = useState<BalanceItem[]>([]);
  const [prices, setPrices] = useState<PriceMap>({});
  const [loading, setLoading] = useState(true);

  const { data: positions } = useOpenPositions(token);
  const { data: historyData } = useTradeHistory(token, 1, 20);

  const fetchBalances = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiCall("/api/balance", { method: "POST", body: {}, logout });
      const data = (await res.json()) as BalanceApiResponse;
      if (res.ok) setBalances(data.balances.filter((b) => b.total > 0));
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [logout]);

  const fetchPrices = useCallback(async (assets: string[]) => {
    const toFetch = assets.filter((a) => !(a in STABLECOIN_PRICES));
    if (toFetch.length === 0) return;
    try {
      const symbols = toFetch.map((a) => `${a}USDT`);
      const url = `https://api.binance.com/api/v3/ticker/price?symbols=${JSON.stringify(symbols)}`;
      const res = await fetch(url);
      const data = (await res.json()) as Array<{ symbol: string; price: string }>;
      const map: PriceMap = {};
      for (const item of data) {
        const asset = item.symbol.replace("USDT", "");
        map[asset] = Number(item.price);
      }
      setPrices(map);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { void fetchBalances(); }, [fetchBalances]);

  useEffect(() => {
    if (balances.length > 0) {
      void fetchPrices(balances.map((b) => b.asset));
    }
  }, [balances, fetchPrices]);

  const getPrice = (asset: string): number | null => {
    if (asset in STABLECOIN_PRICES) return STABLECOIN_PRICES[asset];
    return prices[asset] ?? null;
  };

  const userInitial = useMemo(() => {
    const n = user?.name?.trim();
    if (!n) return "T";
    return n.slice(0, 1).toUpperCase();
  }, [user?.name]);

  const totalValue = balances.reduce((sum, b) => {
    const price = getPrice(b.asset);
    return sum + (price ? b.total * price : 0);
  }, 0);

  // Build activity feed from trade history + monitoring notes
  const activityItems: ActivityItem[] = [];

  for (const pos of positions.slice(0, 5)) {
    if (pos.monitoringNotes && pos.lastMonitoredAt) {
      activityItems.push({
        id: `pos-${pos.id}`,
        time: timeLabel(pos.lastMonitoredAt),
        type: pos.status === "pending_sell" ? "alert" : "decision",
        title: pos.status === "pending_sell" ? `SELL ${pos.asset} – Pending` : `HOLD ${pos.asset}`,
        body: pos.monitoringNotes,
        confidence: undefined,
        symbol: pos.symbol,
      });
    }
  }

  for (const trade of historyData.trades.slice(0, 8)) {
    activityItems.push({
      id: `trade-${trade.id}`,
      time: timeLabel(trade.executedAt),
      type: trade.action === "SELL" ? "alert" : "decision",
      title: `${trade.action} ${trade.symbol}`,
      body: trade.reasoning
        ? trade.reasoning.slice(0, 100) + (trade.reasoning.length > 100 ? "…" : "")
        : `${trade.action} executed at market price.`,
      confidence: trade.confidence,
      symbol: trade.symbol,
    });
  }

  activityItems.sort((a, b) => b.time.localeCompare(a.time));

  const healthPct = Math.min(100, totalValue > 0 ? 70 + Math.min(30, positions.length * 5) : 40);

  return (
    <ProtectedRoute>
      <div className="bal-page">
        {/* Topbar */}
        <header className="pro-topbar">
          <div className="pro-topbar-left">
            <Link href="/trade" className="pro-logo">
              <Zap size={15} />
              TradeBot AI
            </Link>
            <nav className="bal-topnav">
              <Link href="/trade" className="bal-topnav-link">Dashboard</Link>
              <span className="bal-topnav-link active">Balance</span>
            </nav>
          </div>
          <div className="pro-topbar-right">
            <Link href="/trade" className="pro-desk-link" aria-label="Open trade desk">
              <SlidersHorizontal size={15} strokeWidth={2} aria-hidden />
              <span className="pro-desk-link-label">Trade desk</span>
            </Link>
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
        </header>

        <div className="bal-workspace">
          {/* ── Left Panel ── */}
          <section className="bal-left">

            {/* Total Portfolio Value */}
            <div className="bal-portfolio-card glass-card">
              <div className="bal-portfolio-head">
                <div>
                  <span className="bal-portfolio-label">Total Portfolio Value</span>
                  <div className="bal-portfolio-value-row">
                    {loading ? (
                      <div className="pro-skeleton-line" style={{ width: 200, height: 36 }} />
                    ) : (
                      <span className="bal-portfolio-value">{formatUsd(totalValue)}</span>
                    )}
                    {positions.length > 0 && (
                      <span className="bal-portfolio-change pos">
                        <ArrowUpRight size={14} />
                        {positions.length} open
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="bal-health-section">
                <div className="bal-health-row">
                  <span className="bal-health-label">AI Portfolio Health Rating</span>
                  <span className="bal-health-value" style={{ color: healthPct > 70 ? "var(--accent-green-on)" : "var(--accent-yellow-on)" }}>
                    {healthPct > 70 ? "Strong" : "Moderate"}
                  </span>
                </div>
                <div className="bal-health-bar">
                  <div className="bal-health-fill green" style={{ width: `${healthPct * 0.85}%` }} />
                  <div className="bal-health-fill amber" style={{ width: `${healthPct * 0.1}%` }} />
                  <div className="bal-health-fill red" style={{ width: `${100 - healthPct * 0.95}%` }} />
                </div>
              </div>
            </div>

            {/* Assets Table */}
            <div className="bal-assets-card glass-card">
              <div className="bal-assets-head">
                <h3 className="bal-assets-title">Assets</h3>
                <div className="bal-assets-tabs">
                  <span className="bal-tab active">Spot</span>
                  <span className="bal-tab">Margin</span>
                </div>
              </div>
              <div className="bal-table-wrap">
                <table className="bal-table">
                  <thead>
                    <tr>
                      <th>Asset</th>
                      <th className="right">Balance</th>
                      <th className="right hide-sm">Price</th>
                      <th className="right">Value (USD)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      [0, 1, 2].map((i) => (
                        <tr key={i}>
                          <td colSpan={4}><div className="pro-skeleton-line" style={{ margin: "10px 16px", height: 14 }} /></td>
                        </tr>
                      ))
                    ) : balances.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ textAlign: "center", color: "var(--text-muted)", padding: "24px 16px", fontSize: 13 }}>
                          No balances found
                        </td>
                      </tr>
                    ) : (
                      balances.map((b, idx) => {
                        const price = getPrice(b.asset);
                        const value = price ? b.total * price : null;
                        const allocPct = totalValue > 0 && value ? (value / totalValue * 100).toFixed(0) : "—";
                        const abbr = b.asset.slice(0, 4);
                        const colors = ["var(--accent-blue-on)", "var(--accent-green-on)", "var(--accent-yellow-on)", "var(--accent-red-on)", "var(--accent-purple-on)"];
                        return (
                          <tr key={b.asset}>
                            <td>
                              <div className="bal-asset-cell">
                                <div className="bal-asset-avatar" style={{ color: colors[idx % colors.length], borderColor: `${colors[idx % colors.length]}30` }}>
                                  {abbr}
                                </div>
                                <div>
                                  <div className="bal-asset-name">{b.asset}</div>
                                  <div className="bal-asset-alloc">Alloc: {allocPct}%</div>
                                </div>
                              </div>
                            </td>
                            <td className="right bal-data">{b.total.toFixed(4)}</td>
                            <td className="right bal-data-muted hide-sm">{price ? formatUsd(price) : "—"}</td>
                            <td className="right">
                              <div className="bal-data">{value ? formatUsd(value) : "—"}</div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* ── Right Panel: Live Monitor ── */}
          <aside className="bal-monitor glass-card">
            <div className="bal-monitor-head">
              <div className="bal-monitor-title">
                <Activity size={14} style={{ color: "var(--accent-blue-on)" }} />
                <span>Live Monitor</span>
              </div>
              <div className="bal-monitor-live">
                <span className="bal-live-dot" />
                <span>Active</span>
              </div>
            </div>

            <div className="bal-feed">
              {activityItems.length === 0 ? (
                <div className="bal-feed-empty">
                  <Bot size={28} style={{ opacity: 0.3 }} />
                  <p>No activity yet. Execute a trade to see AI decisions here.</p>
                </div>
              ) : (
                activityItems.map((item, idx) => (
                  <div key={item.id} className={`bal-feed-item${idx < activityItems.length - 1 ? " has-line" : ""}`}>
                    <div className="bal-feed-dot-col">
                      <span className={`bal-feed-dot ${item.type}`} />
                      {idx < activityItems.length - 1 && <span className="bal-feed-line" />}
                    </div>
                    <div className={`bal-feed-card ${item.type}`}>
                      <div className="bal-feed-card-head">
                        <span className="bal-feed-time">{item.time}</span>
                        {item.confidence !== undefined && (
                          <span className={`bal-feed-conf ${item.confidence >= 75 ? "high" : "medium"}`}>
                            Conf {item.confidence}%
                          </span>
                        )}
                        {item.type === "alert" && !item.confidence && (
                          <span className="bal-feed-alert-badge">Alert</span>
                        )}
                      </div>
                      <p className="bal-feed-title">{item.title}</p>
                      <p className="bal-feed-body">{item.body}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      </div>
    </ProtectedRoute>
  );
}

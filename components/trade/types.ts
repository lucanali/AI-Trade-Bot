export type { UserTrade, UserTradeResponse, OpenPosition, UserStats } from "../../hooks/useUserData";

export type BalanceData = {
  free: number;
  used: number;
  total: number;
};

export type BalanceItem = BalanceData & { asset: string };

export type TradeSuccess = {
  kind: "success";
  asset: string;
  symbol: string;
  reasoning: string;
  confidence: number;
  amountSpent: number;
  quoteAsset: string;
  price: number;
  qty: number;
  orderId: string;
  orderStatus: string;
  fearAndGreed?: { score: number; label: string; trend: "Rising" | "Falling" | "Stable"; previousScore: number; weeklyAverage: number };
  timestamp: number;
};

export type TradeError = {
  kind: "error";
  message: string;
  requested?: number;
  minNotional?: number;
  available?: number;
  symbol?: string;
  quoteAsset?: string;
  fearAndGreed?: { score: number; label: string; trend: "Rising" | "Falling" | "Stable"; previousScore: number; weeklyAverage: number };
  timestamp: number;
};

export type TradeRecord = TradeSuccess | TradeError;

export type PulseItem = { symbol: string; price: number; change: number };

export type StrategyState = {
  riskProfile: "conservative" | "moderate" | "aggressive";
  maxLossPct: number;
  profitTargetPct: number;
  timeHorizon: "today" | "few_days" | "one_week" | "one_month";
  preferredAssets: string[];
  excludedAssets: string[];
  maxPerTrade: number;
  stopLossFloor: number;
};

export type SellApiResponse = {
  success: boolean;
  message: string;
  order: unknown;
  finalRevenue: number;
  profitLoss: number;
  profitLossPct: number;
  asset: string;
  symbol: string;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  amountSpent: number;
  closedAt: string;
  heldForMs?: number;
  error?: string;
};

export function formatBalance(n: number): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatRelativeTime(value: number | string | Date): string {
  const now = Date.now();
  const ts = typeof value === "number" ? value : new Date(value).getTime();
  const diffSec = Math.max(1, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  return `${Math.floor(diffHour / 24)}d ago`;
}

export function formatDurationMs(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export const PRESETS = [
  "invest 10 USDT for maximum profit",
  "invest 50 USDT in the safest asset",
  "invest 100 USDT in the trending asset",
  "invest 200 USDT in the lowest risk asset",
  "rebalance my portfolio for stability",
  "invest 25 USDT in a high-confidence pick",
];

export const LOADING_STEPS = ["Connecting to Binance", "Analysing 20 markets", "Asking Claude", "Executing order"];

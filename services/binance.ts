import ccxt from "ccxt";
import type { ExchangeMarket, ExchangeTicker } from "./context-builder";
import type { ClaudeRecommendation } from "./claude";

export type BinanceMarketMetadata = {
  limits?: { cost?: { min?: number } };
  info?: { filters?: Array<{ filterType?: string; minNotional?: string }> };
};

type BinanceExchangeLike = {
  markets: Record<string, unknown>;
  loadMarkets: () => Promise<unknown>;
  fetchTickers: (symbols: string[]) => Promise<unknown>;
  fetchBalance: () => Promise<unknown>;
  createOrder: (
    symbol: string,
    type: string,
    side: string,
    amount: number,
    price: number | undefined,
    params: Record<string, unknown>
  ) => Promise<{
    id?: string | number;
    status?: string;
    filled?: number;
    amount?: number;
    average?: number;
    cost?: number;
  }>;
};


export function isBinanceTestnet(): boolean {
  return process.env.BINANCE_TESTNET !== "false";
}

export function createBinanceExchange(params: {
  apiKey: string;
  secret: string;
  sandbox?: boolean;
}) {
  const exchange = new ccxt.binance({
    apiKey: params.apiKey,
    secret: params.secret,
    enableRateLimit: true
  });
  exchange.setSandboxMode(params.sandbox ?? isBinanceTestnet());
  return exchange;
}

export async function loadMarkets(
  exchange: BinanceExchangeLike
): Promise<Record<string, ExchangeMarket>> {
  await exchange.loadMarkets();
  return exchange.markets as unknown as Record<string, ExchangeMarket>;
}

export function hasAnyActiveQuoteMarket(markets: ExchangeMarket[], quoteAsset: string): boolean {
  return markets.some((market) => market.active !== false && market.quote === quoteAsset);
}

const FETCH_TICKERS_CHUNK_SIZE = 50;

export async function fetchTickersForSymbols(
  exchange: BinanceExchangeLike,
  symbols: string[]
): Promise<Record<string, ExchangeTicker>> {
  const unique = [...new Set(symbols.map((s) => String(s ?? "").trim()).filter(Boolean))];
  if (unique.length === 0) {
    return {};
  }

  const merged: Record<string, ExchangeTicker> = {};
  for (let i = 0; i < unique.length; i += FETCH_TICKERS_CHUNK_SIZE) {
    const chunk = unique.slice(i, i + FETCH_TICKERS_CHUNK_SIZE);
    const batch = (await exchange.fetchTickers(chunk)) as unknown as Record<string, ExchangeTicker>;
    Object.assign(merged, batch);
  }
  return merged;
}

export function getMinNotional(market: BinanceMarketMetadata): number {
  const limitMin = Number(market.limits?.cost?.min ?? 0);
  if (Number.isFinite(limitMin) && limitMin > 0) {
    return limitMin;
  }

  const filters = market.info?.filters;
  const notionalFilter = filters?.find((filter) => filter.filterType === "MIN_NOTIONAL");
  const filterMin = Number(notionalFilter?.minNotional ?? 0);
  if (Number.isFinite(filterMin) && filterMin > 0) {
    return filterMin;
  }

  return 0;
}

export async function getAvailableQuoteBalance(
  exchange: BinanceExchangeLike,
  quoteAsset: string
): Promise<number> {
  const balance = (await exchange.fetchBalance()) as {
    free?: Record<string, number | undefined>;
    [key: string]: unknown;
  };
  const directEntry = balance[quoteAsset] as { free?: number } | undefined;
  return Number(directEntry?.free ?? balance.free?.[quoteAsset] ?? 0);
}

export async function placeMarketBuyOrder(params: {
  exchange: BinanceExchangeLike;
  symbol: string;
  amountToSpend: number;
}) {
  return params.exchange.createOrder(params.symbol, "market", "buy", 0, undefined, {
    quoteOrderQty: params.amountToSpend
  });
}

export function buildConsoleOutput(params: {
  recommendation: ClaudeRecommendation;
  symbol: string;
  amountSpent: number;
  quoteAsset: string;
  order: { id?: string | number; status?: string; filled?: number; amount?: number; average?: number; cost?: number };
}): string {
  const executedQty = Number(params.order.filled ?? params.order.amount ?? 0);
  const avgPrice = Number(
    params.order.average ?? (executedQty > 0 ? Number(params.order.cost ?? 0) / executedQty : 0)
  );

  const networkLabel = isBinanceTestnet() ? "Testnet" : "Mainnet";

  return [
    `Claude recommended: ${params.recommendation.asset}`,
    `Reasoning: ${params.recommendation.reasoning}`,
    `Confidence: ${params.recommendation.confidence}%`,
    "",
    `Order placed on Binance ${networkLabel}:`,
    `Asset: ${params.symbol}`,
    `Amount spent: ${params.amountSpent} ${params.quoteAsset}`,
    `Price: ${avgPrice}`,
    `Quantity bought: ${executedQty} ${params.recommendation.asset}`,
    `Order ID: ${String(params.order.id ?? "N/A")}`,
    `Status: ${String(params.order.status ?? "N/A").toUpperCase()}`
  ].join("\n");
}

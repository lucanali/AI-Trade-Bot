import type { FearAndGreedData } from "./data/fearAndGreed";
import { formatNewsForPrompt, type NewsData } from "./data/cryptoNews";
import { formatTrendsForPrompt, type TrendsResult } from "./data/googleTrends";
import type { UserStrategy } from "../lib/validators";

export type TickerSnapshot = {
  symbol: string;
  baseAsset: string;
  lastPrice: number;
  high24h: number;
  low24h: number;
  rangePositionPct: number;
  change24hPct: number;
  quoteVolume24h: number;
};

export type ExchangeMarket = {
  active?: boolean;
  spot?: boolean;
  quote?: string;
  symbol: string;
  base?: string;
  limits?: { cost?: { min?: number } };
  info?: { filters?: Array<{ filterType?: string; minNotional?: string }> };
};

export type ExchangeTicker = {
  last?: number;
  high?: number;
  low?: number;
  percentage?: number;
  quoteVolume?: number;
};

const MIN_24H_QUOTE_VOLUME = 100_000;
const MAX_MARKETS_FOR_CLAUDE = 20;

function getTickerNumber(ticker: ExchangeTicker, key: keyof ExchangeTicker): number {
  const value = Number(ticker[key] ?? 0);
  return Number.isFinite(value) ? value : 0;
}

export function getActiveQuoteMarkets(markets: ExchangeMarket[], quoteAsset: string): ExchangeMarket[] {
  return markets.filter((market) => {
    return (
      market.active !== false &&
      market.spot === true &&
      market.quote === quoteAsset &&
      typeof market.symbol === "string"
    );
  });
}

function computeRangePositionPct(lastPrice: number, high24h: number, low24h: number): number {
  const range = high24h - low24h;
  if (range <= 0 || !Number.isFinite(range)) {
    return 50;
  }
  const raw = ((lastPrice - low24h) / range) * 100;
  if (!Number.isFinite(raw)) {
    return 50;
  }
  return Math.round(raw * 10) / 10;
}

export function buildLiquidTickerUniverse(
  markets: ExchangeMarket[],
  tickersMap: Record<string, ExchangeTicker>
): TickerSnapshot[] {
  return markets
    .map((market) => {
      const ticker = tickersMap[market.symbol];
      if (!ticker) {
        return null;
      }
      const quoteVolume24h = getTickerNumber(ticker, "quoteVolume");
      if (quoteVolume24h < MIN_24H_QUOTE_VOLUME) {
        return null;
      }
      const lastPrice = getTickerNumber(ticker, "last");
      const high24h = getTickerNumber(ticker, "high");
      const low24h = getTickerNumber(ticker, "low");
      return {
        symbol: market.symbol,
        baseAsset: String(market.base),
        lastPrice,
        high24h,
        low24h,
        rangePositionPct: computeRangePositionPct(lastPrice, high24h, low24h),
        change24hPct: getTickerNumber(ticker, "percentage"),
        quoteVolume24h
      } satisfies TickerSnapshot;
    })
    .filter((ticker): ticker is TickerSnapshot => ticker !== null)
    .sort((a, b) => b.quoteVolume24h - a.quoteVolume24h)
    .slice(0, MAX_MARKETS_FOR_CLAUDE);
}

export function formatTickersForPrompt(tickers: TickerSnapshot[]): string {
  return tickers
    .map(
      (ticker, index) =>
        `${index + 1}. ${ticker.baseAsset} (${ticker.symbol}) | price: ${ticker.lastPrice.toFixed(8)} | 24h high: ${ticker.high24h.toFixed(8)} | 24h low: ${ticker.low24h.toFixed(8)} | range position: ${ticker.rangePositionPct.toFixed(1)}% from low | 24h change: ${ticker.change24hPct.toFixed(2)}% | 24h quote volume: ${ticker.quoteVolume24h.toFixed(2)}`
    )
    .join("\n");
}

function buildFearAndGreedInterpretation(label: string): string {
  const normalized = label.toLowerCase();
  if (normalized.includes("extreme greed") || normalized.includes("greed")) {
    return "Market is greedy — historically signals caution for new entries";
  }
  if (normalized.includes("extreme fear") || normalized.includes("fear")) {
    return "Market is fearful — can signal opportunity but with elevated volatility risk";
  }
  return "Market sentiment is balanced — rely more on asset-specific momentum and liquidity";
}

export function formatFearAndGreedForPrompt(fearAndGreed: FearAndGreedData): string {
  return [
    "MARKET SENTIMENT — Fear and Greed Index",
    `Current score: ${fearAndGreed.score} out of 100 (${fearAndGreed.label})`,
    `Yesterday: ${fearAndGreed.previousScore} (${fearAndGreed.trend.toLowerCase()} trend)`,
    `7-day average: ${fearAndGreed.weeklyAverage.toFixed(2)}`,
    `Interpretation: ${buildFearAndGreedInterpretation(fearAndGreed.label)}`
  ].join("\n");
}

function formatRiskRule(riskProfile: UserStrategy["riskProfile"]): string {
  if (riskProfile === "conservative") {
    return "- Conservative: Only recommend BTC or ETH. No altcoins regardless of signals.";
  }
  if (riskProfile === "moderate") {
    return "- Moderate: Recommend top 10 assets by market cap only. Avoid small cap tokens.";
  }
  return "- Aggressive: Any of the top 20 liquid assets is acceptable.";
}

function formatTimeRule(timeHorizon: UserStrategy["timeHorizon"]): string {
  if (timeHorizon === "today") {
    return "- Today: Prioritise assets with strong momentum in the last 24 hours and breaking news today.";
  }
  if (timeHorizon === "few_days") {
    return "- Few days: Balance momentum with trend strength. Avoid assets showing reversal signals.";
  }
  if (timeHorizon === "one_week") {
    return "- One week: Favour assets with consistent upward trends and growing search interest.";
  }
  return "- One month: Prioritise assets with strong fundamentals, rising adoption, and positive long term sentiment.";
}

function readableTimeHorizon(timeHorizon: UserStrategy["timeHorizon"]): string {
  if (timeHorizon === "today") return "Today";
  if (timeHorizon === "few_days") return "Few days";
  if (timeHorizon === "one_week") return "One week";
  return "One month";
}

function capitalizeRisk(riskProfile: UserStrategy["riskProfile"]): string {
  return `${riskProfile[0].toUpperCase()}${riskProfile.slice(1)}`;
}

export function formatStrategyForPrompt(strategy: UserStrategy): string {
  const preferredAssets =
    strategy.preferredAssets.length === 0
      ? "Open to all available assets"
      : strategy.preferredAssets.join(", ");
  const excludedAssets =
    strategy.excludedAssets.length === 0
      ? "None — consider all options"
      : `${strategy.excludedAssets.join(", ")} — NEVER recommend these assets`;

  const criticalExclusionLine =
    strategy.excludedAssets.length > 0
      ? `CRITICAL — never recommend these excluded assets under any circumstances: ${strategy.excludedAssets.join(", ")}`
      : "";

  return [
    "USER TRADING STRATEGY AND CONSTRAINTS",
    `Risk profile: ${capitalizeRisk(strategy.riskProfile)}`,
    `Investment amount guidance: Max ${strategy.maxPerTrade} USDC per trade`,
    `Max loss tolerance: ${strategy.maxLossPct}% — recommend exit if asset drops this much from entry price`,
    `Profit target: ${strategy.profitTargetPct}% — ideal exit point if this gain is reached`,
    `Time horizon: ${readableTimeHorizon(strategy.timeHorizon)} — short to medium term hold preferred`,
    `Preferred assets: ${preferredAssets}`,
    `Excluded assets: ${excludedAssets}`,
    `Stop loss floor: Do not trade if total balance drops below ${strategy.stopLossFloor} USDC`,
    "",
    "RISK PROFILE RULES:",
    formatRiskRule(strategy.riskProfile),
    "",
    "TIME HORIZON RULES:",
    formatTimeRule(strategy.timeHorizon),
    criticalExclusionLine
  ]
    .filter((line) => line.length > 0)
    .join("\n");
}

export function buildClaudeUserPrompt(params: {
  userPrompt: string;
  quoteAsset: string;
  requestedAmountToSpend: number;
  marketContextList: string;
  fearAndGreed: FearAndGreedData;
  newsData?: NewsData | null;
  trendsData?: TrendsResult | null;
  strategy?: UserStrategy | null;
}): string {
  const {
    userPrompt,
    quoteAsset,
    requestedAmountToSpend,
    marketContextList,
    fearAndGreed,
    newsData = null,
    trendsData = null,
    strategy = null
  } = params;
  const strategySection = strategy ? `${formatStrategyForPrompt(strategy)}\n\n` : "";
  const fearAndGreedSection = formatFearAndGreedForPrompt(fearAndGreed);
  const newsSection = newsData && newsData.items.length > 0 ? `\n${formatNewsForPrompt(newsData)}\n` : "";
  const trendsSection =
    trendsData && trendsData.assets.length > 0 ? `\n${formatTrendsForPrompt(trendsData)}\n` : "";
  return (
    `${strategySection}` +
    `${userPrompt}\n\n` +
    `Quote asset: ${quoteAsset}\n` +
    `Amount to invest: ${requestedAmountToSpend} ${quoteAsset}\n\n` +
    "Here are the top available assets right now with current price and 24h performance:\n" +
    "Range position shows where current price sits in today's high-low range. 0% means at daily low, 100% means at daily high. Near 100% suggests resistance ahead, near 0% suggests support nearby.\n" +
    `${marketContextList}\n\n` +
    `${fearAndGreedSection}\n\n` +
    `${newsSection}` +
    `${trendsSection}` +
    "Pick the single best asset base symbol from this list only."
  );
}

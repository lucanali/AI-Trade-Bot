export type TrendData = {
  asset: string;
  keyword: string;
  interestScore: number;
  weeklyChange: number;
  trend: "Surging" | "Rising" | "Stable" | "Falling";
};

export type TrendsResult = {
  assets: TrendData[];
};

const ASSET_KEYWORD_MAP: Record<string, string> = {
  BTC: "Bitcoin",
  ETH: "Ethereum",
  BNB: "Binance Coin",
  SOL: "Solana",
  XRP: "Ripple",
  ADA: "Cardano",
  DOGE: "Dogecoin",
  AVAX: "Avalanche crypto",
  LINK: "Chainlink crypto",
  DOT: "Polkadot crypto",
  MATIC: "Polygon crypto",
  UNI: "Uniswap crypto",
  ATOM: "Cosmos crypto",
  LTC: "Litecoin",
  WIF: "dogwifhat crypto",
  PEPE: "Pepe coin crypto",
  SHIB: "Shiba Inu crypto",
  OP: "Optimism crypto",
  ARB: "Arbitrum crypto",
  INJ: "Injective crypto"
};

const CACHE_DURATION_MS = 7200000;
const cache: { data: TrendsResult | null; timestamp: number } = {
  data: null,
  timestamp: 0
};

function averageForKeywordIndex(
  timelineData: Array<{ value?: number[] }>,
  keywordIndex: number
): number {
  if (timelineData.length === 0) {
    return 0;
  }
  const total = timelineData.reduce((sum, point) => sum + Number(point.value?.[keywordIndex] ?? 0), 0);
  return total / timelineData.length;
}

function toTrendLabel(weeklyChange: number): "Surging" | "Rising" | "Stable" | "Falling" {
  if (weeklyChange > 20) {
    return "Surging";
  }
  if (weeklyChange >= 5) {
    return "Rising";
  }
  if (weeklyChange >= -5) {
    return "Stable";
  }
  return "Falling";
}

export async function fetchGoogleTrends(assets: string[], apiKey?: string): Promise<TrendsResult> {
  if (!apiKey || !apiKey.trim()) {
    console.log("SerpApi key not configured — skipping Google Trends");
    return { assets: [] };
  }

  if (cache.data !== null && Date.now() - cache.timestamp < CACHE_DURATION_MS) {
    return cache.data;
  }

  const topAssets = assets.slice(0, 5);
  const keywords = topAssets.map((asset) => ASSET_KEYWORD_MAP[asset] ?? `${asset} crypto`);

  if (keywords.length === 0) {
    return { assets: [] };
  }

  try {
    const url = new URL("https://serpapi.com/search.json");
    url.searchParams.append("engine", "google_trends");
    url.searchParams.append("q", keywords.join(","));
    url.searchParams.append("date", "today 3-m");
    url.searchParams.append("data_type", "TIMESERIES");
    url.searchParams.append("api_key", apiKey);

    const response = await fetch(url);
    console.log(`SerpApi trends HTTP status: ${response.status}`);
    const parsed = (await response.json()) as {
      interest_over_time?: {
        timeline_data?: Array<{
          values?: Array<{ extracted_value?: number }>;
        }>;
      };
      error?: string;
      search_metadata?: { status?: string };
    };
    console.log(
      "SerpApi trends response keys:",
      Object.keys(parsed).slice(0, 8).join(", ")
    );
    if (parsed.error) {
      console.error("SerpApi trends error:", parsed.error);
    }
    if (parsed.search_metadata?.status) {
      console.log("SerpApi trends search status:", parsed.search_metadata.status);
    }

    const timelineData = parsed.interest_over_time?.timeline_data;
    if (!timelineData) {
      console.error("SerpApi trends missing interest_over_time.timeline_data");
      return { assets: [] };
    }
    console.log(`SerpApi timeline points: ${timelineData.length}`);

    const midpoint = Math.floor(timelineData.length / 2);
    const olderHalf = timelineData.slice(0, midpoint);
    const recentHalf = timelineData.slice(midpoint);

    const trendAssets = topAssets.map((asset, index) => {
      const recentAverage =
        recentHalf.length === 0
          ? 0
          : recentHalf.reduce((sum, point) => sum + Number(point.values?.[index]?.extracted_value ?? 0), 0) /
            recentHalf.length;
      const olderAverage =
        olderHalf.length === 0
          ? 0
          : olderHalf.reduce((sum, point) => sum + Number(point.values?.[index]?.extracted_value ?? 0), 0) /
            olderHalf.length;
      const weeklyChange =
        olderAverage === 0 ? 0 : ((recentAverage - olderAverage) / olderAverage) * 100;

      return {
        asset,
        keyword: keywords[index],
        interestScore: Math.round(recentAverage),
        weeklyChange: Math.round(weeklyChange * 10) / 10,
        trend: toTrendLabel(weeklyChange)
      } satisfies TrendData;
    });

    const result: TrendsResult = { assets: trendAssets };
    cache.data = result;
    cache.timestamp = Date.now();
    return result;
  } catch (error) {
    console.error("Google Trends fetch failed", error);
    return { assets: [] };
  }
}

export function formatTrendsForPrompt(trendsResult: TrendsResult): string {
  if (trendsResult.assets.length === 0) {
    return "";
  }

  const lines = ["GOOGLE TRENDS — search interest last 14 days"];
  for (const item of trendsResult.assets) {
    const signedWeeklyChange = `${item.weeklyChange >= 0 ? "+" : ""}${item.weeklyChange.toFixed(1)}`;
    lines.push(
      `- ${item.keyword} (${item.asset}): interest ${Math.round(item.interestScore)}/100 — ${item.trend} (${signedWeeklyChange}% vs previous 2 weeks)`
    );
  }
  lines.push(
    "Interpretation: Rising search interest often precedes price movement by 24-48 hours as retail investors research before buying."
  );
  return lines.join("\n");
}

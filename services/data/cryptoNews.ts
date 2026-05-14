export type CoinDeskCategory = {
  TYPE: string;
  ID: number;
  NAME: string;
  CATEGORY: string;
};

export type CoinDeskArticle = {
  TYPE: string;
  ID: number;
  PUBLISHED_ON: number;
  TITLE: string;
  SUBTITLE: string;
  BODY: string;
  URL: string;
  SENTIMENT: "POSITIVE" | "NEGATIVE" | "NEUTRAL";
  KEYWORDS: string;
  CATEGORY_DATA: CoinDeskCategory[];
};

export type CoinDeskResponse = {
  Data: CoinDeskArticle[];
  Err: Record<string, unknown>;
};

export type NewsItem = {
  title: string;
  subtitle: string;
  url: string;
  publishedAt: string;
  sentiment: "positive" | "negative" | "neutral";
  relevantAssets: string[];
};

export type NewsData = {
  items: NewsItem[];
  fetchedAt: Date;
};

const CACHE_DURATION_MS = 900000;
const SIX_HOURS_MS = 21600000;
const GENERAL_MARKET_CATEGORIES = new Set(["MARKET", "TRADING", "CRYPTOCURRENCY"]);

const cache: { data: NewsData | null; timestamp: number } = {
  data: null,
  timestamp: 0
};

function trimSubtitle(subtitle: string): string {
  const clean = subtitle.trim();
  if (clean.length <= 150) {
    return clean;
  }
  return `${clean.slice(0, 150).trimEnd()}...`;
}

export async function fetchCryptoNews(assets: string[], apiKey?: string): Promise<NewsData> {
  if (!apiKey || !apiKey.trim()) {
    return { items: [], fetchedAt: new Date() };
  }

  if (cache.data !== null && Date.now() - cache.timestamp < CACHE_DURATION_MS) {
    return cache.data;
  }

  try {
    const url = new URL("https://data-api.coindesk.com/news/v1/article/list");
    url.searchParams.append("api_key", apiKey);
    url.searchParams.append("lang", "EN");
    url.searchParams.append("limit", "50");
    url.searchParams.append("order_by", "PUBLISHED_ON");

    const response = await fetch(url, {
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json"
      }
    });

    const payload = (await response.json()) as CoinDeskResponse;
    if (!Array.isArray(payload.Data)) {
      return { items: [], fetchedAt: new Date() };
    }

    const now = Date.now();
    const assetSet = new Set(assets.map((asset) => asset.toUpperCase()));

    const items = payload.Data.filter(
      (article) => article.PUBLISHED_ON * 1000 > now - SIX_HOURS_MS
    )
      .map((article) => {
        const categories = Array.isArray(article.CATEGORY_DATA) ? article.CATEGORY_DATA : [];
        const upperCategories = categories
          .map((category) => String(category.CATEGORY ?? "").toUpperCase())
          .filter(Boolean);

        const relevantAssets = upperCategories.filter((category) => assetSet.has(category));
        const hasGeneralCategory = upperCategories.some((category) =>
          GENERAL_MARKET_CATEGORIES.has(category)
        );

        if (relevantAssets.length === 0 && !hasGeneralCategory) {
          return null;
        }

        return {
          title: article.TITLE,
          subtitle: trimSubtitle(article.SUBTITLE ?? ""),
          url: article.URL,
          publishedAt: new Date(article.PUBLISHED_ON * 1000).toISOString(),
          sentiment: article.SENTIMENT.toLowerCase() as "positive" | "negative" | "neutral",
          relevantAssets
        } satisfies NewsItem;
      })
      .filter((item): item is NewsItem => item !== null)
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, 8);

    const data: NewsData = {
      items,
      fetchedAt: new Date()
    };
    cache.data = data;
    cache.timestamp = Date.now();
    return data;
  } catch (error) {
    console.error("CoinDesk news fetch failed", error);
    return { items: [], fetchedAt: new Date() };
  }
}

export function formatNewsForPrompt(newsData: NewsData): string {
  if (newsData.items.length === 0) {
    return "No significant crypto news in the last 6 hours.";
  }

  const lines = ["RECENT NEWS — last 6 hours (CoinDesk)"];
  for (const item of newsData.items) {
    const sentiment = item.sentiment.toUpperCase();
    const assetsSuffix =
      item.relevantAssets.length > 0 ? ` (${item.relevantAssets.join(", ")})` : "";
    lines.push(`- [${sentiment}] ${item.title}${assetsSuffix}`);
  }
  return lines.join("\n");
}

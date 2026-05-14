export type WebSearchResult = {
  title: string;
  snippet: string;
  url: string;
  date?: string;
};

export type WebSearchResponse = {
  query: string;
  results: WebSearchResult[];
  error?: string;
};

const SERPAPI_KEY = process.env.SERPAPI_KEY;

const FETCH_TIMEOUT_MS = 10000;
const MAX_RESULTS = 5;
const CACHE_TTL_MS = 60_000;

const searchCache: Map<string, { result: WebSearchResponse; timestamp: number }> = new Map();

type SerpApiOrganicResult = {
  title?: string;
  snippet?: string;
  link?: string;
  date?: string;
};

type SerpApiResponse = {
  organic_results?: SerpApiOrganicResult[];
  error?: string;
};

export async function executeWebSearch(query: string): Promise<WebSearchResponse> {
  const normalisedQuery = query.trim();

  const cached = searchCache.get(normalisedQuery);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    console.log(`Using cached search result for: ${normalisedQuery}`);
    return cached.result;
  }

  if (!SERPAPI_KEY || !SERPAPI_KEY.trim()) {
    return {
      query: normalisedQuery,
      results: [],
      error: "SerpApi key not configured"
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const url = new URL("https://serpapi.com/search.json");
    url.searchParams.append("api_key", SERPAPI_KEY);
    url.searchParams.append("engine", "google");
    url.searchParams.append("q", normalisedQuery);
    url.searchParams.append("num", String(MAX_RESULTS));
    url.searchParams.append("gl", "us");
    url.searchParams.append("hl", "en");
    // Restrict results to the last 24 hours so Claude only sees fresh information.
    url.searchParams.append("tbs", "qdr:d");

    const response = await fetch(url, { signal: controller.signal });
    const parsed = (await response.json()) as SerpApiResponse;

    if (parsed.error) {
      const failure: WebSearchResponse = {
        query: normalisedQuery,
        results: [],
        error: parsed.error
      };
      return failure;
    }

    const organic = Array.isArray(parsed.organic_results) ? parsed.organic_results : [];
    const results: WebSearchResult[] = organic.slice(0, MAX_RESULTS).map((item) => ({
      title: typeof item.title === "string" ? item.title : "",
      snippet: typeof item.snippet === "string" ? item.snippet : "",
      url: typeof item.link === "string" ? item.link : "",
      date: typeof item.date === "string" && item.date.trim() ? item.date : undefined
    }));

    const success: WebSearchResponse = {
      query: normalisedQuery,
      results
    };

    searchCache.set(normalisedQuery, { result: success, timestamp: Date.now() });
    return success;
  } catch (error) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    const message = isAbort
      ? "web search timed out"
      : error instanceof Error
        ? error.message
        : "unknown web search error";
    console.error("Web search failed", error);
    return {
      query: normalisedQuery,
      results: [],
      error: message
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function formatSearchResultsForClaude(response: WebSearchResponse): string {
  if (response.results.length === 0) {
    return `No results found for "${response.query}"`;
  }

  const lines: string[] = [
    `Web Search Results for: "${response.query}"`,
    "Last 24 hours only",
    ""
  ];

  response.results.forEach((result, index) => {
    lines.push(`${index + 1}. ${result.title || "(untitled)"}`);
    if (result.snippet) {
      lines.push(`   ${result.snippet}`);
    }
    if (result.url) {
      lines.push(`   Source: ${result.url}`);
    }
    if (result.date) {
      lines.push(`   Date: ${result.date}`);
    }
    lines.push("");
  });

  return lines.join("\n").trimEnd();
}

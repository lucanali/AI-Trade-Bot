import Anthropic from "@anthropic-ai/sdk";
import { Prisma } from "@prisma/client";
import ccxt from "ccxt";
import { prisma } from "../lib/prisma";
import { decrypt } from "../lib/encryption";
import { fetchFearAndGreedIndex } from "./data/fearAndGreed";
import {
  fetchCryptoNews,
  formatNewsForPrompt,
  type NewsData
} from "./data/cryptoNews";
import { executeWebSearch, formatSearchResultsForClaude } from "./data/webSearch";
import { extractJsonObject } from "./claude";

const WEB_SEARCH_TOOL = {
  name: "web_search",
  description:
    "Search the web for current information about crypto markets, breaking news, regulatory updates, price movements, or any specific information needed for trading analysis. Only use this for information not already provided in the market data. Results are filtered to the last 24 hours.",
  input_schema: {
    type: "object" as const,
    properties: {
      query: {
        type: "string",
        description:
          "Specific search query for current crypto market information. Be specific - include asset names, dates, and relevant keywords."
      }
    },
    required: ["query"]
  }
};

const PORTFOLIO_MAX_TOOL_ITERATIONS = 3;
const PORTFOLIO_MAX_SEARCHES = 3;

const DUST_BALANCE = 0.000001;
const MIN_USDT_VALUE = 0.5;
const MIN_24H_QUOTE_VOLUME = 100000;
const STABLES = new Set(["USDT", "USDC"]);

export type AssetBalance = {
  asset: string;
  balance: number;
  usdtValue: number;
  currentPrice: number;
  change24h: number;
  symbol: string;
};

export type AssetAnalysisStatus = "Opportunity" | "Hold" | "Avoid" | "Deploy";
export type AssetAnalysisAction = "Buy" | "Hold" | "Avoid" | "Deploy";

export type AssetAnalysis = {
  asset: string;
  balance: number;
  usdtValue: number;
  currentPrice: number;
  change24h: number;
  status: AssetAnalysisStatus;
  reasoning: string;
  action: AssetAnalysisAction;
};

export type BestOpportunity = {
  fromAsset: string;
  fromAmount: number;
  toAsset: string;
  expectedToAmount?: number;
  suggestedAmount: number;
  asset: string;
  action: string;
  quoteAsset: string;
  holdingPeriod: string;
  expectedGain: string;
  confidence: number;
  reasoning: string;
};

export type PortfolioAnalysisResult = {
  reportId: string;
  assetAnalyses: AssetAnalysis[];
  bestOpportunity: BestOpportunity | null;
  assetsSelected: string[];
};

type StrategyDefaults = {
  riskProfile: string;
  maxLossPct: number;
  profitTargetPct: number;
  maxPerTrade: number;
};

function fisherYates<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j]!;
    copy[j] = tmp!;
  }
  return copy;
}

function isStable(asset: string): boolean {
  return STABLES.has(asset.toUpperCase());
}

function extractTextFromClaude(content: Anthropic.Messages.ContentBlock[]): string {
  return content
    .filter((block): block is Anthropic.Messages.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

function normalizeAssetAnalysisStatus(raw: string): AssetAnalysisStatus {
  const s = raw.trim().toLowerCase();
  if (s === "opportunity") return "Opportunity";
  if (s === "avoid") return "Avoid";
  if (s === "deploy") return "Deploy";
  return "Hold";
}

function normalizeAssetAnalysisAction(raw: string): AssetAnalysisAction {
  const s = raw.trim().toLowerCase();
  if (s === "buy") return "Buy";
  if (s === "avoid") return "Avoid";
  if (s === "deploy") return "Deploy";
  return "Hold";
}

type ClaudeAssetRow = {
  asset?: string;
  status?: string;
  reasoning?: string;
  action?: string;
};

type ParsedClaude = {
  assetAnalyses?: ClaudeAssetRow[];
  bestOpportunity?: Record<string, unknown>;
};

function parseAndValidateClaude(rawText: string): ParsedClaude {
  const jsonText = extractJsonObject(rawText);
  const parsed = JSON.parse(jsonText) as ParsedClaude;
  if (!Array.isArray(parsed.assetAnalyses)) {
    throw new Error("Invalid Claude portfolio response: assetAnalyses must be an array.");
  }
  const bo = parsed.bestOpportunity;
  if (!bo || typeof bo !== "object") {
    throw new Error("Invalid Claude portfolio response: bestOpportunity is missing.");
  }
  const required = [
    "fromAsset",
    "fromAmount",
    "toAsset",
    "holdingPeriod",
    "expectedGain",
    "confidence",
    "reasoning"
  ] as const;
  for (const key of required) {
    if (!(key in bo) || bo[key] === null || bo[key] === undefined) {
      throw new Error(`Invalid Claude portfolio response: bestOpportunity.${key} is missing.`);
    }
  }
  const conf = Number(bo.confidence);
  if (!Number.isFinite(conf)) {
    throw new Error("Invalid Claude portfolio response: bestOpportunity.confidence must be a number.");
  }
  const amt = Number(bo.fromAmount);
  if (!Number.isFinite(amt)) {
    throw new Error("Invalid Claude portfolio response: bestOpportunity.fromAmount must be a number.");
  }
  if (bo.expectedToAmount !== null && bo.expectedToAmount !== undefined) {
    const expectedToAmount = Number(bo.expectedToAmount);
    if (!Number.isFinite(expectedToAmount)) {
      throw new Error(
        "Invalid Claude portfolio response: bestOpportunity.expectedToAmount must be a number when provided."
      );
    }
  }
  return parsed;
}

function buildNewsSnippetForAsset(newsBundle: NewsData, asset: string): string {
  const upper = asset.toUpperCase();
  const forAsset = newsBundle.items
    .filter((item) => item.relevantAssets.some((a) => a.toUpperCase() === upper))
    .slice(0, 2);
  if (forAsset.length === 0) {
    return "No recent news available.";
  }
  return formatNewsForPrompt({ ...newsBundle, items: forAsset });
}

type BinanceExchange = InstanceType<typeof ccxt.binance>;

type MarketLike = {
  symbol: string;
  base?: string;
  quote?: string;
  active?: boolean;
};

type TickerLike = {
  last?: number;
  close?: number;
  percentage?: number;
  quoteVolume?: number;
};

async function fetchBalancesUsdtSorted(
  balanceResponse: Record<string, unknown>,
  marketsBySymbol: Record<string, MarketLike>,
  tickersBySymbol: Record<string, TickerLike>
): Promise<AssetBalance[]> {
  const out: AssetBalance[] = [];

  for (const code of Object.keys(balanceResponse)) {
    if (["info", "free", "used", "total", "timestamp", "datetime"].includes(code)) {
      continue;
    }
    const entry = balanceResponse[code];
    if (!entry || typeof entry !== "object") continue;
    const e = entry as { free?: number; used?: number; total?: number };
    const totalBal = Number(e.total ?? (Number(e.free ?? 0) + Number(e.used ?? 0)));
    if (!Number.isFinite(totalBal) || totalBal <= DUST_BALANCE) {
      continue;
    }

    const asset = code.toUpperCase();

    if (isStable(asset)) {
      out.push({
        asset,
        balance: totalBal,
        usdtValue: totalBal,
        currentPrice: 1,
        change24h: 0,
        symbol: `${asset}/USDT`
      });
      continue;
    }

    const symbol = `${asset}/USDT`;
    const market = marketsBySymbol[symbol];
    if (!market || market.active === false) {
      continue;
    }
    const t = tickersBySymbol[symbol];
    if (!t) {
      continue;
    }
    const price = Number(t.last ?? t.close ?? 0);
    let change24h = Number(t.percentage ?? 0);
    if (!Number.isFinite(price) || price <= 0) continue;
    if (!Number.isFinite(change24h)) change24h = 0;

    const usdtValue = totalBal * price;
    if (!Number.isFinite(usdtValue) || usdtValue <= MIN_USDT_VALUE) continue;

    out.push({
      asset,
      balance: totalBal,
      usdtValue,
      currentPrice: price,
      change24h,
      symbol
    });
  }

  out.sort((a, b) => b.usdtValue - a.usdtValue);
  return out;
}

function selectAssetsForAnalysis(balances: AssetBalance[]): string[] {
  if (balances.length <= 5) {
    return balances.map((b) => b.asset.toUpperCase());
  }

  const selected: string[] = [];
  const seen = new Set<string>();

  for (const stable of ["USDT", "USDC"]) {
    if (balances.some((b) => b.asset.toUpperCase() === stable) && !seen.has(stable)) {
      selected.push(stable);
      seen.add(stable);
    }
  }

  const othersUnique = [
    ...new Set(balances.filter((b) => !isStable(b.asset)).map((b) => b.asset.toUpperCase()))
  ];
  const shuffled = fisherYates([...othersUnique]);
  for (const sym of shuffled) {
    if (selected.length >= 5) break;
    if (!seen.has(sym)) {
      selected.push(sym);
      seen.add(sym);
    }
  }

  return selected;
}

function buildPrompt(params: {
  selectedBalances: AssetBalance[];
  availableTradingPairs: Array<{ symbol: string; quoteVolume: number }>;
  fearAndGreed: Awaited<ReturnType<typeof fetchFearAndGreedIndex>>;
  newsBundle: NewsData;
  strategy: StrategyDefaults;
}): string {
  const analysedSymbols = params.selectedBalances.map((b) => b.asset.toUpperCase());
  const overviewLines = params.selectedBalances.map((b) => {
    const idle =
      isStable(b.asset) ? ` (idle deployable capital)` : "";
    return `- ${b.asset} (${b.symbol}): balance ${b.balance.toFixed(8)}, price ${b.currentPrice.toFixed(8)} USDT, 24h change ${b.change24h.toFixed(2)}%, approx value ${b.usdtValue.toFixed(2)} USDT${idle}`;
  });

  const perAssetNews = params.selectedBalances
    .filter((b) => !isStable(b.asset))
    .map((b) => {
      const snippet = buildNewsSnippetForAsset(params.newsBundle, b.asset);
      return `=== ${b.asset} ===\n${snippet}`;
    })
    .join("\n\n");
  const availablePairsLines =
    params.availableTradingPairs.length > 0
      ? params.availableTradingPairs.map(
          (pair) => `- ${pair.symbol} ✓ (volume: $${(pair.quoteVolume / 1_000_000).toFixed(2)}M)`
        )
      : ["- No liquid active trading pairs found between selected held assets."];

  const fg = params.fearAndGreed;

  return [
    "USER PORTFOLIO ANALYSIS",
    "",
    "Section 1 — Portfolio Overview",
    ...overviewLines,
    "",
    "Section 2 — Market Data Per Asset",
    perAssetNews.trim().length > 0 ? perAssetNews : "(No non-stablecoin assets selected for news context.)",
    "",
    "Section 3 — Available Trading Pairs",
    ...availablePairsLines,
    "",
    "Section 4 — Overall Market Sentiment",
    `Fear and Greed Index: score ${fg.score}/100 (${fg.label}), trend: ${fg.trend}.`,
    "",
    "Section 5 — User Strategy Context",
    `Risk profile: ${params.strategy.riskProfile}`,
    `Max per trade: ${params.strategy.maxPerTrade} USDT`,
    `Profit target: ${params.strategy.profitTargetPct}%`,
    `Stop loss tolerance: ${params.strategy.maxLossPct}%`,
    "",
    "Section 6 — Instructions",
    "CRITICAL RULE — You must only recommend assets that appear in the portfolio list above. Never suggest buying, swapping into, or acquiring any asset that was not explicitly listed in this analysis. If the best opportunity involves acquiring a new asset it must be one already present in the user's portfolio list. This rule has no exceptions.",
    "Analyse each asset in this portfolio overview.",
    'For each non-stablecoin asset, assign status Opportunity, Hold, or Avoid with 1–2 sentences of reasoning.',
    "For stablecoin balances (USDT/USDC), use status Deploy explaining where idle capital should be deployed.",
    "Then identify the single best swap/action the user should take right now given their risk profile and deployable capital.",
    "Choose only from the available trading pairs listed above.",
    "Set bestOpportunity.action using these rules:",
    "- Use BUY when fromAsset is USDT or USDC and the user is purchasing a crypto asset.",
    "- Use SWAP only when both fromAsset and toAsset are non-stablecoin crypto assets.",
    "- Use HOLD when recommending to keep an existing position without adding more.",
    "- Use AVOID when the asset should not be traded right now.",
    "If the user is spending USDT or USDC to acquire a crypto asset, always use action BUY (not SWAP).",
    "The best opportunity must specify fromAsset, fromAmount, toAsset, expectedToAmount (optional), suggested holding period, expected gain range, and confidence 0–100.",
    `Never recommend deploying more than ${params.strategy.maxPerTrade} USDT in a single trade.`,
    `Double check your bestOpportunity recommendation. The toAsset or asset field must be one of these exact symbols: ${analysedSymbols.join(", ")}. If your recommendation is for any other symbol replace it with the best option from this list.`,
    "",
    "Section 7 — Response Format",
    "Respond only in raw valid JSON with no markdown or code fences.",
    `Use exactly this JSON structure:`,
    `{"assetAnalyses":[{"asset":"BTC","status":"Opportunity","reasoning":"one to two sentences","action":"Buy"}],"bestOpportunity":{"action":"BUY","fromAsset":"USDT","fromAmount":50,"toAsset":"BTC","expectedToAmount":0.0008,"holdingPeriod":"3-5 days","expectedGain":"8-15%","confidence":78,"reasoning":"two to three sentences explaining the pick"}}`
  ].join("\n");
}

export async function generatePortfolioAnalysis(userId: string): Promise<PortfolioAnalysisResult> {
  const exchangeConn = await prisma.exchangeConnection.findFirst({
    where: { userId, isActive: true }
  });

  if (!exchangeConn) {
    throw new Error("no active exchange connection found");
  }

  const stratRecord = await prisma.userStrategy.findUnique({
    where: { userId }
  });

  const strategy: StrategyDefaults = {
    riskProfile: stratRecord?.riskProfile ?? "moderate",
    maxLossPct: stratRecord?.maxLossPct ?? 15,
    profitTargetPct: stratRecord?.profitTargetPct ?? 20,
    maxPerTrade: stratRecord?.maxPerTrade ?? 100
  };

  const apiKey = decrypt(exchangeConn.encryptedApiKey);
  const apiSecret = decrypt(exchangeConn.encryptedApiSecret);

  const exchange = new ccxt.binance({
    apiKey,
    secret: apiSecret,
    enableRateLimit: true
  });
  exchange.setSandboxMode(exchangeConn.isTestnet);

  const marketsBySymbol = (await exchange.loadMarkets()) as unknown as Record<string, MarketLike>;
  const tickersBySymbol = (await exchange.fetchTickers()) as unknown as Record<string, TickerLike>;
  const rawBalance = (await exchange.fetchBalance()) as unknown as Record<string, unknown>;

  const assetBalancesAllRaw = await fetchBalancesUsdtSorted(
    rawBalance,
    marketsBySymbol,
    tickersBySymbol
  );

  const heldAssets = new Set(assetBalancesAllRaw.map((b) => b.asset.toUpperCase()));
  const connectedAssets = new Set<string>();
  const availableTradingPairs: Array<{ symbol: string; quoteVolume: number }> = [];
  const addedPairSymbols = new Set<string>();

  for (const market of Object.values(marketsBySymbol)) {
    if (!market || !market.symbol || market.active === false) {
      continue;
    }
    const base = (market.base ?? "").toUpperCase();
    const quote = (market.quote ?? "").toUpperCase();
    if (!base || !quote || !heldAssets.has(base) || !heldAssets.has(quote)) {
      continue;
    }

    const ticker = tickersBySymbol[market.symbol];
    const quoteVolume = Number(ticker?.quoteVolume ?? 0);
    if (!Number.isFinite(quoteVolume) || quoteVolume < MIN_24H_QUOTE_VOLUME) {
      continue;
    }

    connectedAssets.add(base);
    connectedAssets.add(quote);
    if (!addedPairSymbols.has(market.symbol)) {
      availableTradingPairs.push({ symbol: market.symbol, quoteVolume });
      addedPairSymbols.add(market.symbol);
    }
  }

  const assetBalancesAll: AssetBalance[] = [];
  for (const assetBalance of assetBalancesAllRaw) {
    const asset = assetBalance.asset.toUpperCase();
    if (isStable(asset) || connectedAssets.has(asset)) {
      assetBalancesAll.push(assetBalance);
      continue;
    }
    console.log(`Asset removed from analysis — no liquid market found ${asset}`);
  }

  if (assetBalancesAll.length === 0) {
    throw new Error("No eligible portfolio balances found (above dust and minimum USDT value).");
  }

  const selectedSymbols = selectAssetsForAnalysis(assetBalancesAll);
  const balanceByAsset = new Map(assetBalancesAll.map((b) => [b.asset.toUpperCase(), b]));
  const selectedBalances = selectedSymbols.map((sym) => balanceByAsset.get(sym)!);
  const selectedSet = new Set(selectedSymbols.map((s) => s.toUpperCase()));
  const availableTradingPairsForPrompt = availableTradingPairs.filter((pair) => {
    const [base, quote] = pair.symbol.split("/");
    return selectedSet.has((base ?? "").toUpperCase()) && selectedSet.has((quote ?? "").toUpperCase());
  });

  console.log(`Selected assets for analysis: ${selectedSymbols.join(", ")}`);

  const nonStablesForNews = selectedSymbols.filter((s) => !isStable(s));
  const coinDeskKey = process.env.COINDESK_API_KEY;

  const [fearAndGreed, newsBundleBase] = await Promise.all([
    fetchFearAndGreedIndex(),
    nonStablesForNews.length > 0
      ? fetchCryptoNews(nonStablesForNews, coinDeskKey)
      : Promise.resolve({ items: [], fetchedAt: new Date() } satisfies NewsData)
  ]);

  const tickerResults = await Promise.all(
    selectedSymbols.map(async (sym) => {
      const b = balanceByAsset.get(sym)!;
      if (isStable(sym)) {
        return { symbol: sym, price: 1, pct: 0 };
      }
      try {
        const t = await exchange.fetchTicker(`${sym}/USDT`);
        const price = Number(t.last ?? t.close ?? 0);
        const pct = Number(t.percentage ?? 0);
        return {
          symbol: sym,
          price: Number.isFinite(price) && price > 0 ? price : b.currentPrice,
          pct: Number.isFinite(pct) ? pct : b.change24h
        };
      } catch {
        return { symbol: sym, price: b.currentPrice, pct: b.change24h };
      }
    })
  );

  const selectedBalancesFresh = selectedBalances.map((b, idx) => {
    const snap = tickerResults[idx]!;
    if (isStable(b.asset)) {
      return b;
    }
    const price = snap.price;
    const change24h = snap.pct;
    const usdtValue = b.balance * price;
    return { ...b, currentPrice: price, change24h, usdtValue };
  });

  const userPrompt = buildPrompt({
    selectedBalances: selectedBalancesFresh,
    availableTradingPairs: availableTradingPairsForPrompt,
    fearAndGreed,
    newsBundle: newsBundleBase,
    strategy
  });

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey?.trim()) {
    throw new Error("ANTHROPIC_API_KEY is required for portfolio analysis.");
  }

  const client = new Anthropic({ apiKey: anthropicKey });
  const portfolioSystemPrompt =
    "You are an expert crypto portfolio analyst helping users understand their holdings and identify the best opportunities based on current market conditions.\n\nTool use guidance — You may search for current news and developments for specific assets in this portfolio when the provided news data is insufficient or outdated. Focus searches on the most promising assets rather than searching every asset. Maximum 3 searches per portfolio analysis.\n\nYou have access to a web_search tool that searches the internet for information from the last 24 hours. Use it sparingly to verify breaking news, regulatory updates, or current developments for the most promising assets in this portfolio when the provided news appears insufficient.\n\nCRITICAL OUTPUT RULE — When you are done using tools your final assistant message must contain ONLY the raw JSON object described in Section 7 of the user prompt and nothing else. Do not write any prefatory phrases like \"Proceeding\", \"Based on my research\", or \"Here is my analysis\". Do not wrap the JSON in markdown code fences. Do not append any commentary after the JSON. The very first character of your final message must be { and the very last character must be }.";

  const messages: Anthropic.Messages.MessageParam[] = [
    { role: "user", content: userPrompt }
  ];

  let claudeResp = await client.messages.create({
    model: "claude-sonnet-4-5",
    max_tokens: 1500,
    system: portfolioSystemPrompt,
    tools: [WEB_SEARCH_TOOL],
    tool_choice: { type: "auto" },
    messages
  });

  let portfolioSearchCount = 0;
  let portfolioIterations = 0;

  while (
    claudeResp.stop_reason === "tool_use" &&
    portfolioIterations < PORTFOLIO_MAX_TOOL_ITERATIONS
  ) {
    portfolioIterations += 1;

    const toolUseBlocks = claudeResp.content.filter(
      (block): block is Anthropic.Messages.ToolUseBlock => block.type === "tool_use"
    );

    const toolResultBlocks: Anthropic.Messages.ToolResultBlockParam[] = [];

    for (const toolUseBlock of toolUseBlocks) {
      if (toolUseBlock.name !== "web_search") {
        toolResultBlocks.push({
          type: "tool_result",
          tool_use_id: toolUseBlock.id,
          content: `Unknown tool: ${toolUseBlock.name}`,
          is_error: true
        });
        continue;
      }

      if (portfolioSearchCount >= PORTFOLIO_MAX_SEARCHES) {
        toolResultBlocks.push({
          type: "tool_result",
          tool_use_id: toolUseBlock.id,
          content:
            "Search limit reached for this portfolio analysis — continuing analysis with available data.",
          is_error: true
        });
        continue;
      }

      const input = (toolUseBlock.input ?? {}) as { query?: unknown };
      const query = typeof input.query === "string" ? input.query : "";

      if (!query.trim()) {
        toolResultBlocks.push({
          type: "tool_result",
          tool_use_id: toolUseBlock.id,
          content: "Search failed: empty query — continuing analysis with available data.",
          is_error: true
        });
        continue;
      }

      console.log(`Web search requested by Claude (portfolio): ${query}`);
      portfolioSearchCount += 1;

      const searchResponse = await executeWebSearch(query);

      if (searchResponse.error) {
        toolResultBlocks.push({
          type: "tool_result",
          tool_use_id: toolUseBlock.id,
          content: `Search failed: ${searchResponse.error} — continuing analysis with available data.`,
          is_error: true
        });
        continue;
      }

      toolResultBlocks.push({
        type: "tool_result",
        tool_use_id: toolUseBlock.id,
        content: formatSearchResultsForClaude(searchResponse)
      });
    }

    messages.push({ role: "assistant", content: claudeResp.content });
    messages.push({ role: "user", content: toolResultBlocks });

    claudeResp = await client.messages.create({
      model: "claude-sonnet-4-5",
      max_tokens: 1500,
      system: portfolioSystemPrompt,
      tools: [WEB_SEARCH_TOOL],
      tool_choice: { type: "auto" },
      messages
    });
  }

  console.log(
    `Claude performed ${portfolioSearchCount} web searches for portfolio analysis`
  );

  const rawText = extractTextFromClaude(claudeResp.content);
  const parsed = parseAndValidateClaude(rawText);
  const bo = parsed.bestOpportunity!;

  const rawBestOpportunity: BestOpportunity = {
    fromAsset: String(bo.fromAsset).trim().toUpperCase(),
    fromAmount: Math.min(Number(bo.fromAmount), strategy.maxPerTrade),
    toAsset: String(bo.toAsset).trim().toUpperCase(),
    expectedToAmount:
      bo.expectedToAmount === null || bo.expectedToAmount === undefined
        ? undefined
        : Number(bo.expectedToAmount),
    suggestedAmount: Math.min(Number(bo.fromAmount), strategy.maxPerTrade),
    asset: String(bo.toAsset).trim().toUpperCase(),
    action: String(bo.action ?? "BUY").trim().toUpperCase() || "BUY",
    quoteAsset: String(bo.fromAsset).trim().toUpperCase(),
    holdingPeriod: String(bo.holdingPeriod),
    expectedGain: String(bo.expectedGain),
    confidence: Math.max(0, Math.min(100, Number(bo.confidence))),
    reasoning: String(bo.reasoning).trim()
  };

  const assetAnalyses: AssetAnalysis[] = selectedSymbols.map((sym, idx) => {
    const fresh = selectedBalancesFresh[idx]!;
    const claudeRow = parsed.assetAnalyses!.find(
      (a) => String(a.asset ?? "").toUpperCase() === sym
    );
    const reasoning =
      typeof claudeRow?.reasoning === "string" && claudeRow.reasoning.trim().length > 0
        ? claudeRow.reasoning.trim()
        : "No analysis returned for this asset.";
    const status = normalizeAssetAnalysisStatus(
      typeof claudeRow?.status === "string" ? claudeRow.status : "Hold"
    );
    const action = normalizeAssetAnalysisAction(
      typeof claudeRow?.action === "string" ? claudeRow.action : "Hold"
    );
    return {
      asset: sym,
      balance: fresh.balance,
      usdtValue: fresh.usdtValue,
      currentPrice: fresh.currentPrice,
      change24h: fresh.change24h,
      status,
      reasoning,
      action
    };
  });

  const selectedSetUpper = new Set(selectedSymbols.map((s) => s.toUpperCase()));
  const normalizedToAsset = rawBestOpportunity.toAsset.toUpperCase();
  let bestOpportunity: BestOpportunity | null = rawBestOpportunity;
  if (!selectedSetUpper.has(normalizedToAsset)) {
    console.warn(
      "Claude recommended an asset outside the analysed list",
      rawBestOpportunity.toAsset,
      "falling back to best asset from list"
    );
    const fallbackAsset =
      assetAnalyses.find((a) => a.status === "Opportunity") ??
      assetAnalyses.find((a) => a.status === "Hold");

    if (fallbackAsset) {
      bestOpportunity = {
        ...rawBestOpportunity,
        toAsset: fallbackAsset.asset.toUpperCase(),
        asset: fallbackAsset.asset.toUpperCase(),
        confidence: 50,
        reasoning:
          "The originally suggested asset is not available for trading. This is the best alternative from your current holdings."
      };
    } else {
      bestOpportunity = null;
    }
  }

  await prisma.portfolioReport.updateMany({
    where: { userId, status: "active" },
    data: { status: "expired" }
  });

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const createdReport = await prisma.portfolioReport.create({
    data: {
      userId,
      generatedAt: now,
      assetsAnalysed: assetAnalyses as unknown as Prisma.InputJsonValue,
      bestOpportunity:
        bestOpportunity === null
          ? Prisma.JsonNull
          : (bestOpportunity as unknown as Prisma.InputJsonValue),
      assetsSelected: selectedSymbols as unknown as Prisma.InputJsonValue,
      status: "active",
      expiresAt
    },
    select: { id: true }
  });

  return {
    reportId: createdReport.id,
    assetAnalyses,
    bestOpportunity,
    assetsSelected: selectedSymbols
  };
}

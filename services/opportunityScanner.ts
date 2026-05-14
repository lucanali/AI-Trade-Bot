import Anthropic from "@anthropic-ai/sdk";
import type { ExchangeMarket, ExchangeTicker } from "./context-builder";
import {
  createBinanceExchange,
  fetchTickersForSymbols,
  getAvailableQuoteBalance,
  getMinNotional,
  loadMarkets
} from "./binance";
import { fetchCryptoNews } from "./data/cryptoNews";
import { fetchFearAndGreedIndex } from "./data/fearAndGreed";
import { decrypt } from "../lib/encryption";
import { prisma } from "../lib/prisma";

const MIN_QUOTE_VOLUME_24H = 500_000;
const TOP_MARKETS = 15;
const SCORE_POOL = 55;
const MIN_VALIDATED = 3;
const NEWS_TOP = 8;
const MIN_STABLE_DEPLOY_USDT = 5;
/** Liquid spot quotes to scan (not only stables — user may trade e.g. SOL/BTC with BTC balance). */
const SCANNER_QUOTE_ASSETS = ["USDT", "USDC", "BTC", "ETH", "BNB", "FDUSD"] as const;
const SCANNER_BASE_COOLDOWN_MS = 72 * 60 * 60 * 1000;
/** After a Slack opportunity is sent, do not suggest these bases again for this window (stops XRP spam every 10 min). */
const NOTIFY_BASE_REPEAT_WINDOW_MS = 4 * 60 * 60 * 1000;
const STABLE_QUOTES_FOR_POOL = new Set(["USDT", "USDC"]);

type ScannerNotifyRec = { base: string; at: number };
const scannerSlackNotifyHistory = new Map<string, ScannerNotifyRec[]>();

export function recordScannerSlackBase(userId: string, baseAsset: string): void {
  const b = baseAsset.toUpperCase();
  const list = scannerSlackNotifyHistory.get(userId) ?? [];
  list.push({ base: b, at: Date.now() });
  scannerSlackNotifyHistory.set(userId, list.slice(-40));
}

function basesRecentlyMessagedOnSlack(userId: string, windowMs: number): Set<string> {
  const now = Date.now();
  const out = new Set<string>();
  for (const r of scannerSlackNotifyHistory.get(userId) ?? []) {
    if (now - r.at <= windowMs) {
      out.add(r.base);
    }
  }
  return out;
}

function buildDiverseClaudePool(validated: InternalCandidate[], userId: string): InternalCandidate[] {
  const minuteBucket = Math.floor(Date.now() / 60_000);
  const seed = `${userId}:${minuteBucket}:${validated.length}`;
  const altQuoted = validated.filter((c) => !STABLE_QUOTES_FOR_POOL.has(c.quoteAsset));
  const stableQuoted = validated.filter((c) => STABLE_QUOTES_FOR_POOL.has(c.quoteAsset));
  const shAlt = shuffleDeterministic(altQuoted, `${seed}:alt`);
  const shSt = shuffleDeterministic(stableQuoted, `${seed}:st`);

  let altSlots = 0;
  if (altQuoted.length > 0) {
    altSlots = Math.min(altQuoted.length, TOP_MARKETS - 1);
    if (altQuoted.length >= 4) {
      altSlots = Math.max(altSlots, Math.min(altQuoted.length, 10));
    }
  }

  const pool: InternalCandidate[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < Math.min(altSlots, shAlt.length); i += 1) {
    const c = shAlt[i]!;
    if (!seen.has(c.symbol)) {
      pool.push(c);
      seen.add(c.symbol);
    }
  }
  for (const c of shSt) {
    if (pool.length >= TOP_MARKETS) break;
    if (!seen.has(c.symbol)) {
      pool.push(c);
      seen.add(c.symbol);
    }
  }
  for (const c of shAlt) {
    if (pool.length >= TOP_MARKETS) break;
    if (!seen.has(c.symbol)) {
      pool.push(c);
      seen.add(c.symbol);
    }
  }
  if (pool.length < TOP_MARKETS) {
    const rest = shuffleDeterministic(
      validated.filter((c) => !seen.has(c.symbol)),
      `${seed}:rest`
    );
    for (const c of rest) {
      if (pool.length >= TOP_MARKETS) break;
      pool.push(c);
      seen.add(c.symbol);
    }
  }
  return pool;
}

export type TradeableAsset = {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  currentPrice: number;
  change24h: number;
  volume24h: number;
  userBalance: number;
};

export type OpportunityResult = {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  suggestedAmount: number;
  currentPrice: number;
  confidence: number;
  reasoning: string;
  holdingPeriod: string;
  expectedGain: string;
  isValidated: boolean;
};

type InternalCandidate = TradeableAsset & {
  market: ExchangeMarket;
  /** Order size in `quoteAsset` for this pair (from USDT budget / quote price). */
  spendQuote: number;
};

function tickerNum(t: ExchangeTicker, key: keyof ExchangeTicker): number {
  const v = Number(t[key] ?? 0);
  return Number.isFinite(v) ? v : 0;
}

function mulberry32(seed: number): () => number {
  return function next() {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleDeterministic<T>(items: T[], seedKey: string): T[] {
  let h = 2166136261;
  for (let i = 0; i < seedKey.length; i += 1) {
    h ^= seedKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rnd = mulberry32(h >>> 0);
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

function quoteAssetUsdPrice(
  quote: string,
  tickers: Record<string, ExchangeTicker>,
  marketsBySymbol: Record<string, ExchangeMarket>
): number {
  const q = quote.toUpperCase();
  if (q === "USDT") return 1;
  if (q === "USDC") {
    const px = tickers["USDC/USDT"] as ExchangeTicker | undefined;
    const v = px ? tickerNum(px, "last") : 1;
    return v > 0 ? v : 1;
  }
  const direct = `${q}/USDT`;
  if (marketsBySymbol[direct]) {
    const t = tickers[direct] as ExchangeTicker | undefined;
    const v = t ? tickerNum(t, "last") : 0;
    if (v > 0) return v;
  }
  const viaUsdc = `${q}/USDC`;
  if (marketsBySymbol[viaUsdc]) {
    const t = tickers[viaUsdc] as ExchangeTicker | undefined;
    const v = t ? tickerNum(t, "last") : 0;
    const usdcUsd = quoteAssetUsdPrice("USDC", tickers, marketsBySymbol);
    if (v > 0 && usdcUsd > 0) return v * usdcUsd;
  }
  return 0;
}

function parseExcluded(raw: unknown): Set<string> {
  if (!Array.isArray(raw)) return new Set();
  return new Set(
    raw
      .map((x) => String(x ?? "").trim().toUpperCase())
      .filter(Boolean)
  );
}

function extractClaudeText(content: Anthropic.Messages.ContentBlock[]): string {
  return content
    .filter((block): block is Anthropic.Messages.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

function parseOpportunityJson(raw: string): {
  baseAsset: string;
  quoteAsset: string;
  suggestedAmount: number;
  confidence: number;
  reasoning: string;
  holdingPeriod: string;
  expectedGain: string;
} {
  const cleaned = raw.replace(/```json|```/gi, "").trim();
  const parsed = JSON.parse(cleaned) as Record<string, unknown>;
  const baseAsset = String(parsed.baseAsset ?? "").trim().toUpperCase();
  const quoteAsset = String(parsed.quoteAsset ?? "USDT").trim().toUpperCase();
  const suggestedAmount = Number(parsed.suggestedAmount);
  const confidence = Number(parsed.confidence);
  const reasoning = String(parsed.reasoning ?? "").trim();
  const holdingPeriod = String(parsed.holdingPeriod ?? "").trim();
  const expectedGain = String(parsed.expectedGain ?? "").trim();
  if (!baseAsset) throw new Error("Missing baseAsset");
  if (!Number.isFinite(suggestedAmount)) throw new Error("Invalid suggestedAmount");
  if (!Number.isFinite(confidence)) throw new Error("Invalid confidence");
  if (!reasoning) throw new Error("Missing reasoning");
  const q = quoteAsset.toUpperCase();
  return {
    baseAsset,
    quoteAsset: q,
    suggestedAmount,
    confidence,
    reasoning,
    holdingPeriod: holdingPeriod || "2-3 days",
    expectedGain: expectedGain || "—"
  };
}

async function validateCandidate(
  exchange: Parameters<typeof getAvailableQuoteBalance>[0],
  market: ExchangeMarket,
  symbol: string,
  quoteAsset: string,
  spendQuote: number,
  ticker: ExchangeTicker
): Promise<{ ok: true; candidate: InternalCandidate } | { ok: false; reason: string }> {
  if (market.active === false) {
    return { ok: false, reason: `${symbol}: market inactive` };
  }
  if (!Number.isFinite(spendQuote) || spendQuote <= 0) {
    return { ok: false, reason: `${symbol}: invalid spend size` };
  }
  const minNotional = getMinNotional(market);
  if (minNotional > 0 && spendQuote < minNotional) {
    return {
      ok: false,
      reason: `${symbol}: spend ${spendQuote} ${quoteAsset} below min notional ${minNotional}`
    };
  }
  const available = await getAvailableQuoteBalance(exchange, quoteAsset);
  if (available < spendQuote) {
    return {
      ok: false,
      reason: `${symbol}: insufficient ${quoteAsset} (need ${spendQuote}, have ${available})`
    };
  }
  const currentPrice = tickerNum(ticker, "last");
  const change24h = tickerNum(ticker, "percentage");
  const volume24h = tickerNum(ticker, "quoteVolume");
  return {
    ok: true,
    candidate: {
      symbol,
      baseAsset: String(market.base).toUpperCase(),
      quoteAsset,
      currentPrice,
      change24h,
      volume24h,
      userBalance: available,
      market,
      spendQuote
    }
  };
}

export async function findBestOpportunity(userId: string): Promise<OpportunityResult | null> {
  const exchangeConnection = await prisma.exchangeConnection.findFirst({
    where: { userId, isActive: true }
  });
  const userStrategy = await prisma.userStrategy.findUnique({
    where: { userId }
  });
  if (!exchangeConnection) {
    return null;
  }

  const exchange = createBinanceExchange({
    apiKey: decrypt(exchangeConnection.encryptedApiKey),
    secret: decrypt(exchangeConnection.encryptedApiSecret),
    sandbox: exchangeConnection.isTestnet
  });

  const balance = (await exchange.fetchBalance()) as {
    free?: Record<string, number | undefined>;
  };
  const free = balance.free ?? {};
  const usdtFree = Number(free.USDT ?? 0) || 0;
  const usdcFree = Number(free.USDC ?? 0) || 0;
  const deployableStables = usdtFree + usdcFree;

  if (deployableStables < MIN_STABLE_DEPLOY_USDT) {
    console.log(`No deployable capital found for user ${userId}`);
    return null;
  }

  const maxPerTrade = Number(userStrategy?.maxPerTrade ?? 100);
  const budgetUsdt = Math.min(maxPerTrade, 0.3 * deployableStables);
  if (!Number.isFinite(budgetUsdt) || budgetUsdt <= 0) {
    console.log(`No deployable capital found for user ${userId}`);
    return null;
  }

  const sinceCooldown = new Date(Date.now() - SCANNER_BASE_COOLDOWN_MS);
  const [openPositions, recentScannerPositions, recentScannerTrades] = await Promise.all([
    prisma.position.findMany({
      where: { userId, isOpen: true, status: "open" },
      select: { asset: true }
    }),
    prisma.position.findMany({
      where: {
        userId,
        openedAt: { gte: sinceCooldown },
        entryReasoning: { contains: "Automated opportunity scanner" }
      },
      select: { asset: true }
    }),
    prisma.trade.findMany({
      where: {
        userId,
        action: "BUY",
        executedAt: { gte: sinceCooldown },
        reasoning: { contains: "Automated opportunity scanner" }
      },
      select: { asset: true }
    })
  ]);

  const skipBasesDbScanner = new Set<string>(
    [
      ...openPositions.map((p) => p.asset.toUpperCase()),
      ...recentScannerPositions.map((p) => p.asset.toUpperCase()),
      ...recentScannerTrades.map((t) => t.asset.toUpperCase())
    ].filter(Boolean)
  );
  const basesFromRecentSlack = basesRecentlyMessagedOnSlack(userId, NOTIFY_BASE_REPEAT_WINDOW_MS);
  const skipBasesFull = new Set<string>([...skipBasesDbScanner, ...basesFromRecentSlack]);
  const skipBasesOpenOnly = new Set(openPositions.map((p) => p.asset.toUpperCase()));

  const marketsBySymbol = await loadMarkets(exchange);
  const allMarkets = Object.values(marketsBySymbol) as ExchangeMarket[];
  const quoteSet = new Set<string>(SCANNER_QUOTE_ASSETS as unknown as string[]);

  const spotQuotes = allMarkets.filter(
    (m) =>
      m.active !== false &&
      m.spot === true &&
      typeof m.symbol === "string" &&
      typeof m.base === "string" &&
      typeof m.quote === "string" &&
      quoteSet.has(String(m.quote).toUpperCase())
  );

  const quoteUsdSymbols = new Set<string>();
  for (const q of SCANNER_QUOTE_ASSETS) {
    if (q === "USDT") continue;
    const u = `${q}/USDT`;
    if (marketsBySymbol[u]) quoteUsdSymbols.add(u);
    const u2 = `${q}/USDC`;
    if (marketsBySymbol[u2]) quoteUsdSymbols.add(u2);
  }
  if (marketsBySymbol["USDC/USDT"]) {
    quoteUsdSymbols.add("USDC/USDT");
  }

  const symbols = [...new Set([...spotQuotes.map((m) => m.symbol), ...quoteUsdSymbols])];
  const tickersAll = await fetchTickersForSymbols(exchange, symbols);

  const scoredBySymbol = new Map<
    string,
    { market: ExchangeMarket; symbol: string; quoteVol: number; ticker: ExchangeTicker }
  >();
  for (const market of spotQuotes) {
    const t = tickersAll[market.symbol] as ExchangeTicker | undefined;
    if (!t) continue;
    const qv = tickerNum(t, "quoteVolume");
    if (qv < MIN_QUOTE_VOLUME_24H) continue;
    const prev = scoredBySymbol.get(market.symbol);
    if (!prev || qv > prev.quoteVol) {
      scoredBySymbol.set(market.symbol, { market, symbol: market.symbol, quoteVol: qv, ticker: t });
    }
  }

  const scored = [...scoredBySymbol.values()].sort((a, b) => b.quoteVol - a.quoteVol);
  const topScored = scored.slice(0, SCORE_POOL);

  const excluded = parseExcluded(userStrategy?.excludedAssets);

  async function collectValidated(skipBases: Set<string>): Promise<InternalCandidate[]> {
    const out: InternalCandidate[] = [];
    for (const row of topScored) {
      const { market, symbol, ticker } = row;
      const quoteAsset = String(market.quote ?? "USDT").toUpperCase();
      const base = String(market.base ?? "").toUpperCase();
      if (skipBases.has(base)) {
        continue;
      }
      if (excluded.has(base)) {
        console.log(`Opportunity scanner removed ${symbol}: asset excluded by user strategy`);
        continue;
      }
      const quoteUsd = quoteAssetUsdPrice(quoteAsset, tickersAll, marketsBySymbol);
      if (!(quoteUsd > 0)) {
        console.log(`Opportunity scanner removed ${symbol}: no ${quoteAsset} USD price`);
        continue;
      }
      const spendQuote = budgetUsdt / quoteUsd;
      const v = await validateCandidate(exchange, market, symbol, quoteAsset, spendQuote, ticker);
      if (!v.ok) {
        console.log(`Opportunity scanner removed ${v.reason}`);
        continue;
      }
      out.push(v.candidate);
    }
    return out;
  }

  let validated = await collectValidated(skipBasesFull);
  if (validated.length < MIN_VALIDATED && skipBasesFull.size > skipBasesDbScanner.size) {
    console.log(
      `Opportunity scanner: relaxing recent-Slack base exclusions for user ${userId} (pool was too small)`
    );
    validated = await collectValidated(skipBasesDbScanner);
  }
  if (validated.length < MIN_VALIDATED && skipBasesDbScanner.size > skipBasesOpenOnly.size) {
    console.log(
      `Opportunity scanner: relaxing DB scanner trade cooldown for user ${userId} (pool was too small)`
    );
    validated = await collectValidated(skipBasesOpenOnly);
  }

  if (validated.length < MIN_VALIDATED) {
    console.log(`Insufficient tradeable markets for user ${userId}`);
    return null;
  }

  validated.sort((a, b) => b.volume24h - a.volume24h);
  const claudePool = buildDiverseClaudePool(validated, userId);
  const newsCandidates = claudePool.slice(0, NEWS_TOP);
  const coinDeskKey = process.env.COINDESK_API_KEY;
  const [fearAndGreed, newsBundle] = await Promise.all([
    fetchFearAndGreedIndex(),
    coinDeskKey?.trim()
      ? fetchCryptoNews(
          newsCandidates.map((c) => c.baseAsset),
          coinDeskKey
        )
      : Promise.resolve({ items: [], fetchedAt: new Date() })
  ]);

  const newsByBase = new Map<string, { title: string }[]>();
  for (const c of newsCandidates) {
    const headlines = newsBundle.items
      .filter((item) => item.relevantAssets.some((a) => a.toUpperCase() === c.baseAsset))
      .slice(0, 2)
      .map((item) => ({ title: item.title }));
    newsByBase.set(c.baseAsset, headlines);
  }

  const assetsSection = newsCandidates
    .map((c, i) => {
      const headlines = newsByBase.get(c.baseAsset) ?? [];
      const h =
        headlines.length > 0
          ? headlines.map((x) => `  - ${x.title}`).join("\n")
          : "  - (no recent CoinDesk headlines tagged for this asset)";
      return [
        `${i + 1}. ${c.symbol} (quote: ${c.quoteAsset})`,
        `   Max spend for this pair: ${c.spendQuote.toFixed(8)} ${c.quoteAsset} (from ~${budgetUsdt.toFixed(2)} USDT budget)`,
        `   Price: ${c.currentPrice}, 24h change: ${c.change24h}%, 24h quote volume: ${c.volume24h}`,
        `   News:`,
        h
      ].join("\n");
    })
    .join("\n\n");

  const riskProfile = userStrategy?.riskProfile ?? "moderate";
  const profitTargetPct = Number(userStrategy?.profitTargetPct ?? 20);
  const stopLossPct = Number(userStrategy?.maxLossPct ?? 15);

  const userPrompt = [
    "## Section 1 — Available Tradeable Assets",
    "These are the ONLY pairs available for trading right now (each line shows the exact symbol and quote currency):",
    "",
    assetsSection,
    "",
    "## Section 2 — Market Sentiment",
    `Fear and Greed Index: ${fearAndGreed.score}/100 (${fearAndGreed.label}).`,
    "",
    "## Section 3 — User Context",
    `Risk profile: ${riskProfile}`,
    `USDT budget for sizing (from USDT+USDC balance): ~${budgetUsdt.toFixed(2)} USDT — each row lists max spend in THAT row's quote asset.`,
    `Profit target percentage: ${profitTargetPct}%`,
    `Stop loss percentage (max loss setting): ${stopLossPct}%`,
    "",
    "## Section 4 — Instructions",
    "Pick the single best pair from the provided list only. Never recommend any baseAsset or quoteAsset combination not shown.",
    "Many rows use quotes other than USDT (BTC, ETH, BNB, FDUSD, USDC). If those rows are competitive on momentum and news, you MUST choose one of them — do not pick a USDT pair unless it is clearly better than every non-USDT option.",
    "Consider price momentum, news sentiment, and volume — not only USDT/USDC pairs; a BTC- or ETH-quoted opportunity is valid if listed.",
    "Prefer diversity: do not default to the same base on every run if several options are competitive — weigh momentum and news, not only raw volume.",
    "For moderate risk profile only consider top-10 market cap assets unless another listed asset has exceptionally strong signals.",
    "Return confidence between 60 and 95 — never return confidence below 60 (low-confidence opportunities must not be sent to users).",
    "",
    "## Section 5 — Response format",
    "Respond in raw JSON only with fields:",
    "- baseAsset: symbol like BTC",
    "- quoteAsset: must exactly match the quote on the row you chose (USDT, USDC, BTC, ETH, BNB, FDUSD, etc.)",
    "- suggestedAmount: number in that quote asset (must not exceed the max spend shown for that row)",
    "- confidence: number 60-95",
    "- reasoning: 2-3 sentences",
    "- holdingPeriod: string like \"2-3 days\"",
    "- expectedGain: string like \"8-15 percent\""
  ].join("\n");

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey?.trim()) {
    console.error("Opportunity scanner: ANTHROPIC_API_KEY missing");
    return null;
  }

  const client = new Anthropic({ apiKey: anthropicKey });
  let claudeRaw: string;
  try {
    const claudeResp = await client.messages.create({
      model: "claude-sonnet-4-5",
      max_tokens: 900,
      system:
        "You are an expert crypto trading assistant. You must only choose assets explicitly listed by the user. Output JSON only — no markdown fences.",
      messages: [{ role: "user", content: userPrompt }]
    });
    claudeRaw = extractClaudeText(claudeResp.content);
  } catch (e) {
    console.error("Opportunity scanner Claude call failed:", e);
    return null;
  }

  let parsed: ReturnType<typeof parseOpportunityJson>;
  try {
    parsed = parseOpportunityJson(claudeRaw);
  } catch (e) {
    console.error("Opportunity scanner: invalid Claude JSON", e);
    return null;
  }

  let chosenBase = parsed.baseAsset.toUpperCase();
  let chosenQuote = parsed.quoteAsset.toUpperCase();
  let confidence = parsed.confidence;
  let reasoning = parsed.reasoning;
  let holdingPeriod = parsed.holdingPeriod;
  let expectedGain = parsed.expectedGain;

  let matched: InternalCandidate | null =
    claudePool.find((c) => c.baseAsset === chosenBase && c.quoteAsset === chosenQuote) ??
    claudePool.find((c) => c.baseAsset === chosenBase) ??
    null;

  if (!matched) {
    console.warn(
      `Opportunity scanner: Claude pick ${chosenBase}/${chosenQuote} not in validated pool — using fallback`
    );
    const fallback = claudePool[0]!;
    chosenBase = fallback.baseAsset;
    chosenQuote = fallback.quoteAsset;
    confidence = 55;
    matched = fallback;
    reasoning = `Automated fallback to ${fallback.symbol} after model output did not match the validated list.`;
    holdingPeriod = holdingPeriod || "2-3 days";
    expectedGain = expectedGain || "—";
  } else {
    chosenBase = matched.baseAsset;
    chosenQuote = matched.quoteAsset;
  }

  const row = matched;
  const parsedSpend =
    Number.isFinite(parsed.suggestedAmount) && parsed.suggestedAmount > 0
      ? parsed.suggestedAmount
      : row.spendQuote;
  let amountUse = Math.min(parsedSpend, row.spendQuote);
  if (!Number.isFinite(amountUse) || amountUse <= 0) {
    amountUse = row.spendQuote;
  }

  if (confidence < 60) {
    console.log("Low confidence opportunity — skipping notification");
    return null;
  }

  const symbol = `${chosenBase}/${chosenQuote}`;
  const market = marketsBySymbol[symbol] as ExchangeMarket | undefined;
  if (!market || market.active === false) {
    console.log(`Opportunity scanner: final check failed — no market ${symbol}`);
    return null;
  }

  const tickerFinal = (await fetchTickersForSymbols(exchange, [symbol]))[symbol] as
    | ExchangeTicker
    | undefined;
  if (!tickerFinal) {
    console.log(`Opportunity scanner: final check failed — no ticker ${symbol}`);
    return null;
  }

  const finalV = await validateCandidate(
    exchange,
    market,
    symbol,
    chosenQuote,
    amountUse,
    tickerFinal
  );
  if (!finalV.ok) {
    console.log(`Opportunity scanner: final tradability failed — ${finalV.reason}`);
    return null;
  }

  const c = finalV.candidate;
  const currentPrice = tickerNum(tickerFinal, "last");
  return {
    symbol: c.symbol,
    baseAsset: c.baseAsset,
    quoteAsset: c.quoteAsset,
    suggestedAmount: amountUse,
    currentPrice,
    confidence: Math.min(95, Math.max(60, confidence)),
    reasoning,
    holdingPeriod,
    expectedGain,
    isValidated: true
  };
}

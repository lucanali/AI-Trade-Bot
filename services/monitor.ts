import Anthropic from "@anthropic-ai/sdk";
import ccxt from "ccxt";
import { prisma } from "../lib/prisma";
import { decrypt } from "../lib/encryption";
import { fetchFearAndGreedIndex } from "./data/fearAndGreed";
import {
  fetchCryptoNews,
  formatNewsForPrompt,
  type NewsData
} from "./data/cryptoNews";
import {
  fetchGoogleTrends,
  formatTrendsForPrompt,
  type TrendsResult
} from "./data/googleTrends";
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

const MONITORING_MAX_TOOL_ITERATIONS = 3;
const MONITORING_MAX_SEARCHES = 2;

export type MonitoringDecision =
  | "HOLD"
  | "SELL_TAKE_PROFIT"
  | "SELL_STOP_LOSS"
  | "SELL_CLAUDE_RECOMMENDATION"
  | "SWITCH";

export type MonitoringResult = {
  decision: MonitoringDecision;
  confidence: number;
  reasoning: string;
  currentPrice: number;
  currentProfitLoss: number;
  currentProfitLossPct: number;
  distanceToTarget: number;
  distanceToStopLoss: number;
  urgency: "low" | "medium" | "high";
  shouldNotify: boolean;
  /** Set by scheduler after an automatic stop-loss / take-profit sell completes. */
  autoSellExecuted?: boolean;
};

type PositionWithMonitoring = {
  id: string;
  userId: string;
  asset: string;
  symbol: string;
  entryPrice: number;
  quantity: number;
  amountSpent: number;
  maxLossPctUsed: number;
  profitTargetPctUsed: number;
  openedAt: Date;
  isOpen: boolean;
  status?: string;
};

type ClaudeMonitoringDecision = "HOLD" | "SELL" | "SWITCH";

type ClaudeMonitoringResponse = {
  decision: ClaudeMonitoringDecision;
  reasoning: string;
  confidence: number;
  suggestedAsset?: string;
};

const SAFE_DEFAULT_RESULT: MonitoringResult = {
  decision: "HOLD",
  confidence: 0,
  reasoning: "monitoring analysis failed — defaulting to hold",
  currentPrice: 0,
  currentProfitLoss: 0,
  currentProfitLossPct: 0,
  distanceToTarget: 0,
  distanceToStopLoss: 0,
  urgency: "low",
  shouldNotify: false
};

function extractTextFromClaude(content: Anthropic.Messages.ContentBlock[]): string {
  return content
    .filter((block): block is Anthropic.Messages.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

function parseClaudeMonitoringJson(rawText: string): ClaudeMonitoringResponse {
  const jsonText = extractJsonObject(rawText);
  const parsed = JSON.parse(jsonText) as Partial<ClaudeMonitoringResponse>;
  if (
    parsed.decision !== "HOLD" &&
    parsed.decision !== "SELL" &&
    parsed.decision !== "SWITCH"
  ) {
    throw new Error("Invalid Claude monitoring decision.");
  }
  if (typeof parsed.reasoning !== "string" || !parsed.reasoning.trim()) {
    throw new Error("Invalid Claude monitoring reasoning.");
  }
  const confidence =
    typeof parsed.confidence === "number" && parsed.confidence >= 0 && parsed.confidence <= 100
      ? parsed.confidence
      : 0;

  return {
    decision: parsed.decision,
    reasoning: parsed.reasoning.trim(),
    confidence,
    suggestedAsset:
      typeof parsed.suggestedAsset === "string" && parsed.suggestedAsset.trim()
        ? parsed.suggestedAsset.trim().toUpperCase()
        : undefined
  };
}

function safeFormatSigned(value: number, digits = 2): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(digits)}`;
}

function formatHeldDuration(openedAt: Date): string {
  const elapsedMs = Date.now() - openedAt.getTime();
  const totalMinutes = Math.max(0, Math.floor(elapsedMs / 60000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function buildMonitoringPrompt(params: {
  asset: string;
  symbol: string;
  entryPrice: number;
  currentPrice: number;
  currentProfitLoss: number;
  currentProfitLossPct: number;
  quantity: number;
  amountSpent: number;
  openedAt: Date;
  profitTargetPct: number;
  stopLossPct: number;
  ticker24hChangePct: number | null;
  fearAndGreedSection: string;
  newsSection: string;
  trendsSection: string;
}): string {
  const distanceToTarget = params.profitTargetPct - params.currentProfitLossPct;
  const distanceToStopLoss = params.currentProfitLossPct - -params.stopLossPct;
  const distanceToTargetLine =
    `Distance to profit target: ${distanceToTarget.toFixed(2)}% remaining` +
    (distanceToTarget > 5
      ? " — position has significant room to grow, do not sell prematurely."
      : "");
  const distanceToStopLossLine =
    `Distance to stop loss: ${distanceToStopLoss.toFixed(2)}% of buffer remaining` +
    (distanceToStopLoss > 5
      ? " — stop loss buffer is healthy, minor losses are within acceptable range."
      : "");
  const trendLine =
    params.ticker24hChangePct === null
      ? "24h price trend: unavailable"
      : `24h price trend: ${safeFormatSigned(params.ticker24hChangePct, 2)}%`;
  return [
    "POSITION DETAILS",
    `Asset: ${params.asset}`,
    `Symbol: ${params.symbol}`,
    `Entry price: ${params.entryPrice.toFixed(8)}`,
    `Current price: ${params.currentPrice.toFixed(8)}`,
    `Current P&L: ${safeFormatSigned(params.currentProfitLoss, 4)} (${safeFormatSigned(params.currentProfitLossPct, 2)}%)`,
    distanceToTargetLine,
    distanceToStopLossLine,
    `Quantity held: ${params.quantity}`,
    `Amount originally spent: ${params.amountSpent.toFixed(4)}`,
    `Position open duration: ${formatHeldDuration(params.openedAt)}`,
    `User profit target: ${params.profitTargetPct}%`,
    `User stop loss: ${params.stopLossPct}%`,
    "",
    "MARKET CONTEXT",
    trendLine,
    params.fearAndGreedSection,
    "",
    params.newsSection,
    "",
    params.trendsSection,
    "",
    "QUESTION",
    "Should this existing position be HOLD, SELL, or SWITCH right now?",
    "Consider: Is the original buy thesis still valid? Have market conditions changed significantly? Is risk/reward still favorable at the current price?",
    "Remember — the user set these thresholds deliberately. A small unrealised loss of less than 2 percent is completely normal market noise, especially for a recently opened position. Only recommend SELL if you identify a strong fundamental reason specific to this asset that suggests conditions have materially changed since the position was opened. If you are unsure between HOLD and SELL always choose HOLD.",
    "",
    "RESPONSE FORMAT",
    "Respond only as raw JSON with exactly these fields:",
    '- decision: one of "HOLD", "SELL", "SWITCH"',
    "- reasoning: 2-3 sentences referencing specific data points from the prompt",
    "- confidence: number from 0 to 100",
    '- if decision is "SWITCH", include suggestedAsset as symbol string'
  ].join("\n");
}

export async function analysePosition(
  positionId: string,
  userId: string
): Promise<MonitoringResult> {
  try {
    const positionRecord = await prisma.position.findUnique({
      where: { id: positionId },
      include: { user: true }
    });
    const position = positionRecord as unknown as PositionWithMonitoring | null;

    if (!position) {
      throw new Error("position not found");
    }
    if (position.userId !== userId) {
      throw new Error("unauthorised");
    }
    const positionStatus = position.status ?? (position.isOpen ? "open" : "closed");
    if (positionStatus !== "open") {
      throw new Error("position is not open for monitoring");
    }

    const exchangeConnection = await prisma.exchangeConnection.findFirst({
      where: {
        userId,
        isActive: true
      }
    });
    if (!exchangeConnection) {
      throw new Error("no active exchange connection found");
    }

    const userStrategy = await prisma.userStrategy.findUnique({
      where: { userId }
    });
    const fallbackMaxLossPct = userStrategy?.maxLossPct ?? 15;
    const fallbackProfitTargetPct = userStrategy?.profitTargetPct ?? 20;
    const maxLossPctUsed = Number(position.maxLossPctUsed ?? fallbackMaxLossPct);
    const profitTargetPctUsed = Number(position.profitTargetPctUsed ?? fallbackProfitTargetPct);

    const apiKey = decrypt(exchangeConnection.encryptedApiKey);
    const apiSecret = decrypt(exchangeConnection.encryptedApiSecret);
    const exchange = new ccxt.binance({
      apiKey,
      secret: apiSecret,
      enableRateLimit: true
    });
    exchange.setSandboxMode(exchangeConnection.isTestnet);

    let ticker: { last?: number; percentage?: number };
    try {
      ticker = await exchange.fetchTicker(position.symbol);
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown error";
      throw new Error(`failed to fetch current ticker price: ${message}`);
    }

    const currentPrice = Number(ticker.last ?? 0);
    if (!Number.isFinite(currentPrice) || currentPrice <= 0) {
      throw new Error("failed to fetch current ticker price: missing valid last price");
    }

    const currentValue = currentPrice * position.quantity;
    const currentProfitLoss = currentValue - position.amountSpent;
    const currentProfitLossPct =
      position.amountSpent > 0 ? (currentProfitLoss / position.amountSpent) * 100 : 0;
    const distanceToTarget = profitTargetPctUsed - currentProfitLossPct;
    const distanceToStopLoss = currentProfitLossPct - -maxLossPctUsed;

    if (distanceToStopLoss <= 0) {
      const result: MonitoringResult = {
        decision: "SELL_STOP_LOSS",
        confidence: 100,
        reasoning: `Stop loss triggered — ${position.asset} has moved ${safeFormatSigned(currentProfitLossPct, 2)}% from entry, breaching your maximum loss tolerance of ${maxLossPctUsed.toFixed(2)}%.`,
        currentPrice,
        currentProfitLoss,
        currentProfitLossPct,
        distanceToTarget,
        distanceToStopLoss,
        urgency: "high",
        shouldNotify: true
      };
      await prisma.$executeRaw`
        UPDATE "Position"
        SET "lastMonitoredAt" = ${new Date()},
            "monitoringNotes" = ${`${result.decision} — ${result.reasoning}`}
        WHERE "id" = ${position.id}
      `;
      return result;
    }

    if (distanceToTarget <= 0) {
      const result: MonitoringResult = {
        decision: "SELL_TAKE_PROFIT",
        confidence: 100,
        reasoning: `Profit target reached — ${position.asset} has gained ${safeFormatSigned(currentProfitLossPct, 2)}% from entry, exceeding your target of ${profitTargetPctUsed.toFixed(2)}%.`,
        currentPrice,
        currentProfitLoss,
        currentProfitLossPct,
        distanceToTarget,
        distanceToStopLoss,
        urgency: "medium",
        shouldNotify: true
      };
      await prisma.$executeRaw`
        UPDATE "Position"
        SET "lastMonitoredAt" = ${new Date()},
            "monitoringNotes" = ${`${result.decision} — ${result.reasoning}`}
        WHERE "id" = ${position.id}
      `;
      return result;
    }

    const assetList = [position.asset];
    const ticker24hChangePct =
      Number.isFinite(Number(ticker.percentage)) && ticker.percentage !== undefined
        ? Number(ticker.percentage)
        : null;

    let fearAndGreedSection = "MARKET SENTIMENT — Fear and Greed Index unavailable.";
    try {
      const fearAndGreed = await fetchFearAndGreedIndex();
      fearAndGreedSection =
        `MARKET SENTIMENT — Fear and Greed Index\n` +
        `Current score: ${fearAndGreed.score}/100 (${fearAndGreed.label})\n` +
        `Trend: ${fearAndGreed.trend}, Yesterday: ${fearAndGreed.previousScore}, 7-day average: ${fearAndGreed.weeklyAverage.toFixed(2)}`;
    } catch {
      fearAndGreedSection = "MARKET SENTIMENT — Fear and Greed Index unavailable.";
    }

    let newsData: NewsData = { items: [], fetchedAt: new Date() };
    try {
      newsData = await fetchCryptoNews(assetList, process.env.COINDESK_API_KEY);
    } catch {
      newsData = { items: [], fetchedAt: new Date() };
    }

    let trendsData: TrendsResult = { assets: [] };
    try {
      trendsData = await fetchGoogleTrends(assetList, process.env.SERPAPI_KEY);
    } catch {
      trendsData = { assets: [] };
    }

    const newsSection = formatNewsForPrompt(newsData);
    const trendsSection =
      formatTrendsForPrompt(trendsData) || "Google Trends context unavailable for this asset.";

    const monitoringPrompt = buildMonitoringPrompt({
      asset: position.asset,
      symbol: position.symbol,
      entryPrice: position.entryPrice,
      currentPrice,
      currentProfitLoss,
      currentProfitLossPct,
      quantity: position.quantity,
      amountSpent: position.amountSpent,
      openedAt: position.openedAt,
      profitTargetPct: profitTargetPctUsed,
      stopLossPct: maxLossPctUsed,
      ticker24hChangePct,
      fearAndGreedSection,
      newsSection,
      trendsSection
    });

    const anthropicApiKey = process.env.ANTHROPIC_API_KEY;
    if (!anthropicApiKey || !anthropicApiKey.trim()) {
      throw new Error("ANTHROPIC_API_KEY is missing for monitoring analysis");
    }

    const anthropic = new Anthropic({ apiKey: anthropicApiKey });
    const monitoringSystemPrompt =
      "You are a crypto trading risk manager monitoring an open position. Your job is to evaluate whether the position should be held or closed. Follow these strict rules when making your decision.\nRule 1 — Respect the user's risk tolerance. The user deliberately set a stop loss and profit target when they opened this position. These numbers represent their personal risk tolerance. Do not recommend selling just because sentiment is slightly negative or news is mildly bearish. The user already accepted this level of risk.\nRule 2 — Only recommend SELL if conditions have changed dramatically since the position was opened. Minor price fluctuations, slightly negative news, or mild sentiment shifts are normal market noise and should result in HOLD. Only recommend SELL if there is a major negative catalyst — a serious hack, regulatory ban, exchange failure, or similar black swan event affecting this specific asset.\nRule 3 — Consider the distance to hard rules. If the stop loss is more than 5 percent away and the profit target is more than 5 percent away the position has plenty of room to breathe. In this case lean strongly toward HOLD unless there is a dramatic negative catalyst.\nRule 4 — Consider how long the position has been open. If the position is less than 1 hour old do not recommend selling based on minor market noise. Give the position time to develop.\nRule 5 — When in doubt hold. Unnecessary selling costs the user trading fees and missed opportunity. Only recommend selling when the evidence is strong and clear.\n\nTool use guidance — When you need to verify breaking news about a specific held asset or understand why a sudden price move occurred use the web_search tool. Limit searches to directly relevant current information. Maximum 2 searches per monitoring analysis to keep response time acceptable.\n\nYou have access to a web_search tool for finding breaking news from the last 24 hours about the specific asset you are monitoring. Use it when you see an unusual price movement that needs explanation, when the provided news seems outdated, or when you suspect a major event has occurred that is not reflected in the provided data. Maximum 2 searches per monitoring analysis.\n\nCRITICAL OUTPUT RULE — When you are done using tools your final assistant message must contain ONLY the raw JSON object and nothing else. Do not write any prefatory phrases like \"Proceeding\", \"Based on my research\", or \"Here is my decision\". Do not wrap the JSON in markdown code fences. Do not append any commentary after the JSON. The very first character of your final message must be { and the very last character must be }.";

    const messages: Anthropic.Messages.MessageParam[] = [
      { role: "user", content: monitoringPrompt }
    ];

    let claudeResponse = await anthropic.messages.create({
      model: "claude-sonnet-4-5",
      max_tokens: 1000,
      system: monitoringSystemPrompt,
      tools: [WEB_SEARCH_TOOL],
      tool_choice: { type: "auto" },
      messages
    });

    let monitoringSearchCount = 0;
    let monitoringIterations = 0;

    while (
      claudeResponse.stop_reason === "tool_use" &&
      monitoringIterations < MONITORING_MAX_TOOL_ITERATIONS
    ) {
      monitoringIterations += 1;

      const toolUseBlocks = claudeResponse.content.filter(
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

        if (monitoringSearchCount >= MONITORING_MAX_SEARCHES) {
          toolResultBlocks.push({
            type: "tool_result",
            tool_use_id: toolUseBlock.id,
            content:
              "Search limit reached for this monitoring analysis — continuing analysis with available data.",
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

        console.log(`Web search requested by Claude (monitor): ${query}`);
        monitoringSearchCount += 1;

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

      messages.push({ role: "assistant", content: claudeResponse.content });
      messages.push({ role: "user", content: toolResultBlocks });

      claudeResponse = await anthropic.messages.create({
        model: "claude-sonnet-4-5",
        max_tokens: 1000,
        system: monitoringSystemPrompt,
        tools: [WEB_SEARCH_TOOL],
        tool_choice: { type: "auto" },
        messages
      });
    }

    console.log(
      `Claude performed ${monitoringSearchCount} web searches for monitoring analysis of ${position.asset}`
    );

    const rawClaudeText = extractTextFromClaude(claudeResponse.content);
    let claudeDecision: ClaudeMonitoringResponse;
    try {
      claudeDecision = parseClaudeMonitoringJson(rawClaudeText);
    } catch {
      claudeDecision = {
        decision: "HOLD",
        reasoning: "Claude response could not be parsed, defaulting to hold.",
        confidence: 0
      };
    }

    let mappedDecision: MonitoringDecision = "HOLD";
    let urgency: MonitoringResult["urgency"] = "low";
    let shouldNotify = false;

    if (claudeDecision.decision === "SELL") {
      mappedDecision = "SELL_CLAUDE_RECOMMENDATION";
      shouldNotify = true;
      urgency = currentProfitLoss >= 0 ? "low" : "medium";
    } else if (claudeDecision.decision === "SWITCH") {
      mappedDecision = "SWITCH";
      shouldNotify = true;
      urgency = "low";
    } else {
      mappedDecision = "HOLD";
      shouldNotify = false;
      urgency = "low";
    }

    const result: MonitoringResult = {
      decision: mappedDecision,
      confidence: claudeDecision.confidence,
      reasoning: claudeDecision.reasoning,
      currentPrice,
      currentProfitLoss,
      currentProfitLossPct,
      distanceToTarget,
      distanceToStopLoss,
      urgency,
      shouldNotify
    };

    await prisma.$executeRaw`
      UPDATE "Position"
      SET "lastMonitoredAt" = ${new Date()},
          "monitoringNotes" = ${`${result.decision} — ${result.reasoning}`}
      WHERE "id" = ${position.id}
    `;

    return result;
  } catch (error) {
    console.error("analysePosition error:", error);
    return SAFE_DEFAULT_RESULT;
  }
}


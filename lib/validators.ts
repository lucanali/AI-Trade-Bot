export type TradeRequestInput = {
  prompt?: string;
  amount?: number;
  quoteAsset?: string;
  strategy?: unknown;
};

export type ValidatedTradeRequest = {
  userPrompt: string;
  requestedAmountToSpend: number;
  quoteAsset: string;
  strategy?: UserStrategy;
};

export type UserStrategy = {
  riskProfile: "conservative" | "moderate" | "aggressive";
  maxLossPct: number;
  profitTargetPct: number;
  timeHorizon: "today" | "few_days" | "one_week" | "one_month";
  preferredAssets: string[];
  excludedAssets: string[];
  maxPerTrade: number;
  stopLossFloor: number;
};

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, num));
}

function sanitizeAssets(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item) => String(item).trim().toUpperCase())
    .filter((item) => item.length > 0);
}

export function validateUserStrategy(input: unknown): UserStrategy {
  const strategy = (input ?? {}) as Partial<UserStrategy>;

  const riskProfile =
    strategy.riskProfile === "conservative" ||
    strategy.riskProfile === "moderate" ||
    strategy.riskProfile === "aggressive"
      ? strategy.riskProfile
      : "moderate";

  const timeHorizon =
    strategy.timeHorizon === "today" ||
    strategy.timeHorizon === "few_days" ||
    strategy.timeHorizon === "one_week" ||
    strategy.timeHorizon === "one_month"
      ? strategy.timeHorizon
      : "few_days";

  const maxPerTrade = Number(strategy.maxPerTrade);
  const sanitizedMaxPerTrade = Number.isFinite(maxPerTrade) && maxPerTrade > 0 ? maxPerTrade : 100;

  const stopLossFloorRaw = Number(strategy.stopLossFloor);
  const stopLossFloor =
    Number.isFinite(stopLossFloorRaw) && stopLossFloorRaw >= 0 ? stopLossFloorRaw : 0;

  return {
    riskProfile,
    maxLossPct: clampNumber(strategy.maxLossPct, 1, 100, 15),
    profitTargetPct: clampNumber(strategy.profitTargetPct, 1, 500, 20),
    timeHorizon,
    preferredAssets: sanitizeAssets(strategy.preferredAssets),
    excludedAssets: sanitizeAssets(strategy.excludedAssets),
    maxPerTrade: sanitizedMaxPerTrade,
    stopLossFloor
  };
}

export function validateTradeRequest(body: TradeRequestInput): ValidatedTradeRequest {
  const userPrompt = body.prompt?.trim();
  if (!userPrompt) {
    throw new Error("Prompt is required.");
  }

  if (typeof body.amount !== "number" || !Number.isFinite(body.amount) || body.amount <= 0) {
    throw new Error(
      "Amount is required and must be a positive number. Example: amount = 1 for 1 USDT/USDC."
    );
  }

  return {
    userPrompt,
    requestedAmountToSpend: body.amount,
    quoteAsset: body.quoteAsset?.trim().toUpperCase() || "USDT",
    strategy:
      body.strategy === undefined
        ? undefined
        : validateUserStrategy((body as TradeRequestInput & { strategy?: unknown }).strategy)
  };
}

export type RuntimeConfig = {
  anthropicApiKey: string;
  anthropicModel: string;
  binanceApiKey: string;
  binanceApiSecret: string;
  binanceTestnet: boolean;
  coinDeskApiKey?: string;
  serpApiKey?: string;
  slackBotToken?: string;
  slackSigningSecret?: string;
};

export function validateRuntimeConfig(env: NodeJS.ProcessEnv): RuntimeConfig {
  const anthropicApiKey = env.ANTHROPIC_API_KEY;
  const anthropicModel = env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6";
  const binanceApiKey = env.BINANCE_API_KEY;
  const binanceApiSecret = env.BINANCE_API_SECRET;
  const binanceTestnet = env.BINANCE_TESTNET === "true";
  const coinDeskApiKey = env.COINDESK_API_KEY;
  const serpApiKey = env.SERPAPI_KEY;
  const slackBotToken = env.SLACK_BOT_TOKEN;
  const slackSigningSecret = env.SLACK_SIGNING_SECRET;

  if (!anthropicApiKey || !binanceApiKey || !binanceApiSecret) {
    throw new Error("Missing required environment variables in .env.local.");
  }

  return {
    anthropicApiKey,
    anthropicModel,
    binanceApiKey,
    binanceApiSecret,
    binanceTestnet,
    coinDeskApiKey,
    serpApiKey,
    slackBotToken,
    slackSigningSecret
  };
}

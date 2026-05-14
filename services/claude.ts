import Anthropic from "@anthropic-ai/sdk";

export type ClaudeRecommendation = {
  asset: string;
  reasoning: string;
  confidence: number;
};

function extractTextFromClaude(content: Anthropic.Messages.ContentBlock[]): string {
  return content
    .filter((block): block is Anthropic.Messages.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

export function parseClaudeJson(rawText: string): ClaudeRecommendation {
  const withoutCodeFence = rawText.replace(/```json|```/gi, "").trim();
  const parsed = JSON.parse(withoutCodeFence) as Partial<ClaudeRecommendation>;

  if (typeof parsed.asset !== "string" || parsed.asset.trim().length === 0) {
    throw new Error(`Invalid asset from Claude: ${String(parsed.asset)}`);
  }
  if (typeof parsed.reasoning !== "string" || parsed.reasoning.trim().length === 0) {
    throw new Error("Invalid reasoning from Claude.");
  }
  if (typeof parsed.confidence !== "number" || parsed.confidence < 0 || parsed.confidence > 100) {
    throw new Error("Invalid confidence from Claude.");
  }

  return {
    asset: parsed.asset.trim().toUpperCase(),
    reasoning: parsed.reasoning.trim(),
    confidence: parsed.confidence
  };
}

export async function getClaudeRecommendation(params: {
  apiKey: string;
  model: string;
  userMessage: string;
}): Promise<ClaudeRecommendation> {
  const anthropic = new Anthropic({ apiKey: params.apiKey });
  const claudeResponse = await anthropic.messages.create({
    model: params.model,
    max_tokens: 400,
    system:
      "You are an expert crypto trading assistant connected to Binance. Your job is to recommend the single best asset to buy right now based on live market data and the user's personal trading strategy. Always respect the user's strategy constraints — never recommend excluded assets under any circumstances. Match your recommendation to the user's risk profile — conservative users should only receive BTC or ETH recommendations, moderate users should only receive top 10 market cap assets, aggressive users can receive any liquid asset. Consider the user's time horizon when evaluating signals — short horizons favour momentum and breaking news, long horizons favour trend strength and fundamentals. When recent news is provided weight it heavily especially negative news which can override positive price signals. When Google Trends data is provided treat surging search interest as a bullish signal. Always explain your reasoning in plain English referencing the specific data points that influenced your decision. Respond only as raw JSON with exactly these fields — asset as the symbol string, reasoning as a two to three sentence explanation referencing actual data from the prompt, and confidence as a number from 0 to 100.",
    messages: [{ role: "user", content: params.userMessage }]
  });

  const rawClaudeText = extractTextFromClaude(claudeResponse.content);
  return parseClaudeJson(rawClaudeText);
}

import Anthropic from "@anthropic-ai/sdk";
import { executeWebSearch, formatSearchResultsForClaude } from "./data/webSearch";

export type ClaudeRecommendation = {
  asset: string;
  reasoning: string;
  confidence: number;
};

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

const SYSTEM_PROMPT =
  "You are an expert crypto trading assistant connected to Binance. Your job is to recommend the single best asset to buy right now based on live market data and the user's personal trading strategy. Always respect the user's strategy constraints — never recommend excluded assets under any circumstances. Match your recommendation to the user's risk profile — conservative users should only receive BTC or ETH recommendations, moderate users should only receive top 10 market cap assets, aggressive users can receive any liquid asset. Consider the user's time horizon when evaluating signals — short horizons favour momentum and breaking news, long horizons favour trend strength and fundamentals. When recent news is provided weight it heavily especially negative news which can override positive price signals. When Google Trends data is provided treat surging search interest as a bullish signal. Always explain your reasoning in plain English referencing the specific data points that influenced your decision. Respond only as raw JSON with exactly these fields — asset as the symbol string, reasoning as a two to three sentence explanation referencing actual data from the prompt, and confidence as a number from 0 to 100.\n\nYou have access to a web_search tool that searches the internet for information from the last 24 hours. Use it when you need breaking news, recent price explanations, regulatory updates, or any current information not provided in the market data above. Be specific in your search queries — include asset names and relevant context. Do not search for information already provided in the prompt. Maximum 3 searches per analysis.\n\nCRITICAL OUTPUT RULE — When you are done using tools your final assistant message must contain ONLY the raw JSON object and nothing else. Do not write any prefatory phrases like \"Proceeding\", \"Based on my research\", or \"Here is my recommendation\". Do not wrap the JSON in markdown code fences. Do not append any commentary after the JSON. The very first character of your final message must be { and the very last character must be }.";

const MAX_TOOL_ITERATIONS = 3;

function extractTextFromClaude(content: Anthropic.Messages.ContentBlock[]): string {
  return content
    .filter((block): block is Anthropic.Messages.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

/**
 * Pull the first balanced top-level JSON object out of arbitrary text.
 * Tolerates leading/trailing prose and markdown code fences that Claude
 * occasionally emits after a tool-use round trip.
 */
export function extractJsonObject(rawText: string): string {
  const withoutFences = rawText.replace(/```json|```/gi, "");

  const start = withoutFences.indexOf("{");
  if (start === -1) {
    throw new Error("No JSON object found in Claude response");
  }

  let depth = 0;
  let inString = false;
  let escapeNext = false;

  for (let i = start; i < withoutFences.length; i += 1) {
    const ch = withoutFences[i];

    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (ch === "\\") {
      escapeNext = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) {
      continue;
    }
    if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return withoutFences.slice(start, i + 1).trim();
      }
    }
  }

  throw new Error("Unbalanced JSON object in Claude response");
}

export function parseClaudeJson(rawText: string): ClaudeRecommendation {
  const jsonText = extractJsonObject(rawText);
  const parsed = JSON.parse(jsonText) as Partial<ClaudeRecommendation>;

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

  const messages: Anthropic.Messages.MessageParam[] = [
    { role: "user", content: params.userMessage }
  ];

  let response = await anthropic.messages.create({
    model: params.model,
    max_tokens: 1000,
    system: SYSTEM_PROMPT,
    tools: [WEB_SEARCH_TOOL],
    tool_choice: { type: "auto" },
    messages
  });

  let searchCount = 0;
  let iterations = 0;

  while (response.stop_reason === "tool_use" && iterations < MAX_TOOL_ITERATIONS) {
    iterations += 1;

    const toolUseBlocks = response.content.filter(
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

      console.log(`Web search requested by Claude: ${query}`);
      searchCount += 1;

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

    messages.push({ role: "assistant", content: response.content });
    messages.push({ role: "user", content: toolResultBlocks });

    response = await anthropic.messages.create({
      model: params.model,
      max_tokens: 1000,
      system: SYSTEM_PROMPT,
      tools: [WEB_SEARCH_TOOL],
      tool_choice: { type: "auto" },
      messages
    });
  }

  console.log(`Claude performed ${searchCount} web searches for this recommendation`);

  const rawClaudeText = extractTextFromClaude(response.content);
  return parseClaudeJson(rawClaudeText);
}

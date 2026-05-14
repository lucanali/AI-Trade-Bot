import { NextResponse } from "next/server";
import {
  buildConsoleOutput,
  createBinanceExchange,
  fetchTickersForSymbols,
  getAvailableQuoteBalance,
  getMinNotional,
  hasAnyActiveQuoteMarket,
  isBinanceTestnet,
  loadMarkets,
  placeMarketBuyOrder
} from "../../../services/binance";
import { getClaudeRecommendation } from "../../../services/claude";
import {
  buildClaudeUserPrompt,
  buildLiquidTickerUniverse,
  formatTickersForPrompt,
  getActiveQuoteMarkets
} from "../../../services/context-builder";
import { fetchCryptoNews } from "../../../services/data/cryptoNews";
import { fetchFearAndGreedIndex } from "../../../services/data/fearAndGreed";
import { fetchGoogleTrends } from "../../../services/data/googleTrends";
import { validateTradeRequest, validateUserStrategy } from "../../../lib/validators";
import { getAuthenticatedUserId } from "../../../lib/auth";
import { decrypt } from "../../../lib/encryption";
import { prisma } from "../../../lib/prisma";
import { initScheduler } from "../../../lib/schedulerInit";

// This initialises the background monitoring scheduler on first API call.
initScheduler();

function extractRequestedAssetFromPrompt(prompt: string): string | null {
  const match = prompt.match(/\bin\s+([a-zA-Z0-9]{2,20})\b/i);
  if (!match?.[1]) return null;
  return match[1].toUpperCase();
}

export async function POST(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json(
        {
          error: "authentication required",
          message: "please sign in to continue."
        },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      prompt?: string;
      amount?: number;
      quoteAsset?: string;
      asset?: string;
      strategy?: unknown;
      reportId?: string;
    };
    const reportId = typeof body.reportId === "string" && body.reportId.trim().length > 0
      ? body.reportId.trim()
      : null;
    const directAsset = typeof body.asset === "string" && body.asset.trim().length > 0
      ? body.asset.trim().toUpperCase()
      : null;
    const directAmount = typeof body.amount === "number" && Number.isFinite(body.amount) && body.amount > 0
      ? body.amount
      : null;
    const isPortfolioDirectTrade = Boolean(reportId && directAsset && directAmount !== null);
    const validatedTrade = isPortfolioDirectTrade ? null : validateTradeRequest(body);
    const userPrompt = validatedTrade?.userPrompt ?? "";
    const requestedAmountToSpend = validatedTrade?.requestedAmountToSpend ?? directAmount ?? 0;
    const quoteAsset = validatedTrade?.quoteAsset ?? (body.quoteAsset?.trim().toUpperCase() || "USDT");
    const strategy = validatedTrade?.strategy;
    const promptRequestedAsset =
      !isPortfolioDirectTrade && userPrompt ? extractRequestedAssetFromPrompt(userPrompt) : null;
    const exchangeConnection = await prisma.exchangeConnection.findFirst({
      where: {
        userId,
        isActive: true
      }
    });

    if (!exchangeConnection) {
      return NextResponse.json(
        {
          error: "exchange not connected",
          message: "please complete onboarding and connect your Binance account first."
        },
        { status: 400 }
      );
    }

    const decryptedApiKey = decrypt(exchangeConnection.encryptedApiKey);
    const decryptedApiSecret = decrypt(exchangeConnection.encryptedApiSecret);

    const userStrategyRecord = await prisma.userStrategy.findUnique({
      where: { userId }
    });
    const databaseStrategy = validateUserStrategy({
      riskProfile: userStrategyRecord?.riskProfile ?? "moderate",
      maxLossPct: userStrategyRecord?.maxLossPct ?? 15,
      profitTargetPct: userStrategyRecord?.profitTargetPct ?? 20,
      timeHorizon: userStrategyRecord?.timeHorizon ?? "few_days",
      excludedAssets: userStrategyRecord?.excludedAssets ?? [],
      maxPerTrade: userStrategyRecord?.maxPerTrade ?? 100,
      stopLossFloor: userStrategyRecord?.stopLossFloor ?? 0
    });
    const effectiveStrategy = strategy
      ? validateUserStrategy({
          ...databaseStrategy,
          ...strategy
        })
      : databaseStrategy;

    console.log("Trade request received:", { userPrompt, requestedAmountToSpend, quoteAsset });
    if (strategy) {
      console.log(
        `Strategy received: ${strategy.riskProfile} profile, ${strategy.timeHorizon} horizon, ${strategy.maxLossPct}% max loss, ${strategy.profitTargetPct}% profit target.`
      );
    } else {
      console.log("Strategy: using defaults");
      console.log(
        `Strategy received: ${effectiveStrategy.riskProfile} profile, ${effectiveStrategy.timeHorizon} horizon, ${effectiveStrategy.maxLossPct}% max loss, ${effectiveStrategy.profitTargetPct}% profit target.`
      );
    }
    const anthropicApiKey = process.env.ANTHROPIC_API_KEY;
    const anthropicModel = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6";
    const coinDeskApiKey = process.env.COINDESK_API_KEY;
    const serpApiKey = process.env.SERPAPI_KEY;

    if (!anthropicApiKey) {
      throw new Error("Missing required environment variables in .env.local.");
    }

    const exchange = createBinanceExchange({
      apiKey: decryptedApiKey,
      secret: decryptedApiSecret,
      sandbox: isBinanceTestnet()
    });

    const marketsBySymbol = await loadMarkets(exchange);
    const allMarkets = Object.values(marketsBySymbol);

    if (isPortfolioDirectTrade && directAsset && directAmount !== null) {
      const directQuoteAsset = (body.quoteAsset?.trim().toUpperCase() || quoteAsset || "USDT");
      console.log(
        "Trade originated from portfolio report",
        reportId,
        "— skipping Claude analysis, executing directly."
      );

      if (!hasAnyActiveQuoteMarket(allMarkets, directQuoteAsset)) {
        return NextResponse.json(
          {
            error:
              `${directQuoteAsset} is not currently available as a trading currency on Binance. ` +
              "Please use USDT or USDC."
          },
          { status: 400 }
        );
      }

      const directMarkets = getActiveQuoteMarkets(allMarkets, directQuoteAsset);
      if (directMarkets.length === 0) {
        return NextResponse.json(
          { error: `No active ${directQuoteAsset} spot markets available on Binance.` },
          { status: 500 }
        );
      }

      const symbol = `${directAsset}/${directQuoteAsset}`;
      const directMarketSymbols = directMarkets.map((market) => market.symbol);
      const market = marketsBySymbol[symbol];
      if (!market || !directMarketSymbols.includes(symbol)) {
        return NextResponse.json(
          {
            error:
              `The recommended asset ${directAsset} is not available for trading on your current exchange.`
          },
          { status: 400 }
        );
      }

      const amountToSpend = directAmount;
      const minNotional = getMinNotional(market);
      if (minNotional > 0 && amountToSpend < minNotional) {
        return NextResponse.json(
          {
            error:
              "Requested amount is below Binance's minimum notional for this market. " +
              `Please increase the ${directQuoteAsset} amount.`,
            requestedAmountToSpend: directAmount,
            minNotional,
            quoteAsset: directQuoteAsset,
            symbol
          },
          { status: 400 }
        );
      }

      const availableQuoteBalance = await getAvailableQuoteBalance(exchange, directQuoteAsset);
      if (availableQuoteBalance < amountToSpend) {
        return NextResponse.json(
          {
            error: `Insufficient ${directQuoteAsset} balance.`,
            requestedAmountToSpend: directAmount,
            availableQuoteBalance,
            quoteAsset: directQuoteAsset,
            symbol
          },
          { status: 400 }
        );
      }

      const recommendation = {
        asset: directAsset,
        reasoning: "Trade executed from portfolio analysis recommendation.",
        confidence: 100
      };

      const order = await placeMarketBuyOrder({
        exchange,
        symbol,
        amountToSpend
      });
      const output = buildConsoleOutput({
        recommendation,
        symbol,
        amountSpent: amountToSpend,
        quoteAsset: directQuoteAsset,
        order
      });
      console.log(output);
      console.log("Raw order response:", order);

      let positionId: string | null = null;
      let tradeId: string | null = null;
      const normalizedStatus = String(order.status ?? "").toUpperCase();
      const isSuccessfulOrder = normalizedStatus === "FILLED" || normalizedStatus === "CLOSED";

      if (isSuccessfulOrder) {
        try {
          const entryPrice = Number(order.average ?? 0);
          const quantity = Number(order.filled ?? order.amount ?? 0);
          const amountSpent = Number(order.cost ?? amountToSpend);

          const savedPosition = await prisma.position.create({
            data: {
              userId,
              asset: directAsset,
              symbol,
              entryPrice,
              quantity,
              amountSpent,
              quoteAsset: directQuoteAsset,
              isOpen: true,
              status: "open",
              entryReasoning: recommendation.reasoning,
              entryConfidence: recommendation.confidence,
              riskProfileUsed: effectiveStrategy.riskProfile,
              maxLossPctUsed: effectiveStrategy.maxLossPct,
              profitTargetPctUsed: effectiveStrategy.profitTargetPct,
              timeHorizonUsed: effectiveStrategy.timeHorizon,
              openedAt: new Date()
            }
          });

          const savedTrade = await prisma.trade.create({
            data: {
              userId,
              positionId: savedPosition.id,
              action: "BUY",
              asset: directAsset,
              symbol,
              amountUsdt: amountSpent,
              price: entryPrice,
              quantity,
              orderId: String(order.id ?? "N/A"),
              reasoning: recommendation.reasoning,
              confidence: recommendation.confidence
            }
          });

          positionId = savedPosition.id;
          tradeId = savedTrade.id;

          if (reportId) {
            try {
              const actedAt = new Date();
              await prisma.portfolioReport.updateMany({
                where: {
                  id: reportId,
                  userId
                },
                data: {
                  status: "acted",
                  actedAt,
                  actedTradeId: savedTrade.id
                }
              });
            } catch {
              // Do not block trade execution if report link fails.
            }
          }

          console.log("Position saved:", positionId, "Trade saved:", tradeId);
        } catch (saveError) {
          console.error("Trade database save error:", saveError);
        }
      }

      return NextResponse.json({
        output,
        recommendation,
        order,
        requestedAmountToSpend: directAmount,
        effectiveAmountToSpend: amountToSpend,
        quoteAsset: directQuoteAsset,
        minNotional,
        availableQuoteBalance,
        positionId,
        tradeId
      });
    }

    if (promptRequestedAsset) {
      console.log(
        "Trade contains explicit asset request in prompt — executing directly for asset:",
        promptRequestedAsset
      );

      if (!hasAnyActiveQuoteMarket(allMarkets, quoteAsset)) {
        return NextResponse.json(
          {
            error:
              `${quoteAsset} is not currently available as a trading currency on Binance. ` +
              "Please use USDT or USDC."
          },
          { status: 400 }
        );
      }

      const directMarkets = getActiveQuoteMarkets(allMarkets, quoteAsset);
      if (directMarkets.length === 0) {
        return NextResponse.json(
          { error: `No active ${quoteAsset} spot markets available on Binance.` },
          { status: 500 }
        );
      }

      const symbol = `${promptRequestedAsset}/${quoteAsset}`;
      const directMarketSymbols = directMarkets.map((market) => market.symbol);
      const market = marketsBySymbol[symbol];
      if (!market || !directMarketSymbols.includes(symbol)) {
        return NextResponse.json(
          {
            error:
              `The requested asset ${promptRequestedAsset} is not available for trading on your current exchange.`
          },
          { status: 400 }
        );
      }

      const availableQuoteBalance = await getAvailableQuoteBalance(exchange, quoteAsset);
      if (availableQuoteBalance < effectiveStrategy.stopLossFloor) {
        return NextResponse.json(
          {
            error: `Trading paused — your balance is below your configured stop loss floor of ${effectiveStrategy.stopLossFloor} ${quoteAsset}.`,
            availableQuoteBalance,
            quoteAsset
          },
          { status: 400 }
        );
      }

      const amountToSpend = Math.min(requestedAmountToSpend, effectiveStrategy.maxPerTrade);
      if (amountToSpend < requestedAmountToSpend) {
        console.log(`Trade amount capped at user's maxPerTrade setting: ${effectiveStrategy.maxPerTrade}`);
      }

      const minNotional = getMinNotional(market);
      if (minNotional > 0 && amountToSpend < minNotional) {
        return NextResponse.json(
          {
            error:
              "Requested amount is below Binance's minimum notional for this market. " +
              `Please increase the ${quoteAsset} amount.`,
            requestedAmountToSpend,
            minNotional,
            quoteAsset,
            symbol
          },
          { status: 400 }
        );
      }

      if (availableQuoteBalance < amountToSpend) {
        return NextResponse.json(
          {
            error: `Insufficient ${quoteAsset} balance.`,
            requestedAmountToSpend,
            availableQuoteBalance,
            quoteAsset,
            symbol
          },
          { status: 400 }
        );
      }

      const recommendation = {
        asset: promptRequestedAsset,
        reasoning: "Trade executed based on explicit asset request from user prompt.",
        confidence: 100
      };

      const order = await placeMarketBuyOrder({
        exchange,
        symbol,
        amountToSpend
      });
      const output = buildConsoleOutput({
        recommendation,
        symbol,
        amountSpent: amountToSpend,
        quoteAsset,
        order
      });
      console.log(output);
      console.log("Raw order response:", order);

      let positionId: string | null = null;
      let tradeId: string | null = null;
      const normalizedStatus = String(order.status ?? "").toUpperCase();
      const isSuccessfulOrder = normalizedStatus === "FILLED" || normalizedStatus === "CLOSED";

      if (isSuccessfulOrder) {
        try {
          const entryPrice = Number(order.average ?? 0);
          const quantity = Number(order.filled ?? order.amount ?? 0);
          const amountSpent = Number(order.cost ?? amountToSpend);

          const savedPosition = await prisma.position.create({
            data: {
              userId,
              asset: promptRequestedAsset,
              symbol,
              entryPrice,
              quantity,
              amountSpent,
              quoteAsset,
              isOpen: true,
              status: "open",
              entryReasoning: recommendation.reasoning,
              entryConfidence: recommendation.confidence,
              riskProfileUsed: effectiveStrategy.riskProfile,
              maxLossPctUsed: effectiveStrategy.maxLossPct,
              profitTargetPctUsed: effectiveStrategy.profitTargetPct,
              timeHorizonUsed: effectiveStrategy.timeHorizon,
              openedAt: new Date()
            }
          });

          const savedTrade = await prisma.trade.create({
            data: {
              userId,
              positionId: savedPosition.id,
              action: "BUY",
              asset: promptRequestedAsset,
              symbol,
              amountUsdt: amountSpent,
              price: entryPrice,
              quantity,
              orderId: String(order.id ?? "N/A"),
              reasoning: recommendation.reasoning,
              confidence: recommendation.confidence
            }
          });

          positionId = savedPosition.id;
          tradeId = savedTrade.id;
          console.log("Position saved:", positionId, "Trade saved:", tradeId);
        } catch (saveError) {
          console.error("Trade database save error:", saveError);
        }
      }

      return NextResponse.json({
        output,
        recommendation,
        order,
        requestedAmountToSpend,
        effectiveAmountToSpend: amountToSpend,
        quoteAsset,
        minNotional,
        availableQuoteBalance,
        positionId,
        tradeId
      });
    }

    if (!hasAnyActiveQuoteMarket(allMarkets, quoteAsset)) {
      return NextResponse.json(
        {
          error:
            `${quoteAsset} is not currently available as a trading currency on Binance. ` +
            "Please use USDT or USDC."
        },
        { status: 400 }
      );
    }

    const markets = getActiveQuoteMarkets(allMarkets, quoteAsset);

    if (markets.length === 0) {
      return NextResponse.json(
        { error: `No active ${quoteAsset} spot markets available on Binance.` },
        { status: 500 }
      );
    }

    const marketSymbols = markets.map((market) => market.symbol);
    const tickersMap = await fetchTickersForSymbols(exchange, marketSymbols);
    const liquidTickers = buildLiquidTickerUniverse(markets, tickersMap);

    const preferredSet = new Set((effectiveStrategy.preferredAssets ?? []).map((asset) => asset.toUpperCase()));
    const prioritizedTickers =
      preferredSet.size > 0
        ? [...liquidTickers].sort((a, b) => {
            const aPreferred = preferredSet.has(a.baseAsset.toUpperCase()) ? 1 : 0;
            const bPreferred = preferredSet.has(b.baseAsset.toUpperCase()) ? 1 : 0;
            return bPreferred - aPreferred;
          })
        : liquidTickers;

    if (prioritizedTickers.length === 0) {
      return NextResponse.json(
        {
          error:
            `No sufficiently liquid ${quoteAsset} markets found using 24h quote volume threshold of ` +
            "100000."
        },
        { status: 500 }
      );
    }

    const availableQuoteBalance = await getAvailableQuoteBalance(exchange, quoteAsset);
    if (availableQuoteBalance < effectiveStrategy.stopLossFloor) {
      return NextResponse.json(
        {
          error: `Trading paused — your balance is below your configured stop loss floor of ${effectiveStrategy.stopLossFloor} ${quoteAsset}.`,
          availableQuoteBalance,
          quoteAsset
        },
        { status: 400 }
      );
    }

    const amountToSpend = Math.min(requestedAmountToSpend, effectiveStrategy.maxPerTrade);
    if (amountToSpend < requestedAmountToSpend) {
      console.log(`Trade amount capped at user's maxPerTrade setting: ${effectiveStrategy.maxPerTrade}`);
    }

    const topAssets = prioritizedTickers.map((ticker) => ticker.baseAsset).slice(0, 5);
    const [fearAndGreed, newsData, trendsData] = await Promise.all([
      fetchFearAndGreedIndex(),
      fetchCryptoNews(topAssets, coinDeskApiKey),
      fetchGoogleTrends(topAssets, serpApiKey)
    ]);
    const coveredAssets = Array.from(
      new Set(newsData.items.flatMap((item) => item.relevantAssets))
    );
    console.log(
      `News articles fetched: ${newsData.items.length} covering: ${coveredAssets.join(", ")}`
    );
    console.log(`Trends fetched: ${trendsData.assets.length} assets.`);

    const marketContextList = formatTickersForPrompt(prioritizedTickers);
    const claudeUserMessage = buildClaudeUserPrompt({
      userPrompt,
      quoteAsset,
      requestedAmountToSpend: amountToSpend,
      marketContextList,
      fearAndGreed,
      newsData,
      trendsData,
      strategy: effectiveStrategy
    });
    console.log("Claude prompt:\n" + claudeUserMessage);
    const recommendation = await getClaudeRecommendation({
      apiKey: anthropicApiKey,
      model: anthropicModel,
      userMessage: claudeUserMessage
    });
    const symbol = `${recommendation.asset}/${quoteAsset}`;
    const market = marketsBySymbol[symbol];

    if (!market || !marketSymbols.includes(symbol)) {
      return NextResponse.json(
        {
          error:
            `The recommended asset ${recommendation.asset} is not available for trading on your current exchange.`
        },
        { status: 400 }
      );
    }

    const minNotional = getMinNotional(market);

    if (minNotional > 0 && amountToSpend < minNotional) {
      return NextResponse.json(
        {
          error:
            "Requested amount is below Binance's minimum notional for this market. " +
            `Please increase the ${quoteAsset} amount.`,
          requestedAmountToSpend,
          minNotional,
          quoteAsset,
          symbol,
          fearAndGreed
        },
        { status: 400 }
      );
    }

    if (availableQuoteBalance < amountToSpend) {
      return NextResponse.json(
        {
          error: `Insufficient ${quoteAsset} balance.`,
          requestedAmountToSpend,
          availableQuoteBalance,
          quoteAsset,
          symbol,
          fearAndGreed
        },
        { status: 400 }
      );
    }
    const order = await placeMarketBuyOrder({
      exchange,
      symbol,
      amountToSpend
    });
    const output = buildConsoleOutput({ recommendation, symbol, amountSpent: amountToSpend, quoteAsset, order });
    console.log(output);
    console.log("Raw order response:", order);

    let positionId: string | null = null;
    let tradeId: string | null = null;
    const normalizedStatus = String(order.status ?? "").toUpperCase();
    const isSuccessfulOrder = normalizedStatus === "FILLED" || normalizedStatus === "CLOSED";

    if (isSuccessfulOrder) {
      try {
        const entryPrice = Number(order.average ?? 0);
        const quantity = Number(order.filled ?? order.amount ?? 0);
        const amountSpent = Number(order.cost ?? amountToSpend);

        const savedPosition = await prisma.position.create({
          data: {
            userId,
            asset: recommendation.asset,
            symbol,
            entryPrice,
            quantity,
            amountSpent,
            quoteAsset,
            isOpen: true,
            status: "open",
            entryReasoning: recommendation.reasoning,
            entryConfidence: recommendation.confidence,
            riskProfileUsed: effectiveStrategy.riskProfile,
            maxLossPctUsed: effectiveStrategy.maxLossPct,
            profitTargetPctUsed: effectiveStrategy.profitTargetPct,
            timeHorizonUsed: effectiveStrategy.timeHorizon,
            openedAt: new Date()
          }
        });

        const savedTrade = await prisma.trade.create({
          data: {
            userId,
            positionId: savedPosition.id,
            action: "BUY",
            asset: recommendation.asset,
            symbol,
            amountUsdt: amountSpent,
            price: entryPrice,
            quantity,
            orderId: String(order.id ?? "N/A"),
            reasoning: recommendation.reasoning,
            confidence: recommendation.confidence
          }
        });

        positionId = savedPosition.id;
        tradeId = savedTrade.id;

        if (reportId) {
          try {
            const actedAt = new Date();
            await prisma.portfolioReport.updateMany({
              where: {
                id: reportId,
                userId
              },
              data: {
                status: "acted",
                actedAt,
                actedTradeId: savedTrade.id
              }
            });
          } catch {
            // Do not block trade execution if report link fails.
          }
        }

        console.log("Position saved:", positionId, "Trade saved:", tradeId);
      } catch (saveError) {
        console.error("Trade database save error:", saveError);
      }
    }

    return NextResponse.json({
      output,
      recommendation,
      order,
      requestedAmountToSpend,
      effectiveAmountToSpend: amountToSpend,
      quoteAsset,
      minNotional,
      availableQuoteBalance,
      fearAndGreed,
      positionId,
      tradeId
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Trade API error:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/prisma";
import { decrypt } from "../../../../lib/encryption";
import { slackClient } from "../../../../services/slack";
import {
  createBinanceExchange,
  getAvailableQuoteBalance,
  getMinNotional,
  hasAnyActiveQuoteMarket,
  loadMarkets
} from "../../../../services/binance";
import { getActiveQuoteMarkets, type ExchangeMarket } from "../../../../services/context-builder";
import { runOpportunityScanCycle } from "../../../../services/scheduler";
import {
  claimPositionForSell,
  recordSellAndClosePosition,
  releaseSellClaim,
  type ExchangeSellOrder
} from "../../../../services/position-sell";
import {
  requireSlackClickerOwnsAccount,
  SlackActionAuthError,
  type SlackInteractionPayload
} from "../../../../lib/slack-action-auth";
import { verifySlackRequestSignature } from "../../../../lib/slack-signature";

type PortfolioPlaceOrderPayload = {
  userId: string;
  reportId: string;
  asset: string;
  amount: number;
  quoteAsset: string;
};

type ScannerPlaceOrderPayload = {
  userId: string;
  baseAsset: string;
  quoteAsset: string;
  amount: number;
  currentPrice: number;
  confidence: number;
  reasoning: string;
  holdingPeriod: string;
  expectedGain: string;
};

type BestOpportunityJson = {
  confidence?: number;
};

type ActionValue = {
  positionId: string;
  userId: string;
};

async function updateSlackMessage(channel: string, ts: string, text: string): Promise<void> {
  if (!slackClient) {
    return;
  }

  await slackClient.chat.update({
    channel,
    ts,
    text,
    blocks: [{ type: "section", text: { type: "mrkdwn", text } }]
  });
}

async function updateSlackMessageBlocks(
  channel: string,
  ts: string,
  text: string,
  blocks: unknown[]
): Promise<void> {
  if (!slackClient) {
    return;
  }

  await slackClient.chat.update({
    channel,
    ts,
    text,
    blocks: blocks as never
  });
}

async function getSlackChannelId(
  payloadChannel: { id?: string } | undefined,
  positionSlackChannelId: string | null | undefined,
  userSlackUserId: string
): Promise<string> {
  if (payloadChannel?.id) {
    return payloadChannel.id;
  }

  if (positionSlackChannelId && positionSlackChannelId.trim()) {
    return positionSlackChannelId;
  }

  if (!slackClient) {
    throw new Error("could not determine Slack channel ID for message update");
  }

  const openResult = await slackClient.conversations.open({ users: userSlackUserId });
  const openedChannelId = openResult.channel?.id;
  if (openedChannelId) {
    return openedChannelId;
  }

  throw new Error("could not determine Slack channel ID for message update");
}

async function executeSellFromSlack(positionId: string, userId: string): Promise<{
  exitPrice: number;
  finalRevenue: number;
  profitLoss: number;
  profitLossPct: number;
  filledQty: number;
}> {
  const claim = await claimPositionForSell({
    positionId,
    userId,
    allowedStatuses: ["open", "pending_sell"]
  });

  if (!claim.ok) {
    if (claim.reason === "not_found" || claim.reason === "forbidden") {
      throw new Error("Position not found or not owned by user.");
    }
    throw new Error("Position is already closed.");
  }

  const { position, restoreStatus } = claim;

  const exchangeConnection = await prisma.exchangeConnection.findFirst({
    where: { userId, isActive: true }
  });
  if (!exchangeConnection) {
    await releaseSellClaim(position.id, restoreStatus);
    throw new Error("No active exchange connection found.");
  }

  const exchange = createBinanceExchange({
    apiKey: decrypt(exchangeConnection.encryptedApiKey),
    secret: decrypt(exchangeConnection.encryptedApiSecret)
  });

  let order: ExchangeSellOrder;
  try {
    order = (await exchange.createOrder(
      position.symbol,
      "market",
      "sell",
      position.quantity
    )) as ExchangeSellOrder;
  } catch (error) {
    await releaseSellClaim(position.id, restoreStatus);
    throw error;
  }

  const outcome = await recordSellAndClosePosition({
    position,
    order,
    reasoning: "Sell executed from Slack action"
  });

  return {
    exitPrice: outcome.exitPrice,
    finalRevenue: outcome.finalRevenue,
    profitLoss: outcome.profitLoss,
    profitLossPct: outcome.profitLossPct,
    filledQty: outcome.filledQty
  };
}

function dashboardUrl(): string | undefined {
  if (process.env.NEXT_PUBLIC_APP_URL?.trim()) {
    return process.env.NEXT_PUBLIC_APP_URL.trim();
  }
  if (process.env.VERCEL_URL?.trim()) {
    return `https://${process.env.VERCEL_URL.trim()}`;
  }
  return undefined;
}

async function tryPortfolioSlackErrorUpdate(
  reportId: string,
  payload: SlackInteractionPayload,
  message: string
): Promise<void> {
  try {
    if (!slackClient) return;
    const report = await prisma.portfolioReport.findUnique({
      where: { id: reportId },
      include: { user: true }
    });
    if (!report?.slackMessageTs || !report.user.slackUserId) return;
    const channel = await getSlackChannelId(
      payload.channel,
      report.slackChannelId,
      report.user.slackUserId
    );
    await updateSlackMessage(channel, report.slackMessageTs, message);
  } catch {
    // ignore secondary failures
  }
}

async function notifySlackInteractionDenied(
  payload: SlackInteractionPayload,
  ownerUserId: string | undefined,
  text: string
): Promise<void> {
  if (!slackClient || !ownerUserId?.trim()) return;
  const ts = payload.message?.ts;
  if (!ts) return;

  try {
    const user = await prisma.user.findUnique({
      where: { id: ownerUserId.trim() },
      select: { slackChannelId: true, slackUserId: true }
    });
    if (!user?.slackUserId?.trim()) return;

    const channel = await getSlackChannelId(
      payload.channel,
      user.slackChannelId,
      user.slackUserId.trim()
    );
    await updateSlackMessageBlocks(channel, ts, "Action not allowed", [
      {
        type: "section",
        text: { type: "mrkdwn", text }
      }
    ]);
  } catch (err) {
    console.error("Failed to post Slack auth denial:", err);
  }
}

async function tryUpdateScannerSlackMessage(
  payload: SlackInteractionPayload,
  userId: string,
  blocks: unknown[],
  fallbackText: string
): Promise<void> {
  try {
    if (!slackClient) return;
    const ts = payload.message?.ts;
    if (!ts) return;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { slackChannelId: true, slackUserId: true }
    });
    if (!user) return;
    const channel = await getSlackChannelId(
      payload.channel,
      user.slackChannelId,
      user.slackUserId?.trim() ?? ""
    );
    await updateSlackMessageBlocks(channel, ts, fallbackText, blocks);
  } catch {
    // ignore
  }
}

async function handleScannerSkip(
  payload: SlackInteractionPayload,
  userIdRaw: string
): Promise<void> {
  try {
    if (!slackClient) return;
    const userId = userIdRaw.trim();
    await requireSlackClickerOwnsAccount(payload, userId);
    await tryUpdateScannerSlackMessage(
      payload,
      userId,
      [
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: "Opportunity skipped. I will look for the next opportunity in 30 minutes."
            }
          ]
        }
      ],
      "Opportunity skipped"
    );
  } catch (error) {
    if (error instanceof SlackActionAuthError) {
      console.warn("scanner_skip unauthorized:", error.message);
      await notifySlackInteractionDenied(payload, userIdRaw.trim(), error.message);
      return;
    }
    console.error("scanner_skip failed:", error);
  }
}

async function handleScannerPlaceOrder(
  payload: SlackInteractionPayload,
  valueRaw: string
): Promise<void> {
  let userIdForCatch: string | null = null;
  try {
    if (!slackClient) return;
    const parsed = JSON.parse(valueRaw) as ScannerPlaceOrderPayload;
    userIdForCatch = parsed.userId;
    const clicker = await requireSlackClickerOwnsAccount(payload, parsed.userId);

    const user = await prisma.user.findUnique({
      where: { id: clicker.id },
      include: { userStrategy: true }
    });
    if (!user) {
      throw new Error("User not found.");
    }

    const exchangeConnection = await prisma.exchangeConnection.findFirst({
      where: { userId: clicker.id, isActive: true }
    });
    if (!exchangeConnection) {
      await tryUpdateScannerSlackMessage(
        payload,
        clicker.id,
        [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text:
                "Market conditions have changed since this opportunity was identified. Please check the dashboard for current opportunities."
            }
          }
        ],
        "Opportunity unavailable"
      );
      return;
    }

    const ts = payload.message?.ts;
    if (!ts) {
      throw new Error("Missing Slack message timestamp.");
    }

    const channel = await getSlackChannelId(
      payload.channel,
      user.slackChannelId,
      user.slackUserId?.trim() ?? ""
    );

    const baseAsset = String(parsed.baseAsset ?? "").trim().toUpperCase();
    const quoteAsset = String(parsed.quoteAsset ?? "USDT").trim().toUpperCase();
    const amount = Number(parsed.amount);
    if (!baseAsset || !Number.isFinite(amount) || amount <= 0) {
      await updateSlackMessageBlocks(channel, ts, "Invalid order", [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text:
              "Market conditions have changed since this opportunity was identified. Please check the dashboard for current opportunities."
          }
        }
      ]);
      return;
    }

    const exchange = createBinanceExchange({
      apiKey: decrypt(exchangeConnection.encryptedApiKey),
      secret: decrypt(exchangeConnection.encryptedApiSecret)
    });

    const marketsBySymbol = await loadMarkets(exchange);
    const allMarkets = Object.values(marketsBySymbol) as ExchangeMarket[];
    const symbol = `${baseAsset}/${quoteAsset}`;

    if (!hasAnyActiveQuoteMarket(allMarkets, quoteAsset)) {
      await updateSlackMessageBlocks(channel, ts, "Market unavailable", [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text:
              "Market conditions have changed since this opportunity was identified. Please check the dashboard for current opportunities."
          }
        }
      ]);
      return;
    }

    const directMarkets = getActiveQuoteMarkets(allMarkets, quoteAsset);
    const market = marketsBySymbol[symbol] as ExchangeMarket | undefined;
    if (!market || !directMarkets.some((m) => m.symbol === symbol)) {
      await updateSlackMessageBlocks(channel, ts, "Market unavailable", [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text:
              "Market conditions have changed since this opportunity was identified. Please check the dashboard for current opportunities."
          }
        }
      ]);
      return;
    }

    const userStrategy = user.userStrategy;
    const effectiveMaxPerTrade = Number(userStrategy?.maxPerTrade ?? 100);
    const stopLossFloor = Number(userStrategy?.stopLossFloor ?? 0);
    const amountToSpend = Math.min(amount, effectiveMaxPerTrade);

    const availableQuoteBalance = await getAvailableQuoteBalance(exchange, quoteAsset);
    if (availableQuoteBalance < stopLossFloor) {
      await updateSlackMessageBlocks(channel, ts, "Trading paused", [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text:
              "Market conditions have changed since this opportunity was identified. Please check the dashboard for current opportunities."
          }
        }
      ]);
      return;
    }

    const minNotional = getMinNotional(market);
    if (minNotional > 0 && amountToSpend < minNotional) {
      await updateSlackMessageBlocks(channel, ts, "Below minimum", [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text:
              "Market conditions have changed since this opportunity was identified. Please check the dashboard for current opportunities."
          }
        }
      ]);
      return;
    }

    if (availableQuoteBalance < amountToSpend) {
      await updateSlackMessageBlocks(channel, ts, "Insufficient balance", [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text:
              "Market conditions have changed since this opportunity was identified. Please check the dashboard for current opportunities."
          }
        }
      ]);
      return;
    }

    const order = (await exchange.createOrder(symbol, "market", "buy", 0, undefined, {
      quoteOrderQty: amountToSpend
    })) as {
      id?: string | number;
      status?: string;
      filled?: number;
      amount?: number;
      average?: number;
      cost?: number;
    };

    const normalizedStatus = String(order.status ?? "").toUpperCase();
    const isSuccessfulOrder = normalizedStatus === "FILLED" || normalizedStatus === "CLOSED";
    if (!isSuccessfulOrder) {
      await updateSlackMessageBlocks(channel, ts, "Order not filled", [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text:
              "Market conditions have changed since this opportunity was identified. Please check the dashboard for current opportunities."
          }
        }
      ]);
      return;
    }

    const entryPrice = Number(order.average ?? 0);
    const quantity = Number(order.filled ?? order.amount ?? 0);
    const amountSpent = Number(order.cost ?? amountToSpend);
    const entryConfidence = Math.max(
      0,
      Math.min(100, Math.round(Number(parsed.confidence) || 70))
    );

    const savedPosition = await prisma.position.create({
      data: {
        userId: clicker.id,
        asset: baseAsset,
        symbol,
        entryPrice,
        quantity,
        amountSpent,
        quoteAsset,
        isOpen: true,
        status: "open",
        entryReasoning: `Automated opportunity scanner ${baseAsset} recommended by TradeBot AI`,
        entryConfidence,
        riskProfileUsed: userStrategy?.riskProfile ?? "moderate",
        maxLossPctUsed: userStrategy?.maxLossPct ?? 15,
        profitTargetPctUsed: userStrategy?.profitTargetPct ?? 20,
        timeHorizonUsed: userStrategy?.timeHorizon ?? "few_days",
        openedAt: new Date()
      }
    });

    await prisma.trade.create({
      data: {
        userId: clicker.id,
        positionId: savedPosition.id,
        action: "BUY",
        asset: baseAsset,
        symbol,
        amountUsdt: amountSpent,
        price: entryPrice,
        quantity,
        orderId: String(order.id ?? "N/A"),
        reasoning: `Automated opportunity scanner — ${baseAsset}`,
        confidence: entryConfidence
      }
    });

    const priceDisplay = Number.isFinite(entryPrice) ? entryPrice.toFixed(4) : "—";
    const successBlocks: unknown[] = [
      {
        type: "header",
        text: { type: "plain_text", text: "✅ Order Executed" }
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text:
            `*Asset bought:* ${baseAsset}\n` +
            `*Execution price:* ${priceDisplay}\n` +
            `*Quantity received:* ${quantity}\n` +
            `*Amount spent:* ${amountSpent.toFixed(4)} ${quoteAsset}`
        }
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: "_TradeBot AI is now monitoring this position and will alert you when to sell._"
        }
      }
    ];
    const dash = dashboardUrl();
    if (dash) {
      successBlocks.push({
        type: "actions",
        elements: [
          {
            type: "button",
            text: { type: "plain_text", text: "View Dashboard" },
            url: `${dash.replace(/\/$/, "")}/trade`
          }
        ]
      });
    }

    await updateSlackMessageBlocks(channel, ts, `Order executed — ${baseAsset}`, successBlocks);

    setTimeout(() => {
      void runOpportunityScanCycle(clicker.id);
    }, 900_000);
  } catch (error) {
    if (error instanceof SlackActionAuthError) {
      console.warn("scanner_place_order unauthorized:", error.message);
      let ownerId = userIdForCatch;
      if (!ownerId) {
        try {
          ownerId = (JSON.parse(valueRaw) as ScannerPlaceOrderPayload).userId;
        } catch {
          ownerId = null;
        }
      }
      await notifySlackInteractionDenied(payload, ownerId ?? undefined, error.message);
      return;
    }
    console.error("scanner_place_order failed:", error);
    if (userIdForCatch) {
      await tryUpdateScannerSlackMessage(
        payload,
        userIdForCatch,
        [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text:
                "Something went wrong — please place the order manually from your dashboard."
            }
          }
        ],
        "Order error"
      );
    }
  }
}

async function handlePortfolioViewReport(
  payload: SlackInteractionPayload,
  reportId: string
): Promise<void> {
  try {
    if (!slackClient) return;
    const trimmedId = reportId.trim();
    const report = await prisma.portfolioReport.findUnique({
      where: { id: trimmedId },
      include: { user: true }
    });
    if (!report) {
      return;
    }
    await requireSlackClickerOwnsAccount(payload, report.userId);
    if (!report.slackMessageTs || !report.user.slackUserId) {
      return;
    }
    const channel = await getSlackChannelId(
      payload.channel,
      report.slackChannelId,
      report.user.slackUserId
    );
    const blocks = [
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: "View your full portfolio report on your TradeBot AI dashboard."
          }
        ]
      }
    ];
    await updateSlackMessageBlocks(
      channel,
      report.slackMessageTs,
      "TradeBot AI — Portfolio report",
      blocks
    );
  } catch (error) {
    if (error instanceof SlackActionAuthError) {
      console.warn("portfolio_view_report unauthorized:", error.message);
      const report = await prisma.portfolioReport.findUnique({
        where: { id: reportId.trim() },
        select: { userId: true }
      });
      await notifySlackInteractionDenied(payload, report?.userId, error.message);
      return;
    }
    console.error("portfolio_view_report failed:", error);
    try {
      await tryPortfolioSlackErrorUpdate(
        reportId.trim() || reportId,
        payload,
        "Something went wrong — please place the order manually from your dashboard."
      );
    } catch {
      // ignore
    }
  }
}

async function handlePortfolioPlaceOrder(
  payload: SlackInteractionPayload,
  valueRaw: string
): Promise<void> {
  let reportIdForCatch: string | null = null;
  try {
    if (!slackClient) return;
    const parsed = JSON.parse(valueRaw) as PortfolioPlaceOrderPayload;
    reportIdForCatch = parsed.reportId;

    const report = await prisma.portfolioReport.findUnique({
      where: { id: parsed.reportId },
      include: { user: { include: { userStrategy: true } } }
    });

    if (!report) {
      throw new Error("Portfolio report not found or access denied.");
    }

    const clicker = await requireSlackClickerOwnsAccount(payload, report.userId);

    if (!report.slackMessageTs) {
      throw new Error("Missing Slack message metadata on report.");
    }

    const slackMemberForOpenDm = report.user.slackUserId?.trim() ?? "";

    const channel = await getSlackChannelId(
      payload.channel,
      report.slackChannelId ?? report.user.slackChannelId,
      slackMemberForOpenDm
    );

    const reportClaim = await prisma.portfolioReport.updateMany({
      where: { id: parsed.reportId, userId: clicker.id, status: "active" },
      data: { status: "acting" }
    });
    if (reportClaim.count !== 1) {
      await updateSlackMessageBlocks(
        channel,
        report.slackMessageTs,
        "Opportunity already used",
        [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text:
                "This opportunity has already been acted on. View your dashboard for current positions."
            }
          }
        ]
      );
      return;
    }

    const releasePortfolioClaim = async (): Promise<void> => {
      await prisma.portfolioReport.updateMany({
        where: { id: parsed.reportId, userId: clicker.id, status: "acting" },
        data: { status: "active" }
      });
    };

    const asset = String(parsed.asset ?? "").trim().toUpperCase();
    const quoteAsset = String(parsed.quoteAsset ?? "USDT").trim().toUpperCase();
    const amount = Number(parsed.amount);
    if (!asset || !Number.isFinite(amount) || amount <= 0) {
      await releasePortfolioClaim();
      await updateSlackMessage(
        channel,
        report.slackMessageTs,
        "Invalid order parameters. Please place the order from your dashboard."
      );
      return;
    }

    const exchangeConnection = await prisma.exchangeConnection.findFirst({
      where: { userId: clicker.id, isActive: true }
    });
    if (!exchangeConnection) {
      await releasePortfolioClaim();
      await updateSlackMessage(
        channel,
        report.slackMessageTs,
        "No exchange connection found. Please connect from your dashboard."
      );
      return;
    }

    const exchange = createBinanceExchange({
      apiKey: decrypt(exchangeConnection.encryptedApiKey),
      secret: decrypt(exchangeConnection.encryptedApiSecret)
    });

    const marketsBySymbol = await loadMarkets(exchange);
    const allMarkets = Object.values(marketsBySymbol) as ExchangeMarket[];

    if (!hasAnyActiveQuoteMarket(allMarkets, quoteAsset)) {
      await releasePortfolioClaim();
      await updateSlackMessage(
        channel,
        report.slackMessageTs,
        "This asset is no longer available for trading. Please place the order from your dashboard."
      );
      return;
    }

    const directMarkets = getActiveQuoteMarkets(allMarkets, quoteAsset);
    const symbol = `${asset}/${quoteAsset}`;
    const directMarketSymbols = directMarkets.map((m) => m.symbol);
    const market = marketsBySymbol[symbol] as ExchangeMarket | undefined;
    if (!market || !directMarketSymbols.includes(symbol)) {
      await releasePortfolioClaim();
      await updateSlackMessage(
        channel,
        report.slackMessageTs,
        "This asset is no longer available for trading. Please place the order from your dashboard."
      );
      return;
    }

    const userStrategy = report.user.userStrategy;
    const effectiveMaxPerTrade = Number(userStrategy?.maxPerTrade ?? 100);
    const stopLossFloor = Number(userStrategy?.stopLossFloor ?? 0);
    const amountToSpend = Math.min(amount, effectiveMaxPerTrade);

    const availableQuoteBalance = await getAvailableQuoteBalance(exchange, quoteAsset);
    if (availableQuoteBalance < stopLossFloor) {
      await releasePortfolioClaim();
      await updateSlackMessage(
        channel,
        report.slackMessageTs,
        "Trading paused — balance is below your stop loss floor. Please use the dashboard."
      );
      return;
    }

    const minNotional = getMinNotional(market);
    if (minNotional > 0 && amountToSpend < minNotional) {
      await releasePortfolioClaim();
      await updateSlackMessage(
        channel,
        report.slackMessageTs,
        "Order size is below Binance minimum notional. Please adjust from your dashboard."
      );
      return;
    }

    if (availableQuoteBalance < amountToSpend) {
      await releasePortfolioClaim();
      await updateSlackMessage(
        channel,
        report.slackMessageTs,
        "Insufficient balance to place this order. Please check your account and try from the dashboard."
      );
      return;
    }

    const order = (await exchange.createOrder(symbol, "market", "buy", 0, undefined, {
      quoteOrderQty: amountToSpend
    })) as {
      id?: string | number;
      status?: string;
      filled?: number;
      amount?: number;
      average?: number;
      cost?: number;
    };

    const normalizedStatus = String(order.status ?? "").toUpperCase();
    const isSuccessfulOrder = normalizedStatus === "FILLED" || normalizedStatus === "CLOSED";
    if (!isSuccessfulOrder) {
      await releasePortfolioClaim();
      await updateSlackMessage(
        channel,
        report.slackMessageTs,
        "Order was not filled. Please try again from your dashboard."
      );
      return;
    }

    const entryPrice = Number(order.average ?? 0);
    const quantity = Number(order.filled ?? order.amount ?? 0);
    const amountSpent = Number(order.cost ?? amountToSpend);
    const bo = report.bestOpportunity as unknown as BestOpportunityJson | null;
    const entryConfidence = Number.isFinite(Number(bo?.confidence))
      ? Math.max(0, Math.min(100, Number(bo!.confidence)))
      : 50;

    const savedPosition = await prisma.position.create({
      data: {
        userId: clicker.id,
        asset,
        symbol,
        entryPrice,
        quantity,
        amountSpent,
        quoteAsset,
        isOpen: true,
        status: "open",
        entryReasoning: "Placed from Portfolio Analysis Slack notification",
        entryConfidence,
        riskProfileUsed: userStrategy?.riskProfile ?? "moderate",
        maxLossPctUsed: userStrategy?.maxLossPct ?? 15,
        profitTargetPctUsed: userStrategy?.profitTargetPct ?? 20,
        timeHorizonUsed: userStrategy?.timeHorizon ?? "few_days",
        openedAt: new Date()
      }
    });

    const savedTrade = await prisma.trade.create({
      data: {
        userId: clicker.id,
        positionId: savedPosition.id,
        action: "BUY",
        asset,
        symbol,
        amountUsdt: amountSpent,
        price: entryPrice,
        quantity,
        orderId: String(order.id ?? "N/A"),
        reasoning: "Placed from Portfolio Analysis Slack notification",
        confidence: entryConfidence
      }
    });

    const actedAt = new Date();
    await prisma.portfolioReport.updateMany({
      where: { id: parsed.reportId, userId: clicker.id, status: "acting" },
      data: {
        status: "acted",
        actedAt,
        actedTradeId: savedTrade.id
      }
    });
    const priceDisplay = Number.isFinite(entryPrice) ? entryPrice.toFixed(4) : "—";
    const dash = dashboardUrl();
    const successBlocks: unknown[] = [
      {
        type: "header",
        text: { type: "plain_text", text: "✅ Order Executed Successfully" }
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text:
            `*Asset bought:* ${asset}\n` +
            `*Amount spent:* ${amountSpent.toFixed(4)} ${quoteAsset}\n` +
            `*Execution price:* ${priceDisplay}\n` +
            `*Quantity:* ${quantity}`
        }
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: "_Your position is now being monitored by TradeBot AI._"
        }
      }
    ];
    if (dash) {
      successBlocks.push({
        type: "actions",
        elements: [
          {
            type: "button",
            text: { type: "plain_text", text: "View Dashboard" },
            url: `${dash.replace(/\/$/, "")}/trade`
          }
        ]
      });
    }

    await updateSlackMessageBlocks(
      channel,
      report.slackMessageTs,
      `Order executed — ${asset}`,
      successBlocks
    );
  } catch (error) {
    if (error instanceof SlackActionAuthError) {
      console.warn("portfolio_place_order unauthorized:", error.message);
      await notifySlackInteractionDenied(payload, reportIdForCatch ?? undefined, error.message);
      return;
    }
    console.error("portfolio_place_order failed:", error);
    if (reportIdForCatch) {
      await prisma.portfolioReport.updateMany({
        where: { id: reportIdForCatch, status: "acting" },
        data: { status: "active" }
      });
    }
    const msg = "Something went wrong — please place the order manually from your dashboard.";
    if (reportIdForCatch) {
      await tryPortfolioSlackErrorUpdate(reportIdForCatch, payload, msg);
    }
  }
}

async function handleSlackActionAsync(
  actionId: string,
  actionValue: ActionValue,
  payload: SlackInteractionPayload
): Promise<void> {
  const { positionId } = actionValue;

  const position = await prisma.position.findUnique({
    where: { id: positionId },
    include: { user: true }
  });

  if (!position) {
    throw new Error("Position not found.");
  }

  const clicker = await requireSlackClickerOwnsAccount(payload, position.userId);

  const userSlackUserId = position.user.slackUserId;
  if (!userSlackUserId) {
    throw new Error("No Slack user ID available for message update.");
  }

  const channel = await getSlackChannelId(
    payload.channel,
    position.slackChannelId,
    userSlackUserId
  );
  const ts = position.slackMessageTs ?? "";

  switch (actionId) {
    case "hold_confirmed": {
      if (!position.isOpen) {
        if (channel && ts) {
          await updateSlackMessage(channel, ts, "This position is already closed.");
        }
        break;
      }

      if (position.status === "pending_sell") {
        await prisma.position.updateMany({
          where: {
            id: positionId,
            userId: clicker.id,
            isOpen: true,
            status: "pending_sell"
          },
          data: {
            status: "open",
            pendingSellReason: null,
            lastMonitoredAt: new Date()
          }
        });
      } else if (position.status === "open") {
        // HOLD monitoring alerts keep status "open" but still show Keep Holding / Sell buttons.
        await prisma.position.updateMany({
          where: {
            id: positionId,
            userId: clicker.id,
            isOpen: true,
            status: "open"
          },
          data: { lastMonitoredAt: new Date() }
        });
      }

      if (channel && ts) {
        await updateSlackMessage(channel, ts, "Got it — continuing to monitor your position.");
      }
      break;
    }

    case "confirm_sell":
    case "manual_sell_from_slack":
    case "confirm_switch": {
      const sellOutcome = await executeSellFromSlack(positionId, clicker.id);
      const pnlMessage =
        sellOutcome.profitLoss >= 0
          ? "Nice execution — position closed in profit."
          : "Position closed safely — losses contained.";
      const text =
        `Position closed successfully.\n` +
        `Asset sold: ${position.asset} (${position.symbol})\n` +
        `Exit price: ${sellOutcome.exitPrice.toFixed(8)}\n` +
        `Final P&L: ${sellOutcome.profitLoss.toFixed(4)} (${sellOutcome.profitLossPct.toFixed(2)}%)\n` +
        `${pnlMessage}`;

      if (channel && ts) {
        await updateSlackMessage(channel, ts, text);
      }
      break;
    }

    default:
      console.warn(`Unknown Slack action_id received: ${actionId}`);
      break;
  }
}

export async function POST(request: Request) {
  const signature = request.headers.get("x-slack-signature") ?? "";
  const timestamp = request.headers.get("x-slack-request-timestamp") ?? "";

  const clonedRequest = request.clone();
  const formData = await clonedRequest.formData();
  const payloadRaw = formData.get("payload");
  const rawBody = await request.text();

  if (!signature || !timestamp) {
    return NextResponse.json({ error: "invalid signature" }, { status: 403 });
  }

  const signatureCheck = verifySlackRequestSignature(rawBody, timestamp, signature);
  if (!signatureCheck.ok) {
    if (signatureCheck.reason === "replay") {
      console.warn("Rejected replayed Slack action request.");
    } else if (signatureCheck.reason === "stale_timestamp") {
      console.warn("Rejected Slack action request with stale timestamp.");
    }
    return NextResponse.json({ error: "invalid signature" }, { status: 403 });
  }

  if (typeof payloadRaw !== "string") {
    return NextResponse.json({ error: "invalid payload" }, { status: 400 });
  }

  const payload = JSON.parse(payloadRaw) as SlackInteractionPayload;
  const action = payload.actions?.[0];
  const actionId = action?.action_id;
  const valueRaw = action?.value;

  if (!actionId || valueRaw === undefined || valueRaw === null) {
    return NextResponse.json({ error: "missing action details" }, { status: 400 });
  }

  const valueString = String(valueRaw);

  if (actionId === "scanner_place_order") {
    setImmediate(() => {
      void handleScannerPlaceOrder(payload, valueString);
    });
    return new NextResponse("", { status: 200 });
  }

  if (actionId === "scanner_skip") {
    setImmediate(() => {
      void handleScannerSkip(payload, valueString);
    });
    return new NextResponse("", { status: 200 });
  }

  if (actionId === "portfolio_place_order") {
    setImmediate(() => {
      void handlePortfolioPlaceOrder(payload, valueString);
    });
    return new NextResponse("", { status: 200 });
  }

  if (actionId === "portfolio_view_report") {
    setImmediate(() => {
      void handlePortfolioViewReport(payload, valueString);
    });
    return new NextResponse("", { status: 200 });
  }

  let actionValue: ActionValue;
  try {
    actionValue = JSON.parse(valueString) as ActionValue;
  } catch {
    return NextResponse.json({ error: "invalid action value" }, { status: 400 });
  }

  setImmediate(() => {
    (async () => {
      try {
        await handleSlackActionAsync(actionId, actionValue, payload);
      } catch (error) {
        if (error instanceof SlackActionAuthError) {
          console.warn("Slack action unauthorized:", error.message);
          const position = await prisma.position.findUnique({
            where: { id: actionValue.positionId },
            select: { userId: true }
          });
          await notifySlackInteractionDenied(payload, position?.userId, error.message);
          return;
        }
        console.error("Slack action handler failed:", error);
        try {
          const position = await prisma.position.findUnique({
            where: { id: actionValue.positionId },
            include: { user: true }
          });
          if (position?.slackMessageTs && slackClient && position.user.slackUserId) {
            const errorChannelId = await getSlackChannelId(
              payload.channel,
              position.slackChannelId,
              position.user.slackUserId
            );
            await updateSlackMessage(
              errorChannelId,
              position.slackMessageTs,
              "Something went wrong — please sell manually from the dashboard."
            );
          }
        } catch (updateError) {
          console.error("Failed to post Slack error notification:", updateError);
        }
      }
    })();
  });

  return new NextResponse("", { status: 200 });
}

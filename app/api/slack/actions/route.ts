import { NextResponse } from "next/server";
import crypto from "crypto";
import ccxt from "ccxt";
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

type SlackInteractionPayload = {
  user?: { id?: string };
  channel?: { id?: string };
  message?: { ts?: string };
  actions?: Array<{ action_id?: string; value?: string }>;
};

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

function safeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function verifySlackSignature(rawBody: string, timestamp: string, signature: string): boolean {
  const signingSecret = process.env.SLACK_SIGNING_SECRET;
  if (!signingSecret) {
    console.warn("Missing SLACK_SIGNING_SECRET; rejecting Slack action request.");
    return false;
  }

  const baseString = `v0:${timestamp}:${rawBody}`;
  const digest = crypto
    .createHmac("sha256", signingSecret)
    .update(baseString)
    .digest("hex");
  const expectedSignature = `v0=${digest}`;

  return safeEqual(expectedSignature, signature);
}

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
  const position = await prisma.position.findUnique({ where: { id: positionId } });
  if (!position || position.userId !== userId) {
    throw new Error("Position not found or not owned by user.");
  }
  if (!position.isOpen) {
    throw new Error("Position is already closed.");
  }

  const exchangeConnection = await prisma.exchangeConnection.findFirst({
    where: { userId, isActive: true }
  });
  if (!exchangeConnection) {
    throw new Error("No active exchange connection found.");
  }

  const exchange = new ccxt.binance({
    apiKey: decrypt(exchangeConnection.encryptedApiKey),
    secret: decrypt(exchangeConnection.encryptedApiSecret),
    enableRateLimit: true
  });
  exchange.setSandboxMode(exchangeConnection.isTestnet);

  const order = (await exchange.createOrder(
    position.symbol,
    "market",
    "sell",
    position.quantity
  )) as { id?: string | number; cost?: number; average?: number; filled?: number };

  const finalRevenue = Number(order.cost ?? 0);
  const exitPrice = Number(order.average ?? 0);
  const filledQty = Number(order.filled ?? position.quantity);
  const profitLoss = finalRevenue - position.amountSpent;
  const profitLossPct = position.amountSpent > 0 ? (profitLoss / position.amountSpent) * 100 : 0;
  const closedAt = new Date();

  await prisma.trade.create({
    data: {
      userId,
      positionId: position.id,
      action: "SELL",
      asset: position.asset,
      symbol: position.symbol,
      amountUsdt: finalRevenue,
      price: exitPrice,
      quantity: filledQty,
      orderId: String(order.id ?? "N/A"),
      reasoning: "Sell executed from Slack action",
      confidence: 100
    }
  });

  await prisma.position.update({
    where: { id: position.id },
    data: {
      isOpen: false,
      status: "closed",
      closedAt
    }
  });

  return { exitPrice, finalRevenue, profitLoss, profitLossPct, filledQty };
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

    const user = await prisma.user.findUnique({
      where: { id: parsed.userId },
      include: { userStrategy: true }
    });
    if (!user) {
      throw new Error("User not found.");
    }

    const exchangeConnection = await prisma.exchangeConnection.findFirst({
      where: { userId: parsed.userId, isActive: true }
    });
    if (!exchangeConnection) {
      await tryUpdateScannerSlackMessage(
        payload,
        parsed.userId,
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
      secret: decrypt(exchangeConnection.encryptedApiSecret),
      sandbox: exchangeConnection.isTestnet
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
        userId: parsed.userId,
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
        userId: parsed.userId,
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
      void runOpportunityScanCycle(parsed.userId);
    }, 900_000);
  } catch (error) {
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
    if (!report?.slackMessageTs || !report.user.slackUserId) {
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

    if (!report || report.userId !== parsed.userId) {
      throw new Error("Portfolio report not found or access denied.");
    }

    if (!report.slackMessageTs) {
      throw new Error("Missing Slack message metadata on report.");
    }

    const slackMemberForOpenDm = report.user.slackUserId?.trim() ?? "";

    const channel = await getSlackChannelId(
      payload.channel,
      report.slackChannelId ?? report.user.slackChannelId,
      slackMemberForOpenDm
    );

    if (report.status === "acted") {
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

    const asset = String(parsed.asset ?? "").trim().toUpperCase();
    const quoteAsset = String(parsed.quoteAsset ?? "USDT").trim().toUpperCase();
    const amount = Number(parsed.amount);
    if (!asset || !Number.isFinite(amount) || amount <= 0) {
      await updateSlackMessage(
        channel,
        report.slackMessageTs,
        "Invalid order parameters. Please place the order from your dashboard."
      );
      return;
    }

    const exchangeConnection = await prisma.exchangeConnection.findFirst({
      where: { userId: parsed.userId, isActive: true }
    });
    if (!exchangeConnection) {
      await updateSlackMessage(
        channel,
        report.slackMessageTs,
        "No exchange connection found. Please connect from your dashboard."
      );
      return;
    }

    const exchange = createBinanceExchange({
      apiKey: decrypt(exchangeConnection.encryptedApiKey),
      secret: decrypt(exchangeConnection.encryptedApiSecret),
      sandbox: exchangeConnection.isTestnet
    });

    const marketsBySymbol = await loadMarkets(exchange);
    const allMarkets = Object.values(marketsBySymbol) as ExchangeMarket[];

    if (!hasAnyActiveQuoteMarket(allMarkets, quoteAsset)) {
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
      await updateSlackMessage(
        channel,
        report.slackMessageTs,
        "Trading paused — balance is below your stop loss floor. Please use the dashboard."
      );
      return;
    }

    const minNotional = getMinNotional(market);
    if (minNotional > 0 && amountToSpend < minNotional) {
      await updateSlackMessage(
        channel,
        report.slackMessageTs,
        "Order size is below Binance minimum notional. Please adjust from your dashboard."
      );
      return;
    }

    if (availableQuoteBalance < amountToSpend) {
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
        userId: parsed.userId,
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
        userId: parsed.userId,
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
    await prisma.portfolioReport.update({
      where: { id: parsed.reportId },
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
    console.error("portfolio_place_order failed:", error);
    const msg = "Something went wrong — please place the order manually from your dashboard.";
    if (reportIdForCatch) {
      await tryPortfolioSlackErrorUpdate(reportIdForCatch, payload, msg);
    }
  }
}

async function handleSlackActionAsync(
  actionId: string,
  actionValue: ActionValue,
  payloadChannel: { id?: string } | undefined
): Promise<void> {
  const { positionId, userId } = actionValue;
  const position = await prisma.position.findUnique({
    where: { id: positionId },
    include: { user: true }
  });

  if (!position) {
    throw new Error("Position not found.");
  }

  const userSlackUserId = position.user.slackUserId;
  if (!userSlackUserId) {
    throw new Error("No Slack user ID available for message update.");
  }

  const channel = await getSlackChannelId(
    payloadChannel,
    position.slackChannelId,
    userSlackUserId
  );
  const ts = position.slackMessageTs ?? "";

  switch (actionId) {
    case "hold_confirmed": {
      await prisma.position.update({
        where: { id: positionId },
        data: {
          status: "open",
          pendingSellReason: null,
          lastMonitoredAt: new Date()
        }
      });

      if (channel && ts) {
        await updateSlackMessage(channel, ts, "Got it — continuing to monitor your position.");
      }
      break;
    }

    case "confirm_sell":
    case "manual_sell_from_slack":
    case "confirm_switch": {
      const sellOutcome = await executeSellFromSlack(positionId, userId);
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

  if (!signature || !timestamp || !verifySlackSignature(rawBody, timestamp, signature)) {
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
        await handleSlackActionAsync(actionId, actionValue, payload.channel);
      } catch (error) {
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

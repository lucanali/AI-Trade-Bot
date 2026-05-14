import ccxt from "ccxt";
import type { MonitoringDecision, MonitoringResult } from "./monitor";
import type { Position, User } from "@prisma/client";
import { WebClient } from "@slack/web-api";
import { prisma } from "../lib/prisma";
import { recordScannerSlackBase, type OpportunityResult } from "./opportunityScanner";

type PositionWithUser = Position & { user: User };

const slackToken = process.env.SLACK_BOT_TOKEN;

export const slackClient = slackToken ? new WebClient(slackToken) : null;

if (!slackClient) {
  console.warn("Slack not configured — notifications will be skipped.");
}

function formatCurrency(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(4)}`;
}

function formatPct(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function getDecisionDisplay(decision: MonitoringDecision): { emoji: string; label: string } {
  if (decision === "HOLD") return { emoji: "🟢", label: "Keep Holding" };
  if (decision === "SELL_TAKE_PROFIT") return { emoji: "💰", label: "Take Profit" };
  if (decision === "SELL_STOP_LOSS") return { emoji: "🔴", label: "Stop Loss Triggered" };
  if (decision === "SELL_CLAUDE_RECOMMENDATION") {
    return { emoji: "🤖", label: "AI Recommends Selling" };
  }
  return { emoji: "🔄", label: "Switch Asset" };
}

function formatHeldDuration(openedAt: Date): string {
  const elapsedMs = Date.now() - openedAt.getTime();
  const totalMinutes = Math.max(0, Math.floor(elapsedMs / 60000));

  if (totalMinutes < 60) {
    return `${totalMinutes} minutes`;
  }

  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) {
    return `${totalHours} hours`;
  }

  const totalDays = Math.floor(totalHours / 24);
  return `${totalDays} days`;
}

function buildProgressBar(progress: number): string {
  const clamped = Math.max(0, Math.min(1, progress));
  const filled = Math.round(clamped * 10);
  const empty = 10 - filled;
  return `${"█".repeat(filled)}${"░".repeat(empty)}`;
}

export async function sendSlackNotification(
  position: PositionWithUser,
  result: MonitoringResult,
  userId: string
): Promise<string | null> {
  void ccxt;

  if (!slackClient) {
    console.warn(`Slack not configured skipping notification for position ${position.id}`);
    return null;
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { slackUserId: true, slackChannelId: true }
  });

  const trimmedChannel = dbUser?.slackChannelId?.trim();
  const trimmedMember = dbUser?.slackUserId?.trim();

  let postChannel: string | null = null;
  if (trimmedChannel && trimmedChannel.length > 0) {
    postChannel = trimmedChannel;
  } else if (trimmedMember && trimmedMember.length > 0) {
    postChannel = trimmedMember;
  }

  if (!postChannel) {
    console.warn(`Slack not configured for user ${userId}`);
    return null;
  }

  const openedWithMemberIdOnly = !trimmedChannel && Boolean(trimmedMember);

  const urgencyColor =
    result.urgency === "high" ? "danger" : result.urgency === "medium" ? "warning" : "good";
  const decisionDisplay = getDecisionDisplay(result.decision);
  const targetRemaining = result.distanceToTarget;
  const stopBuffer = result.distanceToStopLoss;
  const targetProgress =
    position.profitTargetPctUsed > 0
      ? (position.profitTargetPctUsed - targetRemaining) / position.profitTargetPctUsed
      : 0;
  const stopBufferProgress =
    position.maxLossPctUsed > 0 ? stopBuffer / position.maxLossPctUsed : 0;
  const targetBar = buildProgressBar(targetProgress);
  const stopBar = buildProgressBar(stopBufferProgress);

  const valuePayload = JSON.stringify({ positionId: position.id, userId });
  const actionButtons =
    result.decision === "HOLD"
      ? [
          {
            type: "button",
            text: { type: "plain_text", text: "Keep Holding" },
            style: "primary",
            action_id: "hold_confirmed",
            value: valuePayload
          },
          {
            type: "button",
            text: { type: "plain_text", text: "Sell Anyway" },
            style: "danger",
            action_id: "manual_sell_from_slack",
            value: valuePayload
          }
        ]
      : result.decision === "SWITCH"
        ? [
            {
              type: "button",
              text: { type: "plain_text", text: "Confirm Switch" },
              style: "primary",
              action_id: "confirm_switch",
              value: valuePayload
            },
            {
              type: "button",
              text: { type: "plain_text", text: "Keep Holding" },
              action_id: "hold_confirmed",
              value: valuePayload
            },
            {
              type: "button",
              text: { type: "plain_text", text: "Sell Current" },
              style: "danger",
              action_id: "confirm_sell",
              value: valuePayload
            }
          ]
        : [
            {
              type: "button",
              text: { type: "plain_text", text: "Confirm Sell" },
              style: "danger",
              action_id: "confirm_sell",
              value: valuePayload
            },
            {
              type: "button",
              text: { type: "plain_text", text: "Keep Holding" },
              style: "primary",
              action_id: "hold_confirmed",
              value: valuePayload
            }
          ];

  const blocks = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: `${decisionDisplay.emoji} ${decisionDisplay.label}`
      }
    },
    {
      type: "section",
      fields: [
        {
          type: "mrkdwn",
          text: `*Asset:*\n${position.asset} (${position.symbol})`
        },
        {
          type: "mrkdwn",
          text: `*Status:*\n${decisionDisplay.label}`
        },
        {
          type: "mrkdwn",
          text: `*Current Price:*\n${result.currentPrice.toFixed(8)}`
        },
        {
          type: "mrkdwn",
          text: `*P&L:*\n${formatCurrency(result.currentProfitLoss)} (${formatPct(result.currentProfitLossPct)})`
        },
        {
          type: "mrkdwn",
          text: `*Entry Price:*\n${position.entryPrice.toFixed(8)}`
        },
        {
          type: "mrkdwn",
          text: `*Time Held:*\n${formatHeldDuration(position.openedAt)}`
        }
      ]
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `🤖 *AI Analysis*\n_${result.reasoning}_`
      }
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text:
          `*Progress to Targets*\n` +
          `Target: ${position.profitTargetPctUsed.toFixed(2)}% (${targetRemaining.toFixed(2)}% remaining)\n` +
          `\`${targetBar}\`\n` +
          `Stop Loss: ${position.maxLossPctUsed.toFixed(2)}% (${stopBuffer.toFixed(2)}% buffer remaining)\n` +
          `\`${stopBar}\``
      }
    },
    { type: "divider" },
    { type: "actions", elements: actionButtons },
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `Updated ${new Date().toLocaleString()} • Powered by TradeBot AI`
        }
      ]
    }
  ];

  try {
    const response = await slackClient.chat.postMessage({
      channel: postChannel,
      text: `TradeBot AI — position update for ${position.asset}`,
      attachments: [{ color: urgencyColor }],
      blocks
    });

    if (!response.ok) {
      console.error("Slack chat.postMessage failed:", response.error ?? "unknown_error");
      return null;
    }

    const messageTs = response.ts ?? null;
    const messageChannelId = response.channel ?? null;

    if (openedWithMemberIdOnly && messageChannelId && typeof messageChannelId === "string") {
      try {
        await prisma.user.update({
          where: { id: userId },
          data: { slackChannelId: messageChannelId }
        });
      } catch (persistErr) {
        console.error("Failed to persist Slack channel ID on user:", persistErr);
      }
    }

    if (messageTs) {
      await prisma.$executeRaw`
        UPDATE "Position"
        SET "slackMessageTs" = ${messageTs},
            "slackChannelId" = ${messageChannelId},
            "status" = ${result.decision === "HOLD" ? "open" : "pending_sell"},
            "pendingSellReason" = ${result.decision === "HOLD" ? null : result.decision},
            "lastMonitoredAt" = ${new Date()}
        WHERE "id" = ${position.id}
      `;

      console.log(`Slack message sent, channel ${messageChannelId} ts ${messageTs}`);
    }

    return messageTs;
  } catch (error) {
    console.error("Failed to send Slack notification:", error);
    return null;
  }
}

type BestOpportunityJson = {
  asset?: string;
  action?: string;
  fromAsset?: string | null;
  toAsset?: string | null;
  suggestedAmount?: number;
  fromAmount?: number;
  holdingPeriod?: string;
  expectedGain?: string;
  confidence?: number;
  reasoning?: string;
};

function slackEscapeMrkdwn(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function sendPortfolioNotification(userId: string, reportId: string): Promise<void> {
  try {
    if (!slackClient) {
      console.log("Slack not configured — skipping portfolio notification");
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { userStrategy: true }
    });

    if (!user) {
      console.log("No Slack configuration for user", userId);
      return;
    }

    const trimmedChannel = user.slackChannelId?.trim();
    const trimmedMember = user.slackUserId?.trim();
    if (!trimmedChannel && !trimmedMember) {
      console.log("No Slack configuration for user", userId);
      return;
    }

    const postChannel = trimmedChannel && trimmedChannel.length > 0 ? trimmedChannel : trimmedMember!;

    const report = await prisma.portfolioReport.findUnique({
      where: { id: reportId }
    });

    if (!report || report.userId !== userId) {
      console.log("Portfolio report not found for Slack notification", reportId);
      return;
    }

    if (report.bestOpportunity === null || report.bestOpportunity === undefined) {
      console.log("No best opportunity in report — skipping Slack notification");
      return;
    }

    const bo = report.bestOpportunity as unknown as BestOpportunityJson;
    const assetSymbol = String(bo.toAsset ?? bo.asset ?? "").trim().toUpperCase();
    const rawAction = String(bo.action ?? "BUY").trim().toUpperCase();
    const fromAssetRaw = bo.fromAsset != null && String(bo.fromAsset).trim().length > 0
      ? String(bo.fromAsset).trim().toUpperCase()
      : null;
    const normalizedActionLabel =
      rawAction === "SWAP" && (!fromAssetRaw || fromAssetRaw === "USDT" || fromAssetRaw === "USDC")
        ? "BUY"
        : rawAction === "SWAP"
          ? "SWAP"
          : rawAction || "BUY";

    const suggestedAmount = Number(bo.suggestedAmount ?? bo.fromAmount ?? 0);
    const holdingPeriod = String(bo.holdingPeriod ?? "—");
    const expectedGain = String(bo.expectedGain ?? "—");
    const confidence = Number.isFinite(Number(bo.confidence)) ? Number(bo.confidence) : 0;
    const reasoning = String(bo.reasoning ?? "").trim();
    const riskProfile = user.userStrategy?.riskProfile ?? "moderate";

    const confidenceAttachmentColor =
      confidence > 75 ? "good" : confidence >= 50 ? "warning" : "danger";

    const investQuoteLabel = fromAssetRaw && !["USDT", "USDC"].includes(fromAssetRaw)
      ? fromAssetRaw
      : fromAssetRaw === "USDC"
        ? "USDC"
        : "USDT";

    const placeOrderQuoteAsset =
      !fromAssetRaw || fromAssetRaw === "USDT" || fromAssetRaw === "USDC"
        ? fromAssetRaw === "USDC"
          ? "USDC"
          : "USDT"
        : fromAssetRaw;

    const placeOrderPayload = {
      userId,
      reportId,
      asset: assetSymbol,
      amount: suggestedAmount,
      quoteAsset: placeOrderQuoteAsset
    };

    const userName = user.name?.trim() || "there";
    const tsReadable = new Date().toLocaleString();

    const blocks: unknown[] = [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: "📊 Portfolio Analysis — New Opportunity Found"
        }
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `Hey *${slackEscapeMrkdwn(userName)}*! Your portfolio analysis is complete. Here is the best opportunity based on your current holdings.`
        }
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: `*Asset*\n*${slackEscapeMrkdwn(assetSymbol)}*` },
          { type: "mrkdwn", text: `*Action*\n*${slackEscapeMrkdwn(normalizedActionLabel)}*` },
          { type: "mrkdwn", text: `*Confidence*\n${confidence}%` },
          { type: "mrkdwn", text: `*Risk Profile*\n${slackEscapeMrkdwn(riskProfile)}` }
        ]
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Invest*\n${Number.isFinite(suggestedAmount) ? suggestedAmount : "—"} ${investQuoteLabel}`
          },
          { type: "mrkdwn", text: `*Hold For*\n${slackEscapeMrkdwn(holdingPeriod)}` },
          { type: "mrkdwn", text: `*Expected Gain*\n${slackEscapeMrkdwn(expectedGain)}` },
          { type: "mrkdwn", text: `*Exchange*\nBinance Testnet` }
        ]
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `🤖 *Why This Pick*\n_${slackEscapeMrkdwn(reasoning).replace(/\n/g, " ") || "—"}_`
        }
      },
      { type: "divider" },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            text: { type: "plain_text", text: "✅ Place Order" },
            style: "primary",
            action_id: "portfolio_place_order",
            value: JSON.stringify(placeOrderPayload)
          },
          {
            type: "button",
            text: { type: "plain_text", text: "View Dashboard" },
            action_id: "portfolio_view_report",
            value: reportId
          }
        ]
      },
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `🕐 ${tsReadable} • Powered by TradeBot AI`
          }
        ]
      }
    ];

    const response = await slackClient.chat.postMessage({
      channel: postChannel,
      text: `TradeBot AI — New portfolio opportunity found for ${assetSymbol}`,
      attachments: [{ color: confidenceAttachmentColor }],
      blocks: blocks as never
    });

    if (!response.ok) {
      console.error("Portfolio Slack notification failed:", response.error ?? "unknown_error");
      return;
    }

    const messageTs = response.ts ?? null;
    const messageChannelId = response.channel ?? null;
    if (messageTs && messageChannelId) {
      await prisma.portfolioReport.update({
        where: { id: reportId },
        data: {
          slackMessageTs: messageTs,
          slackChannelId: typeof messageChannelId === "string" ? messageChannelId : String(messageChannelId)
        }
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Portfolio Slack notification failed", message);
  }
}

function formatScannerPrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return "—";
  if (price >= 100) return price.toFixed(2);
  if (price >= 1) return price.toFixed(4);
  return price.toFixed(8);
}

export async function sendOpportunityNotification(
  userId: string,
  opportunity: OpportunityResult
): Promise<void> {
  try {
    if (!slackClient) {
      console.log("Slack not configured — skipping opportunity notification");
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, slackChannelId: true, slackUserId: true }
    });
    if (!user) {
      console.log("Opportunity notification: user not found", userId);
      return;
    }

    const trimmedChannel = user.slackChannelId?.trim();
    const trimmedMember = user.slackUserId?.trim();
    if (!trimmedChannel && !trimmedMember) {
      console.log("No Slack configuration for user", userId);
      return;
    }

    const postChannel =
      trimmedChannel && trimmedChannel.length > 0 ? trimmedChannel : trimmedMember!;

    const userName = user.name?.trim() || "there";
    const conf = opportunity.confidence;
    const confEmoji = conf > 75 ? "🟢" : "🟡";
    const tsReadable = new Date().toLocaleString();

    const payload = {
      userId,
      baseAsset: opportunity.baseAsset,
      quoteAsset: opportunity.quoteAsset,
      amount: opportunity.suggestedAmount,
      currentPrice: opportunity.currentPrice,
      confidence: opportunity.confidence,
      reasoning: opportunity.reasoning,
      holdingPeriod: opportunity.holdingPeriod,
      expectedGain: opportunity.expectedGain
    };

    const blocks: unknown[] = [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: "⚡ TradeBot AI — Trading Opportunity Detected"
        }
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `Hey *${slackEscapeMrkdwn(userName)}*! I found a high-confidence trading opportunity for you right now.`
        }
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Pair*\n*${slackEscapeMrkdwn(opportunity.baseAsset)}/${slackEscapeMrkdwn(opportunity.quoteAsset)}*`
          },
          {
            type: "mrkdwn",
            text: `*Confidence*\n${confEmoji} *${conf}%*`
          }
        ]
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Invest*\n${opportunity.suggestedAmount} ${slackEscapeMrkdwn(opportunity.quoteAsset)}`
          },
          { type: "mrkdwn", text: `*Hold For*\n${slackEscapeMrkdwn(opportunity.holdingPeriod)}` },
          {
            type: "mrkdwn",
            text: `*Expected Gain*\n${slackEscapeMrkdwn(opportunity.expectedGain)}`
          },
          {
            type: "mrkdwn",
            text: `*Current Price*\n${formatScannerPrice(opportunity.currentPrice)}`
          }
        ]
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `🤖 *Why this opportunity*\n${slackEscapeMrkdwn(opportunity.reasoning)}`
        }
      },
      { type: "divider" },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            text: { type: "plain_text", text: "Place Order" },
            style: "primary",
            action_id: "scanner_place_order",
            value: JSON.stringify(payload)
          },
          {
            type: "button",
            text: { type: "plain_text", text: "Skip" },
            action_id: "scanner_skip",
            value: userId
          }
        ]
      },
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `🕐 ${tsReadable} — This opportunity was validated and is ready to trade. Offer expires in 30 minutes.`
          }
        ]
      }
    ];

    const response = await slackClient.chat.postMessage({
      channel: postChannel,
      text: `TradeBot AI — Opportunity: ${opportunity.baseAsset}/${opportunity.quoteAsset}`,
      blocks: blocks as never
    });

    if (response.ok) {
      recordScannerSlackBase(userId, opportunity.baseAsset);
      console.log(`Opportunity Slack notification sent for user ${userId}`);
    } else {
      console.error("Opportunity Slack notification failed:", response.error ?? "unknown_error");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Opportunity Slack notification failed:", message);
  }
}

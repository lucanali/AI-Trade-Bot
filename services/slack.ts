import ccxt from "ccxt";
import type { MonitoringDecision, MonitoringResult } from "./monitor";
import type { Position, User } from "@prisma/client";
import { WebClient } from "@slack/web-api";
import { prisma } from "../lib/prisma";
import { decrypt } from "../lib/encryption";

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
  // Keep imports wired for upcoming execution flows that share this service.
  void ccxt;
  void decrypt;

  if (!slackClient) {
    console.warn(`Slack not configured skipping notification for position ${position.id}`);
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { slackUserId: true }
  });

  if (!user?.slackUserId) {
    console.warn(`No Slack user ID for user ${userId} skipping notification`);
    return null;
  }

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
      channel: user.slackUserId,
      text: `TradeBot AI — position update for ${position.asset}`,
      attachments: [{ color: urgencyColor }],
      blocks
    });

    const messageTs = response.ts ?? null;
    const messageChannelId = response.channel ?? null;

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

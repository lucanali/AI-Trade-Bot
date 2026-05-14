import { NextResponse } from "next/server";
import crypto from "crypto";
import ccxt from "ccxt";
import { prisma } from "../../../../lib/prisma";
import { decrypt } from "../../../../lib/encryption";
import { slackClient } from "../../../../services/slack";

type SlackInteractionPayload = {
  user?: { id?: string };
  channel?: { id?: string };
  actions?: Array<{ action_id?: string; value?: string }>;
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

  if (!actionId || !valueRaw) {
    return NextResponse.json({ error: "missing action details" }, { status: 400 });
  }

  let actionValue: ActionValue;
  try {
    actionValue = JSON.parse(valueRaw) as ActionValue;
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

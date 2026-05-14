import cron from "node-cron";
import ccxt from "ccxt";
import type { Position, User } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { decrypt } from "../lib/encryption";
import {
  analysePosition,
  type MonitoringResult
} from "./monitor";
import { generatePortfolioAnalysis } from "./portfolioAnalysis";
import { findBestOpportunity } from "./opportunityScanner";
import {
  sendAutoSellNotification,
  sendOpportunityNotification,
  sendPortfolioNotification,
  sendSlackNotification
} from "./slack";

/**
 * Parse a positive integer env var. Falls back to `fallback` if missing or invalid.
 */
function getEnvPositiveInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0 || !Number.isInteger(parsed)) {
    console.warn(
      `[scheduler] ${name}="${raw}" is not a positive integer — falling back to ${fallback}.`
    );
    return fallback;
  }
  return parsed;
}

/**
 * Parse a boolean env var. Accepts "true"/"false" (case-insensitive) and "1"/"0".
 * Falls back to `fallback` if missing or invalid.
 */
function getEnvBoolean(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const normalised = raw.trim().toLowerCase();
  if (normalised === "true" || normalised === "1") return true;
  if (normalised === "false" || normalised === "0") return false;
  console.warn(
    `[scheduler] ${name}="${raw}" is not a boolean — falling back to ${fallback}.`
  );
  return fallback;
}

// Position monitoring interval. Sub-hour values must divide 60 (e.g. 5, 10, 15, 20, 30);
// for hourly intervals use multiples of 60 (60 = 1h, 120 = 2h, 240 = 4h).
const MONITORING_INTERVAL_MINUTES = getEnvPositiveInt("MONITORING_INTERVAL_MINUTES", 10);
// When false, Slack only when shouldNotify; when true, every decision including Hold.
const NOTIFY_ON_HOLD = getEnvBoolean("NOTIFY_ON_HOLD", true);

// Opportunity scanner.
const OPPORTUNITY_SCAN_INTERVAL_MINUTES = getEnvPositiveInt(
  "OPPORTUNITY_SCAN_INTERVAL_MINUTES",
  15
);
const OPPORTUNITY_SCAN_ENABLED = getEnvBoolean("OPPORTUNITY_SCAN_ENABLED", true);

// Portfolio auto-report.
const PORTFOLIO_REPORT_INTERVAL_MINUTES = getEnvPositiveInt(
  "PORTFOLIO_REPORT_INTERVAL_MINUTES",
  20
);
const PORTFOLIO_REPORT_AUTO_ENABLED = getEnvBoolean("PORTFOLIO_REPORT_AUTO_ENABLED", true);

// Pending Slack sell confirmation — auto-sell if user does not respond (uses lastMonitoredAt as clock; set when Slack is sent).
const PENDING_SELL_TIMEOUT_MINUTES = getEnvPositiveInt("PENDING_SELL_TIMEOUT_MINUTES", 5);

const MONITORING_CRON =
  MONITORING_INTERVAL_MINUTES % 60 === 0 && MONITORING_INTERVAL_MINUTES >= 60
    ? `0 */${MONITORING_INTERVAL_MINUTES / 60} * * *`
    : `*/${MONITORING_INTERVAL_MINUTES} * * * *`;
const OPPORTUNITY_CRON =
  OPPORTUNITY_SCAN_INTERVAL_MINUTES % 60 === 0 && OPPORTUNITY_SCAN_INTERVAL_MINUTES >= 60
    ? `0 */${OPPORTUNITY_SCAN_INTERVAL_MINUTES / 60} * * *`
    : `*/${OPPORTUNITY_SCAN_INTERVAL_MINUTES} * * * *`;
const PORTFOLIO_REPORT_CRON =
  PORTFOLIO_REPORT_INTERVAL_MINUTES % 60 === 0 && PORTFOLIO_REPORT_INTERVAL_MINUTES >= 60
    ? `0 */${PORTFOLIO_REPORT_INTERVAL_MINUTES / 60} * * *`
    : `*/${PORTFOLIO_REPORT_INTERVAL_MINUTES} * * * *`;

type PositionWithUser = Position & { user: User };

type AutoSellReason = "STOP_LOSS" | "PROFIT_TARGET" | "CLAUDE_TIMEOUT";

async function executeAutoSell(
  position: PositionWithUser,
  reason: AutoSellReason,
  result: MonitoringResult
): Promise<{
  success: boolean;
  finalRevenue: number;
  profitLoss: number;
  profitLossPct: number;
  orderId: string;
}> {
  console.log(
    `Auto sell triggered for position ${position.id} asset ${position.asset} reason ${reason}`
  );

  try {
    const exchangeConnection = await prisma.exchangeConnection.findFirst({
      where: { userId: position.userId, isActive: true }
    });

    if (!exchangeConnection) {
      console.log(`No exchange connection for auto sell — position ${position.id}`);
      return { success: false, finalRevenue: 0, profitLoss: 0, profitLossPct: 0, orderId: "" };
    }

    const apiKey = decrypt(exchangeConnection.encryptedApiKey);
    const apiSecret = decrypt(exchangeConnection.encryptedApiSecret);
    const exchange = new ccxt.binance({
      apiKey,
      secret: apiSecret,
      enableRateLimit: true
    });
    exchange.setSandboxMode(exchangeConnection.isTestnet);

    await exchange.loadMarkets();
    if (!exchange.markets[position.symbol]) {
      console.log(`Market no longer available for auto sell — position ${position.id}`);
      return { success: false, finalRevenue: 0, profitLoss: 0, profitLossPct: 0, orderId: "" };
    }
    const market = exchange.market(position.symbol);
    if (market.active === false) {
      console.log(`Market no longer available for auto sell — position ${position.id}`);
      return { success: false, finalRevenue: 0, profitLoss: 0, profitLossPct: 0, orderId: "" };
    }

    const freshPosition = await prisma.position.findUnique({
      where: { id: position.id }
    });
    if (!freshPosition) {
      console.log(`Position status changed before auto sell could execute — skipping ${position.id}`);
      return { success: false, finalRevenue: 0, profitLoss: 0, profitLossPct: 0, orderId: "" };
    }
    if (reason === "CLAUDE_TIMEOUT") {
      if (freshPosition.status !== "pending_sell") {
        console.log(
          `Position status changed before auto sell could execute — skipping ${position.id}`
        );
        return { success: false, finalRevenue: 0, profitLoss: 0, profitLossPct: 0, orderId: "" };
      }
    } else if (freshPosition.status !== "open") {
      console.log(
        `Position status changed before auto sell could execute — skipping ${position.id}`
      );
      return { success: false, finalRevenue: 0, profitLoss: 0, profitLossPct: 0, orderId: "" };
    }

    let ticker: { last?: number };
    try {
      ticker = await exchange.fetchTicker(position.symbol);
    } catch {
      console.log(
        "Condition no longer met at execution time — skipping auto sell to prevent false trigger"
      );
      return { success: false, finalRevenue: 0, profitLoss: 0, profitLossPct: 0, orderId: "" };
    }
    const execPrice = Number(ticker.last ?? 0);
    if (!Number.isFinite(execPrice) || execPrice <= 0) {
      console.log(
        "Condition no longer met at execution time — skipping auto sell to prevent false trigger"
      );
      return { success: false, finalRevenue: 0, profitLoss: 0, profitLossPct: 0, orderId: "" };
    }

    const maxLossPct = Number(freshPosition.maxLossPctUsed);
    const profitTargetPct = Number(freshPosition.profitTargetPctUsed);
    const currentValue = execPrice * freshPosition.quantity;
    const currentProfitLoss = currentValue - freshPosition.amountSpent;
    const currentProfitLossPct =
      freshPosition.amountSpent > 0 ? (currentProfitLoss / freshPosition.amountSpent) * 100 : 0;

    if (reason === "STOP_LOSS") {
      if (currentProfitLossPct > -maxLossPct) {
        console.log(
          "Condition no longer met at execution time — skipping auto sell to prevent false trigger"
        );
        return { success: false, finalRevenue: 0, profitLoss: 0, profitLossPct: 0, orderId: "" };
      }
    } else if (reason === "PROFIT_TARGET") {
      if (currentProfitLossPct < profitTargetPct) {
        console.log(
          "Condition no longer met at execution time — skipping auto sell to prevent false trigger"
        );
        return { success: false, finalRevenue: 0, profitLoss: 0, profitLossPct: 0, orderId: "" };
      }
    }

    const qty = freshPosition.quantity;
    if (!(qty > 0)) {
      console.log(`Quantity too small for auto sell ${qty}`);
      return { success: false, finalRevenue: 0, profitLoss: 0, profitLossPct: 0, orderId: "" };
    }
    const minQty = market.limits?.amount?.min;
    if (typeof minQty === "number" && minQty > 0 && qty < minQty) {
      console.log(`Quantity too small for auto sell ${qty}`);
      return { success: false, finalRevenue: 0, profitLoss: 0, profitLossPct: 0, orderId: "" };
    }

    const rawOrder = await exchange.createOrder(
      freshPosition.symbol,
      "market",
      "sell",
      freshPosition.quantity
    );
    const order = rawOrder as {
      id?: string | number;
      cost?: number;
      average?: number;
      filled?: number;
    };

    const finalRevenue = Number(order.cost ?? 0);
    const profitLoss = finalRevenue - freshPosition.amountSpent;
    const profitLossPct =
      freshPosition.amountSpent > 0 ? (profitLoss / freshPosition.amountSpent) * 100 : 0;
    const exitPrice = Number(order.average ?? 0);
    const filledQty = Number(order.filled ?? freshPosition.quantity);
    const reasoning =
      reason === "CLAUDE_TIMEOUT"
        ? `Auto sell executed — no user response within ${PENDING_SELL_TIMEOUT_MINUTES} minutes of Claude sell recommendation.`
        : `Auto sell executed — ${reason} — ${result.reasoning}`;

    await prisma.trade.create({
      data: {
        userId: freshPosition.userId,
        positionId: freshPosition.id,
        action: "SELL",
        asset: freshPosition.asset,
        symbol: freshPosition.symbol,
        amountUsdt: finalRevenue,
        price: exitPrice,
        quantity: filledQty,
        orderId: String(order.id ?? "N/A"),
        reasoning,
        confidence: 100
      }
    });

    await prisma.position.update({
      where: { id: freshPosition.id },
      data: {
        isOpen: false,
        status: "closed",
        closedAt: new Date()
      }
    });

    console.log(
      `Auto sell completed for position ${freshPosition.id} ${finalRevenue} USDT received ${profitLossPct.toFixed(2)} percent`
    );

    await sendAutoSellNotification(
      position,
      reason,
      finalRevenue,
      profitLoss,
      profitLossPct,
      exitPrice,
      reason === "CLAUDE_TIMEOUT" ? PENDING_SELL_TIMEOUT_MINUTES : undefined
    );

    result.autoSellExecuted = true;

    return {
      success: true,
      finalRevenue,
      profitLoss,
      profitLossPct,
      orderId: String(order.id ?? "N/A")
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`Auto sell failed for position ${position.id}: ${msg}`);
    try {
      await prisma.position.updateMany({
        where: { id: position.id },
        data:
          reason === "CLAUDE_TIMEOUT"
            ? { status: "pending_sell", isOpen: true }
            : { status: "open", isOpen: true }
      });
    } catch (resetErr) {
      console.error(`Failed to reset position ${position.id} after auto sell error:`, resetErr);
    }
    return { success: false, finalRevenue: 0, profitLoss: 0, profitLossPct: 0, orderId: "" };
  }
}

/** Position has no updatedAt; lastMonitoredAt is set when the pending_sell Slack message is sent. */
async function checkPendingSellTimeouts(): Promise<void> {
  const cutoff = new Date(Date.now() - PENDING_SELL_TIMEOUT_MINUTES * 60 * 1000);

  const timedOutPositions = await prisma.position.findMany({
    where: {
      status: "pending_sell",
      pendingSellReason: "SELL_CLAUDE_RECOMMENDATION",
      lastMonitoredAt: { not: null, lt: cutoff }
    },
    include: { user: true }
  });

  if (timedOutPositions.length === 0) {
    console.log("No pending_sell timeouts found");
    return;
  }

  const timeoutMockResult: MonitoringResult = {
    decision: "SELL_CLAUDE_RECOMMENDATION",
    confidence: 100,
    reasoning: `Auto-sold after no user response within ${PENDING_SELL_TIMEOUT_MINUTES} minutes`,
    currentPrice: 0,
    currentProfitLoss: 0,
    currentProfitLossPct: 0,
    distanceToTarget: 0,
    distanceToStopLoss: 0,
    urgency: "high",
    shouldNotify: true
  };

  for (let i = 0; i < timedOutPositions.length; i++) {
    const position = timedOutPositions[i] as PositionWithUser;
    console.log(
      `TIMEOUT — position ${position.id} ${position.asset} pending for more than ${PENDING_SELL_TIMEOUT_MINUTES} minutes — auto selling.`
    );
    await executeAutoSell(position, "CLAUDE_TIMEOUT", timeoutMockResult);
    if (i < timedOutPositions.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

export async function startMonitoringScheduler(): Promise<void> {
  console.log("[scheduler] Active configuration:", {
    MONITORING_INTERVAL_MINUTES,
    MONITORING_CRON,
    NOTIFY_ON_HOLD,
    OPPORTUNITY_SCAN_INTERVAL_MINUTES,
    OPPORTUNITY_CRON,
    OPPORTUNITY_SCAN_ENABLED,
    PORTFOLIO_REPORT_INTERVAL_MINUTES,
    PORTFOLIO_REPORT_CRON,
    PORTFOLIO_REPORT_AUTO_ENABLED
  });

  cron.schedule(MONITORING_CRON, async () => {
    await runMonitoringCycle();
  });

  if (OPPORTUNITY_SCAN_ENABLED) {
    cron.schedule(OPPORTUNITY_CRON, async () => {
      await runOpportunityScanCycle();
    });
    console.log(
      `[scheduler] Opportunity scanner — every ${OPPORTUNITY_SCAN_INTERVAL_MINUTES} min, cron "${OPPORTUNITY_CRON}"`
    );
  }

  if (PORTFOLIO_REPORT_AUTO_ENABLED) {
    cron.schedule(PORTFOLIO_REPORT_CRON, async () => {
      await runPortfolioReportCycle();
    });
    console.log(
      `[scheduler] Portfolio auto-report — every ${PORTFOLIO_REPORT_INTERVAL_MINUTES} min, cron "${PORTFOLIO_REPORT_CRON}"`
    );
  }
}

export async function runPortfolioReportCycle(onlyUserId?: string): Promise<void> {
  const started = new Date();
  console.log(`Portfolio report auto-cycle started at ${started.toLocaleString()}`);

  const users = await prisma.user.findMany({
    where: {
      isOnboarded: true,
      ...(onlyUserId ? { id: onlyUserId } : {}),
      exchangeConnection: { is: { isActive: true } }
    },
    select: { id: true }
  });

  let successCount = 0;
  let failCount = 0;

  for (const u of users) {
    try {
      const result = await generatePortfolioAnalysis(u.id);
      successCount += 1;
      sendPortfolioNotification(u.id, result.reportId).catch((err) =>
        console.error("Portfolio Slack notification error:", err)
      );
    } catch (error) {
      failCount += 1;
      console.error(`Portfolio auto-report failed for user ${u.id}:`, error);
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  console.log(
    `Portfolio report auto-cycle completed. Users: ${users.length}, succeeded: ${successCount}, failed: ${failCount}`
  );
}

export async function runOpportunityScanCycle(onlyUserId?: string): Promise<void> {
  const started = new Date();
  console.log(`Opportunity scan cycle started at ${started.toLocaleString()}`);

  const users = await prisma.user.findMany({
    where: {
      isOnboarded: true,
      ...(onlyUserId ? { id: onlyUserId } : {}),
      exchangeConnection: { is: { isActive: true } }
    },
    select: { id: true, slackChannelId: true, slackUserId: true }
  });

  const eligible = users.filter((u) => Boolean(u.slackChannelId?.trim() || u.slackUserId?.trim()));

  let notifications = 0;

  for (const u of eligible) {
    try {
      const opportunity = await findBestOpportunity(u.id);
      if (!opportunity) {
        console.log(`No opportunity found for user ${u.id}`);
      } else {
        await sendOpportunityNotification(u.id, opportunity);
        notifications += 1;
      }
    } catch (error) {
      console.error(`Opportunity scan failed for user ${u.id}:`, error);
    }

    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  console.log(
    `Opportunity scan cycle completed. Processed ${eligible.length} users, sent ${notifications} notifications.`
  );
}

export async function runMonitoringCycle(): Promise<void> {
  console.log("Checking for pending_sell timeouts.");
  await checkPendingSellTimeouts();

  const cycleStart = new Date();
  console.log(`Monitoring cycle started at ${cycleStart.toLocaleString()}`);

  const openPositions = await prisma.position.findMany({
    where: { status: "open" },
    include: { user: true }
  });

  console.log(`Found ${openPositions.length} open positions to monitor`);

  if (openPositions.length === 0) {
    console.log("No open positions to monitor");
    return;
  }

  let analysedCount = 0;
  let notificationCount = 0;

  for (const position of openPositions as PositionWithUser[]) {
    console.log(`Analysing position ${position.id} ${position.symbol}`);

    try {
      const result = await analysePosition(position.id, position.userId);
      analysedCount += 1;

      console.log(
        `Position ${position.id} ${result.decision} ${result.confidence}% ${result.shouldNotify}`
      );

      const shouldSendNotification = NOTIFY_ON_HOLD ? true : result.shouldNotify;
      if (shouldSendNotification) {
        await sendMonitoringNotification(position, result);
        notificationCount += 1;

        if (result.autoSellExecuted) {
          const r = result.decision === "SELL_STOP_LOSS" ? "STOP_LOSS" : "PROFIT_TARGET";
          console.log(
            `AUTO SELL ${position.id} ${position.asset} ${r} executed automatically`
          );
        } else if (result.decision === "SELL_CLAUDE_RECOMMENDATION") {
          console.log(
            `SELL RECOMMENDATION ${position.id} ${position.asset} sent to Slack for confirmation`
          );
        } else if (result.decision === "HOLD") {
          console.log(`HOLD ${position.id} ${position.asset} no action needed`);
        }
      }
    } catch (error) {
      console.error(`Failed to analyse position ${position.id}:`, error);
    }

    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  const cycleEnd = new Date();
  console.log(`Monitoring cycle completed at ${cycleEnd.toLocaleString()}`);
  console.log(
    `Analysed ${analysedCount} positions and triggered ${notificationCount} notifications`
  );
}

async function sendMonitoringNotification(
  position: PositionWithUser,
  result: MonitoringResult
): Promise<void> {
  console.log("========================================");
  console.log("NOTIFICATION TRIGGERED");
  console.log("========================================");
  console.log(`User: ${position.userId}`);
  console.log(`Asset: ${position.asset}`);
  console.log(`Symbol: ${position.symbol}`);
  console.log(`Decision: ${result.decision}`);
  console.log(`Confidence: ${result.confidence}%`);
  console.log(`Urgency: ${result.urgency}`);
  console.log(`Current P&L: ${result.currentProfitLossPct.toFixed(2)}%`);
  console.log(`Current Price: ${result.currentPrice}`);
  console.log(`Reasoning: ${result.reasoning}`);
  console.log(
    `Should have sent Slack to: ${position.user.slackUserId ?? "NO SLACK ID CONFIGURED"}`
  );
  console.log("========================================");

  try {
    if (result.decision === "SELL_STOP_LOSS") {
      await executeAutoSell(position, "STOP_LOSS", result);
      return;
    }
    if (result.decision === "SELL_TAKE_PROFIT") {
      await executeAutoSell(position, "PROFIT_TARGET", result);
      return;
    }

    if (
      result.decision === "SELL_CLAUDE_RECOMMENDATION" ||
      result.decision === "SWITCH" ||
      result.decision === "HOLD"
    ) {
      await sendSlackNotification(position, result, position.userId);
    }
  } catch (error) {
    console.error(`Failed to send monitoring notification for position ${position.id}:`, error);
  }
}

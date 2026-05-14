import cron from "node-cron";
import type { Position, User } from "@prisma/client";
import { prisma } from "../lib/prisma";
import {
  analysePosition,
  type MonitoringResult
} from "./monitor";
import { generatePortfolioAnalysis } from "./portfolioAnalysis";
import { findBestOpportunity } from "./opportunityScanner";
import {
  sendOpportunityNotification,
  sendPortfolioNotification,
  sendSlackNotification
} from "./slack";

// Position monitoring interval (cron uses minute field; must divide 60 for */N form).
const MONITORING_INTERVAL_MINUTES = 30;
// When false, Slack only when shouldNotify; when true, every decision including Hold.
const NOTIFY_ON_HOLD = false;

// Opportunity scanner — 60 minutes → hourly at :00 (`0 * * * *`).
const OPPORTUNITY_SCAN_INTERVAL_MINUTES = 60;
const OPPORTUNITY_SCAN_ENABLED = true;

// Portfolio auto-report — 360 minutes → every 6 hours at :00 (`0 */6 * * *`).
const PORTFOLIO_REPORT_INTERVAL_MINUTES = 360;
const PORTFOLIO_REPORT_AUTO_ENABLED = true;

const MONITORING_CRON = `*/${MONITORING_INTERVAL_MINUTES} * * * *`;
const OPPORTUNITY_CRON =
  OPPORTUNITY_SCAN_INTERVAL_MINUTES % 60 === 0 && OPPORTUNITY_SCAN_INTERVAL_MINUTES >= 60
    ? `0 */${OPPORTUNITY_SCAN_INTERVAL_MINUTES / 60} * * *`
    : `*/${OPPORTUNITY_SCAN_INTERVAL_MINUTES} * * * *`;
const PORTFOLIO_REPORT_CRON =
  PORTFOLIO_REPORT_INTERVAL_MINUTES % 60 === 0 && PORTFOLIO_REPORT_INTERVAL_MINUTES >= 60
    ? `0 */${PORTFOLIO_REPORT_INTERVAL_MINUTES / 60} * * *`
    : `*/${PORTFOLIO_REPORT_INTERVAL_MINUTES} * * * *`;

type PositionWithUser = Position & { user: User };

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

  await runMonitoringCycle();

  if (OPPORTUNITY_SCAN_ENABLED) {
    cron.schedule(OPPORTUNITY_CRON, async () => {
      await runOpportunityScanCycle();
    });
    setTimeout(() => {
      void runOpportunityScanCycle();
    }, 60_000);
    console.log(
      `[scheduler] Opportunity scanner — every ${OPPORTUNITY_SCAN_INTERVAL_MINUTES} min, cron "${OPPORTUNITY_CRON}" (first run after 60s)`
    );
  }

  if (PORTFOLIO_REPORT_AUTO_ENABLED) {
    cron.schedule(PORTFOLIO_REPORT_CRON, async () => {
      await runPortfolioReportCycle();
    });
    setTimeout(() => {
      void runPortfolioReportCycle();
    }, 90_000);
    console.log(
      `[scheduler] Portfolio auto-report — every ${PORTFOLIO_REPORT_INTERVAL_MINUTES} min, cron "${PORTFOLIO_REPORT_CRON}" (first run after 90s)`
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
    await sendSlackNotification(position, result, position.userId);
  } catch (error) {
    console.error(`Failed to send Slack notification for position ${position.id}:`, error);
  }
}

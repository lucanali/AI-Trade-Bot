import cron from "node-cron";
import type { Position, User } from "@prisma/client";
import { prisma } from "../lib/prisma";
import {
  analysePosition,
  type MonitoringResult
} from "./monitor";
import { sendSlackNotification } from "./slack";

// Testing interval in minutes; change to 30 for production.
const MONITORING_INTERVAL_MINUTES = 3;
// Testing mode sends notifications for every decision; change to false for production.
const NOTIFY_ON_HOLD = true;

type PositionWithUser = Position & { user: User };

export async function startMonitoringScheduler(): Promise<void> {
  // Cron format: "*/N * * * *" means run every N minutes.
  const cronExpression = `*/${MONITORING_INTERVAL_MINUTES} * * * *`;

  cron.schedule(cronExpression, async () => {
    await runMonitoringCycle();
  });

  console.log(
    `Monitoring scheduler started — running every ${MONITORING_INTERVAL_MINUTES} minutes`
  );

  await runMonitoringCycle();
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

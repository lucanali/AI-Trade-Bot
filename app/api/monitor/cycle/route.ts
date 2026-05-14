import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "../../../../lib/auth";
import { runMonitoringCycle } from "../../../../services/scheduler";

export async function POST(request: Request) {
  let userId: string;

  try {
    userId = getAuthenticatedUserId(request);
  } catch {
    return NextResponse.json({ error: "authentication required" }, { status: 401 });
  }

  console.log(`Manual monitoring cycle triggered by user ${userId}`);
  await runMonitoringCycle();

  return NextResponse.json({
    success: true,
    message: "Manual monitoring cycle triggered — check server console for results."
  });
}

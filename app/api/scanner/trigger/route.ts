import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "../../../../lib/auth";
import { runOpportunityScanCycle } from "../../../../services/scheduler";

export async function POST(request: Request) {
  try {
    try {
      void getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ error: "authentication required" }, { status: 401 });
    }

    await runOpportunityScanCycle();

    return NextResponse.json({
      success: true,
      message: "Opportunity scan triggered — check Slack for results."
    });
  } catch (error) {
    console.error("POST /api/scanner/trigger error:", error);
    return NextResponse.json({ error: "something went wrong" }, { status: 500 });
  }
}

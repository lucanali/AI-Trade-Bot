import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "../../../../lib/auth";
import { analysePosition } from "../../../../services/monitor";

export async function POST(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ error: "authentication required" }, { status: 401 });
    }

    const body = (await request.json()) as { positionId?: string };
    const positionId = body.positionId?.trim();
    if (!positionId) {
      return NextResponse.json({ error: "positionId is required" }, { status: 400 });
    }

    console.log("Starting monitoring analysis for position", positionId);
    const result = await analysePosition(positionId, userId);
    console.log(
      "Monitoring result for position",
      positionId,
      result.decision,
      result.confidence
    );

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Monitor test route error:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}


import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "../../../../lib/auth";
import { prisma } from "../../../../lib/prisma";
import { sendPortfolioNotification } from "../../../../services/slack";

export async function POST(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ error: "authentication required" }, { status: 401 });
    }

    const report = await prisma.portfolioReport.findFirst({
      where: { userId, status: "active" },
      orderBy: { generatedAt: "desc" }
    });

    if (!report) {
      return NextResponse.json(
        { error: "no active report found — generate a new report first" },
        { status: 404 }
      );
    }

    await sendPortfolioNotification(userId, report.id);

    return NextResponse.json({
      success: true,
      message: "Sent to Slack — check your direct messages."
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("POST /api/portfolio/notify error:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

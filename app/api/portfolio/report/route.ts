import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "../../../../lib/auth";
import { initScheduler } from "../../../../lib/schedulerInit";
import { prisma } from "../../../../lib/prisma";

// Start background crons (monitoring, opportunity scan, portfolio auto-report) when users use Portfolio.
initScheduler();

export async function GET(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ error: "authentication required" }, { status: 401 });
    }

    const report = await prisma.portfolioReport.findFirst({
      where: {
        userId,
        status: "active"
      },
      orderBy: {
        generatedAt: "desc"
      }
    });

    if (!report) {
      return NextResponse.json(
        {
          report: null,
          message: "no active report found — generate one to get started"
        },
        { status: 200 }
      );
    }

    return NextResponse.json({ report }, { status: 200 });
  } catch (error) {
    console.error("GET /api/portfolio/report error:", error);
    return NextResponse.json({ error: "something went wrong" }, { status: 500 });
  }
}

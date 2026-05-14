import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "../../../../lib/auth";
import { generatePortfolioAnalysis } from "../../../../services/portfolioAnalysis";
import { sendPortfolioNotification } from "../../../../services/slack";

export async function POST(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ error: "authentication required" }, { status: 401 });
    }

    console.log("Portfolio analysis started for user", userId);

    try {
      const result = await generatePortfolioAnalysis(userId);
      console.log(
        "Portfolio report generated — sending Slack notification for user",
        userId
      );
      sendPortfolioNotification(userId, result.reportId).catch((err) =>
        console.error("Portfolio Slack notification error:", err)
      );
      if (!result.bestOpportunity) {
        return NextResponse.json(
          {
            ...result,
            message:
              "No strong opportunity found in your current holdings right now. Check back later or add more liquid assets to your portfolio."
          },
          { status: 200 }
        );
      }
      console.log("Portfolio analysis completed — best opportunity is", result.bestOpportunity.asset);
      return NextResponse.json(result, { status: 200 });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      return NextResponse.json({ error: message }, { status: 500 });
    }
  } catch (error) {
    console.error("POST /api/portfolio/analyse error:", error);
    return NextResponse.json({ error: "something went wrong" }, { status: 500 });
  }
}

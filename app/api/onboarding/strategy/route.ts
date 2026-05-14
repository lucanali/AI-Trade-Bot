import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/prisma";
import { getAuthenticatedUserId } from "../../../../lib/auth";

type StrategyUpdateBody = {
  riskProfile?: string;
  maxLossPct?: number;
  profitTargetPct?: number;
  timeHorizon?: string;
  excludedAssets?: string[];
  maxPerTrade?: number;
  stopLossFloor?: number;
};

const ALLOWED_RISK_PROFILES = new Set(["conservative", "moderate", "aggressive"]);
const ALLOWED_TIME_HORIZONS = new Set(["today", "few_days", "one_week", "one_month"]);

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export async function POST(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ message: "authentication required." }, { status: 401 });
    }

    const body = (await request.json()) as StrategyUpdateBody;
    const updates: Record<string, unknown> = {};

    if (body.riskProfile !== undefined) {
      if (!ALLOWED_RISK_PROFILES.has(body.riskProfile)) {
        return NextResponse.json(
          { message: "riskProfile must be one of conservative, moderate, or aggressive." },
          { status: 400 }
        );
      }
      updates.riskProfile = body.riskProfile;
    }

    if (body.maxLossPct !== undefined) {
      if (!isNumber(body.maxLossPct) || body.maxLossPct < 1 || body.maxLossPct > 100) {
        return NextResponse.json(
          { message: "maxLossPct must be a number between 1 and 100." },
          { status: 400 }
        );
      }
      updates.maxLossPct = body.maxLossPct;
    }

    if (body.profitTargetPct !== undefined) {
      if (!isNumber(body.profitTargetPct) || body.profitTargetPct < 1 || body.profitTargetPct > 500) {
        return NextResponse.json(
          { message: "profitTargetPct must be a number between 1 and 500." },
          { status: 400 }
        );
      }
      updates.profitTargetPct = body.profitTargetPct;
    }

    if (body.timeHorizon !== undefined) {
      if (!ALLOWED_TIME_HORIZONS.has(body.timeHorizon)) {
        return NextResponse.json(
          { message: "timeHorizon must be one of today, few_days, one_week, or one_month." },
          { status: 400 }
        );
      }
      updates.timeHorizon = body.timeHorizon;
    }

    if (body.excludedAssets !== undefined) {
      if (
        !Array.isArray(body.excludedAssets) ||
        !body.excludedAssets.every((asset) => typeof asset === "string")
      ) {
        return NextResponse.json(
          { message: "excludedAssets must be an array of strings." },
          { status: 400 }
        );
      }
      updates.excludedAssets = body.excludedAssets;
    }

    if (body.maxPerTrade !== undefined) {
      if (!isNumber(body.maxPerTrade) || body.maxPerTrade <= 0) {
        return NextResponse.json(
          { message: "maxPerTrade must be a number greater than 0." },
          { status: 400 }
        );
      }
      updates.maxPerTrade = body.maxPerTrade;
    }

    if (body.stopLossFloor !== undefined) {
      if (!isNumber(body.stopLossFloor) || body.stopLossFloor < 0) {
        return NextResponse.json(
          { message: "stopLossFloor must be a number greater than or equal to 0." },
          { status: 400 }
        );
      }
      updates.stopLossFloor = body.stopLossFloor;
    }

    const strategy = await prisma.userStrategy.upsert({
      where: { userId },
      update: updates,
      create: {
        userId,
        riskProfile: typeof updates.riskProfile === "string" ? updates.riskProfile : "moderate",
        maxLossPct: typeof updates.maxLossPct === "number" ? updates.maxLossPct : 15,
        profitTargetPct:
          typeof updates.profitTargetPct === "number" ? updates.profitTargetPct : 20,
        timeHorizon: typeof updates.timeHorizon === "string" ? updates.timeHorizon : "few_days",
        excludedAssets: Array.isArray(updates.excludedAssets) ? updates.excludedAssets : [],
        maxPerTrade: typeof updates.maxPerTrade === "number" ? updates.maxPerTrade : 100,
        stopLossFloor: typeof updates.stopLossFloor === "number" ? updates.stopLossFloor : 0,
      },
    });

    await prisma.user.update({
      where: { id: userId },
      data: { isOnboarded: true }
    });

    return NextResponse.json({ success: true, strategy }, { status: 200 });
  } catch (error) {
    console.error("Onboarding strategy POST API error:", error);
    return NextResponse.json(
      { message: "something went wrong please try again." },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ message: "authentication required." }, { status: 401 });
    }

    const strategy = await prisma.userStrategy.findUnique({
      where: { userId },
    });

    if (!strategy) {
      return NextResponse.json({ message: "no strategy found for this user." }, { status: 404 });
    }

    return NextResponse.json({ strategy }, { status: 200 });
  } catch (error) {
    console.error("Onboarding strategy GET API error:", error);
    return NextResponse.json(
      { message: "something went wrong please try again." },
      { status: 500 }
    );
  }
}

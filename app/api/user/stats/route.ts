import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/prisma";
import { getAuthenticatedUserId } from "../../../../lib/auth";

export async function GET(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ error: "authentication required" }, { status: 401 });
    }

    const buyTrades = await prisma.trade.findMany({
      where: {
        userId,
        action: "BUY"
      },
      select: {
        asset: true,
        amountUsdt: true,
        executedAt: true
      },
      orderBy: {
        executedAt: "asc"
      }
    });

    const [openPositions, closedPositions] = await Promise.all([
      prisma.position.count({
        where: { userId, isOpen: true }
      }),
      prisma.position.count({
        where: { userId, isOpen: false }
      })
    ]);

    const totalTrades = buyTrades.length;
    const totalAmountInvested = buyTrades.reduce((sum, trade) => sum + trade.amountUsdt, 0);
    const firstTradeAt = buyTrades[0]?.executedAt ?? null;

    const assetFrequency = buyTrades.reduce<Record<string, number>>((acc, trade) => {
      acc[trade.asset] = (acc[trade.asset] ?? 0) + 1;
      return acc;
    }, {});
    const mostTradedAsset =
      Object.entries(assetFrequency).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    return NextResponse.json({
      stats: {
        totalTrades,
        totalAmountInvested,
        openPositions,
        closedPositions,
        mostTradedAsset,
        firstTradeAt
      }
    });
  } catch (error) {
    console.error("User stats API error:", error);
    return NextResponse.json({ error: "something went wrong please try again." }, { status: 500 });
  }
}

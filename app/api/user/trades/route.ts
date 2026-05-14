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

    const url = new URL(request.url);
    const limit = Math.max(1, Number(url.searchParams.get("limit") ?? 20));
    const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
    const skip = (page - 1) * limit;

    const [trades, totalCount] = await Promise.all([
      prisma.trade.findMany({
        where: { userId },
        orderBy: { executedAt: "desc" },
        skip,
        take: limit,
        include: {
          position: {
            select: {
              entryPrice: true,
              isOpen: true
            }
          }
        }
      }),
      prisma.trade.count({
        where: { userId }
      })
    ]);

    const totalPages = Math.max(1, Math.ceil(totalCount / limit));

    return NextResponse.json({
      trades: trades.map((trade) => ({
        id: trade.id,
        action: trade.action,
        asset: trade.asset,
        symbol: trade.symbol,
        amountUsdt: trade.amountUsdt,
        price: trade.price,
        quantity: trade.quantity,
        orderId: trade.orderId,
        reasoning: trade.reasoning,
        confidence: trade.confidence,
        executedAt: trade.executedAt,
        position: trade.position
          ? {
              entryPrice: trade.position.entryPrice,
              isOpen: trade.position.isOpen
            }
          : null
      })),
      totalCount,
      currentPage: page,
      totalPages
    });
  } catch (error) {
    console.error("User trades API error:", error);
    return NextResponse.json({ error: "something went wrong please try again." }, { status: 500 });
  }
}

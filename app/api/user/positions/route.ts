import { NextResponse } from "next/server";
import ccxt from "ccxt";
import { prisma } from "../../../../lib/prisma";
import { getAuthenticatedUserId } from "../../../../lib/auth";
import { decrypt } from "../../../../lib/encryption";

type PriceSnapshot = {
  currentPrice: number | null;
  currentValue: number | null;
  profitLoss: number | null;
  profitLossPct: number | null;
  distanceToStopLoss: number | null;
  distanceToTarget: number | null;
};

function computeDerivedFields(params: {
  entryPrice: number;
  amountSpent: number;
  quantity: number;
  maxLossPctUsed: number;
  profitTargetPctUsed: number;
  currentPrice: number | null;
}): PriceSnapshot {
  if (!params.currentPrice || params.currentPrice <= 0) {
    return {
      currentPrice: null,
      currentValue: null,
      profitLoss: null,
      profitLossPct: null,
      distanceToStopLoss: null,
      distanceToTarget: null
    };
  }

  const currentValue = params.quantity * params.currentPrice;
  const profitLoss = currentValue - params.amountSpent;
  const profitLossPct = params.amountSpent > 0 ? (profitLoss / params.amountSpent) * 100 : null;

  const stopLossPrice = params.entryPrice * (1 - params.maxLossPctUsed / 100);
  const targetPrice = params.entryPrice * (1 + params.profitTargetPctUsed / 100);

  const distanceToStopLoss =
    params.currentPrice > 0 ? ((params.currentPrice - stopLossPrice) / params.currentPrice) * 100 : null;
  const distanceToTarget =
    params.currentPrice > 0 ? ((targetPrice - params.currentPrice) / params.currentPrice) * 100 : null;

  return {
    currentPrice: params.currentPrice,
    currentValue,
    profitLoss,
    profitLossPct,
    distanceToStopLoss,
    distanceToTarget
  };
}

export async function GET(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ error: "authentication required" }, { status: 401 });
    }

    const [positions, exchangeConnection] = await Promise.all([
      prisma.position.findMany({
        where: {
          userId,
          isOpen: true
        },
        orderBy: {
          openedAt: "desc"
        },
        include: {
          trades: true
        }
      }),
      prisma.exchangeConnection.findFirst({
        where: {
          userId,
          isActive: true
        }
      })
    ]);

    if (!exchangeConnection) {
      return NextResponse.json({ error: "exchange not connected" }, { status: 400 });
    }

    const apiKey = decrypt(exchangeConnection.encryptedApiKey);
    const apiSecret = decrypt(exchangeConnection.encryptedApiSecret);
    const exchange = new ccxt.binance({
      apiKey,
      secret: apiSecret,
      enableRateLimit: true
    });
    exchange.setSandboxMode(exchangeConnection.isTestnet);

    const positionsWithLive = await Promise.all(
      positions.map(async (position) => {
        let currentPrice: number | null = null;
        try {
          const ticker = (await exchange.fetchTicker(position.symbol)) as { last?: number };
          if (Number.isFinite(ticker.last)) {
            currentPrice = Number(ticker.last);
          }
        } catch {
          currentPrice = null;
        }

        const derived = computeDerivedFields({
          entryPrice: position.entryPrice,
          amountSpent: position.amountSpent,
          quantity: position.quantity,
          maxLossPctUsed: position.maxLossPctUsed,
          profitTargetPctUsed: position.profitTargetPctUsed,
          currentPrice
        });

        return {
          id: position.id,
          asset: position.asset,
          symbol: position.symbol,
          entryPrice: position.entryPrice,
          quantity: position.quantity,
          amountSpent: position.amountSpent,
          quoteAsset: position.quoteAsset,
          riskProfileUsed: position.riskProfileUsed,
          maxLossPctUsed: position.maxLossPctUsed,
          profitTargetPctUsed: position.profitTargetPctUsed,
          timeHorizonUsed: position.timeHorizonUsed,
          openedAt: position.openedAt,
          currentPrice: derived.currentPrice,
          currentValue: derived.currentValue,
          profitLoss: derived.profitLoss,
          profitLossPct: derived.profitLossPct,
          distanceToStopLoss: derived.distanceToStopLoss,
          distanceToTarget: derived.distanceToTarget
        };
      })
    );

    return NextResponse.json({
      positions: positionsWithLive
    });
  } catch (error) {
    console.error("User open positions API error:", error);
    return NextResponse.json({ error: "something went wrong please try again." }, { status: 500 });
  }
}

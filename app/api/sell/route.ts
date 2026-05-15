import { NextResponse } from "next/server";
import { prisma } from "../../../lib/prisma";
import { getAuthenticatedUserId } from "../../../lib/auth";
import { decrypt } from "../../../lib/encryption";
import { createBinanceExchange } from "../../../services/binance";
import {
  claimPositionForSell,
  recordSellAndClosePosition,
  releaseSellClaim,
  type ExchangeSellOrder
} from "../../../services/position-sell";

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export async function POST(request: Request) {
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

  const claim = await claimPositionForSell({
    positionId,
    userId,
    allowedStatuses: ["open", "pending_sell"]
  });

  if (!claim.ok) {
    if (claim.reason === "not_found") {
      return NextResponse.json({ error: "position not found" }, { status: 404 });
    }
    if (claim.reason === "forbidden") {
      return NextResponse.json(
        { error: "you do not have permission to sell this position" },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: "this position is already closed" }, { status: 400 });
  }

  const { position, restoreStatus } = claim;

  const exchangeConnection = await prisma.exchangeConnection.findFirst({
    where: {
      userId,
      isActive: true
    }
  });

  if (!exchangeConnection) {
    await releaseSellClaim(position.id, restoreStatus);
    return NextResponse.json(
      { error: "exchange connection not found, please reconnect your Binance account" },
      { status: 400 }
    );
  }

  const decryptedApiKey = decrypt(exchangeConnection.encryptedApiKey);
  const decryptedApiSecret = decrypt(exchangeConnection.encryptedApiSecret);

  const exchange = createBinanceExchange({
    apiKey: decryptedApiKey,
    secret: decryptedApiSecret
  });

  let order: ExchangeSellOrder;
  try {
    await exchange.fetchTicker(position.symbol);
    const rawOrder = await exchange.createOrder(position.symbol, "market", "sell", position.quantity);
    order = rawOrder as unknown as ExchangeSellOrder;
  } catch (error) {
    console.error("Manual sell order failed:", error);
    await releaseSellClaim(position.id, restoreStatus);
    return NextResponse.json(
      { error: "failed to execute sell order on Binance" },
      { status: 500 }
    );
  }

  const { finalRevenue, profitLoss, profitLossPct, exitPrice, filledQty, closedAt } =
    await recordSellAndClosePosition({
      position,
      order,
      reasoning: "Manual sell executed by user"
    });

  return NextResponse.json(
    {
      success: true,
      message: "Position sold successfully",
      order,
      finalRevenue,
      profitLoss: roundTo(profitLoss, 4),
      profitLossPct: roundTo(profitLossPct, 2),
      asset: position.asset,
      symbol: position.symbol,
      entryPrice: position.entryPrice,
      exitPrice,
      quantity: position.quantity,
      amountSpent: position.amountSpent,
      closedAt: closedAt.toISOString()
    },
    { status: 200 }
  );
}


import { NextResponse } from "next/server";
import ccxt from "ccxt";
import { prisma } from "../../../lib/prisma";
import { getAuthenticatedUserId } from "../../../lib/auth";
import { decrypt } from "../../../lib/encryption";

type ExchangeOrder = {
  id?: string | number;
  cost?: number;
  average?: number;
  filled?: number;
};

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

  const position = await prisma.position.findUnique({
    where: { id: positionId }
  });

  if (!position) {
    return NextResponse.json({ error: "position not found" }, { status: 404 });
  }

  if (position.userId !== userId) {
    return NextResponse.json(
      { error: "you do not have permission to sell this position" },
      { status: 403 }
    );
  }

  if (!position.isOpen) {
    return NextResponse.json({ error: "this position is already closed" }, { status: 400 });
  }

  const exchangeConnection = await prisma.exchangeConnection.findFirst({
    where: {
      userId,
      isActive: true
    }
  });

  if (!exchangeConnection) {
    return NextResponse.json(
      { error: "exchange connection not found, please reconnect your Binance account" },
      { status: 400 }
    );
  }

  const decryptedApiKey = decrypt(exchangeConnection.encryptedApiKey);
  const decryptedApiSecret = decrypt(exchangeConnection.encryptedApiSecret);

  const exchange = new ccxt.binance({
    apiKey: decryptedApiKey,
    secret: decryptedApiSecret,
    enableRateLimit: true
  });
  exchange.setSandboxMode(exchangeConnection.isTestnet);

  let order: ExchangeOrder;
  try {
    await exchange.fetchTicker(position.symbol);
    const rawOrder = await exchange.createOrder(position.symbol, "market", "sell", position.quantity);
    order = rawOrder as unknown as ExchangeOrder;
  } catch (error) {
    console.error("Manual sell order failed:", error);
    return NextResponse.json(
      { error: "failed to execute sell order on Binance" },
      { status: 500 }
    );
  }

  const finalRevenue = Number(order.cost ?? 0);
  const amountSpent = Number(position.amountSpent ?? 0);
  const profitLoss = finalRevenue - amountSpent;
  const profitLossPct = amountSpent > 0 ? (profitLoss / amountSpent) * 100 : 0;
  const closedAt = new Date();
  const exitPrice = Number(order.average ?? 0);
  const filledQty = Number(order.filled ?? position.quantity);

  await prisma.trade.create({
    data: {
      userId,
      positionId: position.id,
      action: "SELL",
      asset: position.asset,
      symbol: position.symbol,
      amountUsdt: finalRevenue,
      price: exitPrice,
      quantity: filledQty,
      orderId: String(order.id ?? "N/A"),
      reasoning: "Manual sell executed by user",
      confidence: 100
    }
  });

  await prisma.position.update({
    where: { id: position.id },
    data: {
      isOpen: false,
      closedAt,
      status: "closed"
    }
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


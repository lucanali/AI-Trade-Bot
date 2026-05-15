import type { Position } from "@prisma/client";
import { prisma } from "../lib/prisma";

export type ExchangeSellOrder = {
  id?: string | number;
  cost?: number;
  average?: number;
  filled?: number;
};

export type SellClaimResult =
  | { ok: true; position: Position; restoreStatus: string }
  | { ok: false; reason: "not_found" | "forbidden" | "not_claimable" };

/**
 * Atomically claim a position for sell (CAS). Only one concurrent caller wins.
 * Sets isOpen=false and status=selling before any Binance order is placed.
 */
export async function claimPositionForSell(params: {
  positionId: string;
  userId: string;
  allowedStatuses: string[];
}): Promise<SellClaimResult> {
  const { positionId, userId, allowedStatuses } = params;

  const existing = await prisma.position.findUnique({ where: { id: positionId } });
  if (!existing) {
    return { ok: false, reason: "not_found" };
  }
  if (existing.userId !== userId) {
    return { ok: false, reason: "forbidden" };
  }

  const restoreStatus = existing.status;

  const claim = await prisma.position.updateMany({
    where: {
      id: positionId,
      userId,
      isOpen: true,
      status: { in: allowedStatuses }
    },
    data: { isOpen: false, status: "selling" }
  });

  if (claim.count !== 1) {
    return { ok: false, reason: "not_claimable" };
  }

  const position = await prisma.position.findUnique({ where: { id: positionId } });
  if (!position) {
    return { ok: false, reason: "not_found" };
  }

  return { ok: true, position, restoreStatus };
}

/** Revert a failed sell after claim (Binance error, validation abort, etc.). */
export async function releaseSellClaim(positionId: string, restoreStatus: string): Promise<void> {
  await prisma.position.updateMany({
    where: { id: positionId, status: "selling", isOpen: false },
    data: { isOpen: true, status: restoreStatus }
  });
}

export async function recordSellAndClosePosition(params: {
  position: Position;
  order: ExchangeSellOrder;
  reasoning: string;
  confidence?: number;
}): Promise<{
  finalRevenue: number;
  profitLoss: number;
  profitLossPct: number;
  exitPrice: number;
  filledQty: number;
  closedAt: Date;
}> {
  const { position, order, reasoning, confidence = 100 } = params;

  const finalRevenue = Number(order.cost ?? 0);
  const amountSpent = Number(position.amountSpent ?? 0);
  const profitLoss = finalRevenue - amountSpent;
  const profitLossPct = amountSpent > 0 ? (profitLoss / amountSpent) * 100 : 0;
  const closedAt = new Date();
  const exitPrice = Number(order.average ?? 0);
  const filledQty = Number(order.filled ?? position.quantity);

  await prisma.trade.create({
    data: {
      userId: position.userId,
      positionId: position.id,
      action: "SELL",
      asset: position.asset,
      symbol: position.symbol,
      amountUsdt: finalRevenue,
      price: exitPrice,
      quantity: filledQty,
      orderId: String(order.id ?? "N/A"),
      reasoning,
      confidence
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

  return { finalRevenue, profitLoss, profitLossPct, exitPrice, filledQty, closedAt };
}

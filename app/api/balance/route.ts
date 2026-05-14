import { NextResponse } from "next/server";
import ccxt from "ccxt";
import { getAuthenticatedUserId } from "../../../lib/auth";
import { decrypt } from "../../../lib/encryption";
import { prisma } from "../../../lib/prisma";
import { initScheduler } from "../../../lib/schedulerInit";

const DEFAULT_ASSET = "USDT";

// This initialises the background monitoring scheduler on first API call.
initScheduler();

type BinanceBalance = {
  free?: Record<string, number | undefined>;
  used?: Record<string, number | undefined>;
  total?: Record<string, number | undefined>;
  [key: string]: unknown;
};

type AssetBalance = {
  asset: string;
  free: number;
  used: number;
  total: number;
};

type BalanceResponsePayload = {
  balances: AssetBalance[];
  defaultAsset: string;
};
type BalanceExchange = {
  fetchBalance: () => Promise<unknown>;
};

const BALANCE_RETRY_DELAYS_MS = [250, 600];
let cachedBalancePayload: BalanceResponsePayload | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 60_000;

function toSafeNumber(value: number | undefined): number {
  return Number.isFinite(value) ? Number(value) : 0;
}

function buildAssetBalance(balance: BinanceBalance, asset: string): AssetBalance {
  const directEntry = balance[asset] as { free?: number; used?: number; total?: number } | undefined;
  const free = toSafeNumber(Number(directEntry?.free ?? balance.free?.[asset] ?? 0));
  const used = toSafeNumber(Number(directEntry?.used ?? balance.used?.[asset] ?? 0));
  const total = toSafeNumber(Number(directEntry?.total ?? balance.total?.[asset] ?? free + used));

  return { asset, free, used, total };
}

function getNonZeroBalances(balance: BinanceBalance): AssetBalance[] {
  const candidates = new Set<string>([
    ...Object.keys(balance.free ?? {}),
    ...Object.keys(balance.used ?? {}),
    ...Object.keys(balance.total ?? {})
  ]);

  const rows = Array.from(candidates)
    .map((asset) => buildAssetBalance(balance, asset))
    .filter((item) => item.total > 0 || item.free > 0 || item.used > 0)
    .sort((a, b) => b.total - a.total);

  return rows;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableExchangeError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    message.includes("502") ||
    message.includes("503") ||
    message.includes("504") ||
    message.includes("bad gateway") ||
    message.includes("request timed out") ||
    message.includes("network")
  );
}

async function fetchBalanceWithRetry(exchange: BalanceExchange): Promise<BinanceBalance> {
  let lastError: unknown;
  const attempts = BALANCE_RETRY_DELAYS_MS.length + 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return (await exchange.fetchBalance()) as BinanceBalance;
    } catch (error) {
      lastError = error;
      if (!isRetryableExchangeError(error) || attempt === attempts - 1) break;
      await sleep(BALANCE_RETRY_DELAYS_MS[attempt] ?? 0);
    }
  }
  throw lastError;
}

export async function POST(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ error: "authentication required" }, { status: 401 });
    }

    const body = (await request.json()) as { quoteAsset?: string } | null;
    const quoteAsset = body?.quoteAsset?.toUpperCase();

    const exchangeConnection = await prisma.exchangeConnection.findFirst({
      where: {
        userId,
        isActive: true
      }
    });
    if (!exchangeConnection) {
      return NextResponse.json(
        { error: "exchange not connected" },
        { status: 400 }
      );
    }

    const binanceApiKey = decrypt(exchangeConnection.encryptedApiKey);
    const binanceApiSecret = decrypt(exchangeConnection.encryptedApiSecret);

    const exchange = new ccxt.binance({
      apiKey: binanceApiKey,
      secret: binanceApiSecret,
      enableRateLimit: true
    });
    exchange.setSandboxMode(exchangeConnection.isTestnet);

    const balanceRecord = await fetchBalanceWithRetry(exchange);

    if (quoteAsset) {
      const single = buildAssetBalance(balanceRecord, quoteAsset);
      return NextResponse.json({
        quoteAsset,
        free: single.free,
        used: single.used,
        total: single.total
      });
    }

    const balances = getNonZeroBalances(balanceRecord);
    const defaultAsset = balances.some((item) => item.asset === DEFAULT_ASSET)
      ? DEFAULT_ASSET
      : (balances[0]?.asset ?? DEFAULT_ASSET);

    const payload: BalanceResponsePayload = {
      balances,
      defaultAsset
    };
    cachedBalancePayload = payload;
    cachedAt = Date.now();
    return NextResponse.json(payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Balance API error:", error);
    if (cachedBalancePayload && Date.now() - cachedAt < CACHE_TTL_MS) {
      return NextResponse.json({
        ...cachedBalancePayload,
        stale: true
      });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/prisma";
import { encrypt } from "../../../../lib/encryption";
import { getAuthenticatedUserId } from "../../../../lib/auth";
import { createBinanceExchange, isBinanceTestnet } from "../../../../services/binance";

type BinanceBalance = {
  free?: Record<string, number | undefined>;
  [key: string]: unknown;
};

function getAssetFreeBalance(balance: BinanceBalance, asset: string): number {
  const directEntry = balance[asset] as { free?: number } | undefined;
  const value = Number(directEntry?.free ?? balance.free?.[asset] ?? 0);
  return Number.isFinite(value) ? value : 0;
}

export async function POST(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ message: "authentication required." }, { status: 401 });
    }

    const body = (await request.json()) as {
      apiKey?: string;
      apiSecret?: string;
    };

    const apiKey = body.apiKey?.trim() ?? "";
    const apiSecret = body.apiSecret?.trim() ?? "";

    if (!apiKey) {
      return NextResponse.json({ message: "apiKey is required." }, { status: 400 });
    }

    if (!apiSecret) {
      return NextResponse.json({ message: "apiSecret is required." }, { status: 400 });
    }

    const testnet = isBinanceTestnet();
    const networkLabel = testnet ? "Testnet" : "Mainnet";

    let fetchedBalance: BinanceBalance;
    try {
      const exchange = createBinanceExchange({
        apiKey,
        secret: apiSecret,
        sandbox: testnet,
      });
      fetchedBalance = (await exchange.fetchBalance()) as BinanceBalance;
    } catch (error) {
      console.error("Onboarding exchange validation error:", error);
      return NextResponse.json(
        {
          message: `could not connect to Binance ${networkLabel} with these credentials, please check your API key and secret and try again.`,
        },
        { status: 400 }
      );
    }

    const encryptedApiKey = encrypt(apiKey);
    const encryptedApiSecret = encrypt(apiSecret);

    await prisma.exchangeConnection.upsert({
      where: { userId },
      update: {
        encryptedApiKey,
        encryptedApiSecret,
        exchangeName: "binance",
        isTestnet: testnet,
        isActive: true,
      },
      create: {
        userId,
        exchangeName: "binance",
        encryptedApiKey,
        encryptedApiSecret,
        isTestnet: testnet,
        isActive: true,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: `Binance ${networkLabel} connected successfully`,
        network: testnet ? "testnet" : "mainnet",
        balance: {
          USDT: getAssetFreeBalance(fetchedBalance, "USDT"),
          USDC: getAssetFreeBalance(fetchedBalance, "USDC"),
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Onboarding exchange API error:", error);
    return NextResponse.json(
      { message: "something went wrong please try again." },
      { status: 500 }
    );
  }
}

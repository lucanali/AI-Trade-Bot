import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/prisma";
import { getAuthenticatedUserId } from "../../../../lib/auth";

export async function GET(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ message: "authentication required." }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        isOnboarded: true,
        exchangeConnection: {
          select: {
            isActive: true,
          },
        },
        userStrategy: {
          select: {
            id: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ message: "user not found." }, { status: 404 });
    }

    const hasExchangeConnection = Boolean(user.exchangeConnection?.isActive);
    const hasStrategy = Boolean(user.userStrategy);

    return NextResponse.json(
      {
        isOnboarded: user.isOnboarded,
        hasExchangeConnection,
        hasStrategy,
        steps: {
          exchangeConnected: hasExchangeConnection,
          strategyConfigured: hasStrategy,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Onboarding status API error:", error);
    return NextResponse.json(
      { message: "something went wrong please try again." },
      { status: 500 }
    );
  }
}

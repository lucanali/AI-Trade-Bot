import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "../../../../lib/prisma";
import { signToken } from "../../../../lib/auth";

const SALT_ROUNDS = 12;

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      email?: string;
      password?: string;
    };

    const name = body.name?.trim() ?? "";
    const email = body.email?.trim().toLowerCase() ?? "";
    const password = body.password ?? "";

    if (!name) {
      return NextResponse.json(
        { message: "Name is required and must not be empty." },
        { status: 400 }
      );
    }

    if (!email || !isValidEmail(email)) {
      return NextResponse.json(
        { message: "Email is required and must be a valid email address." },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { message: "Password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      return NextResponse.json(
        { message: "an account with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        isEmailVerified: false,
        isOnboarded: false,
        userStrategy: {
          create: {
            riskProfile: "moderate",
            maxLossPct: 15,
            profitTargetPct: 20,
            timeHorizon: "few_days",
            excludedAssets: [],
            maxPerTrade: 100,
            stopLossFloor: 0,
          },
        },
      },
      select: {
        id: true,
        name: true,
        email: true,
        isOnboarded: true,
      },
    });

    const token = signToken(user.id);

    return NextResponse.json(
      {
        success: true,
        token,
        user,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Signup API error:", error);
    return NextResponse.json(
      { message: "something went wrong, please try again." },
      { status: 500 }
    );
  }
}

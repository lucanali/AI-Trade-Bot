import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/prisma";
import { getAuthenticatedUserId } from "../../../../lib/auth";

/**
 * Marks the user as having finished the onboarding wizard so they can access the dashboard.
 * Strategy and Slack are optional and configured elsewhere; this only flips isOnboarded.
 */
export async function POST(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ message: "authentication required." }, { status: 401 });
    }

    await prisma.user.update({
      where: { id: userId },
      data: { isOnboarded: true },
    });

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    console.error("Onboarding complete API error:", error);
    return NextResponse.json(
      { message: "something went wrong please try again." },
      { status: 500 }
    );
  }
}

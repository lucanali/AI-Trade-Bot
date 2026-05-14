import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/prisma";
import { getAuthenticatedUserId } from "../../../../lib/auth";

function isValidSlackChannelId(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 8 && trimmed.startsWith("D") && /^D[A-Za-z0-9]+$/.test(trimmed);
}

function isValidSlackUserId(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 8 && trimmed.startsWith("U") && /^U[A-Za-z0-9]+$/.test(trimmed);
}

export async function GET(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ error: "authentication required" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, slackUserId: true, slackChannelId: true }
    });

    if (!user) {
      return NextResponse.json({ error: "user not found" }, { status: 404 });
    }

    const channel = user.slackChannelId?.trim() ?? "";
    const member = user.slackUserId?.trim() ?? "";
    const isSlackConfigured = channel.length > 0 && member.length > 0;

    return NextResponse.json({
      id: user.id,
      slackUserId: user.slackUserId,
      slackChannelId: user.slackChannelId,
      isSlackConfigured
    });
  } catch (error) {
    console.error("GET /api/user/slack error:", error);
    return NextResponse.json({ error: "something went wrong" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    let userId: string;
    try {
      userId = getAuthenticatedUserId(request);
    } catch {
      return NextResponse.json({ error: "authentication required" }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    const updateData: { slackChannelId?: string; slackUserId?: string } = {};

    if (Object.prototype.hasOwnProperty.call(body, "slackChannelId")) {
      const raw = body.slackChannelId;
      if (raw !== null && raw !== undefined) {
        if (typeof raw !== "string") {
          return NextResponse.json(
            { error: "Slack Channel ID must start with D followed by letters and numbers." },
            { status: 400 }
          );
        }
        const trimmed = raw.trim();
        if (trimmed.length > 0 && !isValidSlackChannelId(trimmed)) {
          return NextResponse.json(
            { error: "Slack Channel ID must start with D followed by letters and numbers." },
            { status: 400 }
          );
        }
        if (trimmed.length > 0) {
          updateData.slackChannelId = trimmed;
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "slackUserId")) {
      const raw = body.slackUserId;
      if (raw !== null && raw !== undefined) {
        if (typeof raw !== "string") {
          return NextResponse.json(
            { error: "Slack Member ID must start with U followed by letters and numbers." },
            { status: 400 }
          );
        }
        const trimmed = raw.trim();
        if (trimmed.length > 0 && !isValidSlackUserId(trimmed)) {
          return NextResponse.json(
            { error: "Slack Member ID must start with U followed by letters and numbers." },
            { status: 400 }
          );
        }
        if (trimmed.length > 0) {
          updateData.slackUserId = trimmed;
        }
      }
    }

    if (Object.keys(updateData).length === 0) {
      const current = await prisma.user.findUnique({
        where: { id: userId },
        select: { slackUserId: true, slackChannelId: true }
      });
      return NextResponse.json({
        success: true,
        slackUserId: current?.slackUserId ?? null,
        slackChannelId: current?.slackChannelId ?? null
      });
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: { slackUserId: true, slackChannelId: true }
    });

    return NextResponse.json({
      success: true,
      slackUserId: updated.slackUserId,
      slackChannelId: updated.slackChannelId
    });
  } catch (error) {
    console.error("POST /api/user/slack error:", error);
    return NextResponse.json({ error: "something went wrong" }, { status: 500 });
  }
}

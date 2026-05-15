import { prisma } from "./prisma";
import { slackClient } from "../services/slack";

export type SlackInteractionPayload = {
  user?: { id?: string };
  channel?: { id?: string };
  message?: { ts?: string };
  actions?: Array<{ action_id?: string; value?: string }>;
};

export class SlackActionAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SlackActionAuthError";
  }
}

export function normalizeSlackMemberId(value: string): string {
  return value.trim().toUpperCase();
}

export function getSlackClickerId(payload: SlackInteractionPayload): string {
  const clickerId = payload.user?.id?.trim();
  if (!clickerId) {
    throw new SlackActionAuthError("Missing Slack clicker identity.");
  }
  return clickerId;
}

/**
 * If the user clicked inside their TradeBot DM (channel id matches), fix a stale/wrong
 * slackUserId in the database — common when the wrong U… id was pasted during onboarding.
 */
async function tryHealSlackMemberIdFromDm(
  clickerId: string,
  ownerUserId: string,
  slackChannelId: string | null | undefined,
  interactionChannelId: string | undefined
): Promise<boolean> {
  const storedChannel = slackChannelId?.trim() ?? "";
  const interactionChannel = interactionChannelId?.trim() ?? "";
  if (!storedChannel || !interactionChannel) {
    return false;
  }
  if (normalizeSlackMemberId(storedChannel) !== normalizeSlackMemberId(interactionChannel)) {
    return false;
  }

  if (slackClient) {
    try {
      const opened = await slackClient.conversations.open({ users: clickerId });
      const dmChannelId = opened.channel?.id?.trim() ?? "";
      if (
        dmChannelId &&
        normalizeSlackMemberId(dmChannelId) !== normalizeSlackMemberId(storedChannel)
      ) {
        return false;
      }
    } catch {
      return false;
    }
  }

  await prisma.user.update({
    where: { id: ownerUserId },
    data: { slackUserId: clickerId }
  });
  console.log(
    `Updated slackUserId for user ${ownerUserId} to ${clickerId} (DM channel verified)`
  );
  return true;
}

/**
 * Verify payload.user.id matches the TradeBot account owner's configured slackUserId.
 */
export async function requireSlackClickerOwnsAccount(
  payload: SlackInteractionPayload,
  ownerUserId: string
): Promise<{ id: string; slackUserId: string }> {
  const clickerId = normalizeSlackMemberId(getSlackClickerId(payload));

  const owner = await prisma.user.findUnique({
    where: { id: ownerUserId },
    select: { id: true, slackUserId: true, slackChannelId: true }
  });

  if (!owner) {
    throw new SlackActionAuthError("TradeBot account not found.");
  }

  const configured = owner.slackUserId?.trim() ?? "";
  if (!configured) {
    throw new SlackActionAuthError(
      "Slack Member ID is not set on your TradeBot account. Open the dashboard → Slack notifications and add your member ID (starts with U)."
    );
  }

  if (normalizeSlackMemberId(configured) === clickerId) {
    return { id: owner.id, slackUserId: configured };
  }

  const healed = await tryHealSlackMemberIdFromDm(
    clickerId,
    owner.id,
    owner.slackChannelId,
    payload.channel?.id
  );
  if (healed) {
    return { id: owner.id, slackUserId: clickerId };
  }

  throw new SlackActionAuthError(
    `Your Slack Member ID in TradeBot is wrong. Set *Your Slack Member ID* to \`${clickerId}\` on the dashboard (Trade → Slack notifications), save, then try again.`
  );
}

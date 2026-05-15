import { prisma } from "./prisma";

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

export function getSlackClickerId(payload: SlackInteractionPayload): string {
  const clickerId = payload.user?.id?.trim();
  if (!clickerId) {
    throw new SlackActionAuthError("Missing Slack clicker identity.");
  }
  return clickerId;
}

/**
 * Resolve the TradeBot user from payload.user.id (the Slack member who clicked).
 * Never trust userId embedded in button values for authorization.
 */
export async function requireSlackClickerUser(payload: SlackInteractionPayload): Promise<{
  id: string;
  slackUserId: string;
}> {
  const clickerId = getSlackClickerId(payload);

  const user = await prisma.user.findFirst({
    where: { slackUserId: clickerId },
    select: { id: true, slackUserId: true }
  });

  if (!user?.slackUserId?.trim()) {
    throw new SlackActionAuthError("Slack user is not linked to a TradeBot account.");
  }

  return { id: user.id, slackUserId: user.slackUserId.trim() };
}

export function assertResourceOwnedByClicker(
  clickerUserId: string,
  resourceUserId: string,
  resourceLabel: string
): void {
  if (clickerUserId !== resourceUserId) {
    throw new SlackActionAuthError(`${resourceLabel} is not owned by the Slack clicker.`);
  }
}

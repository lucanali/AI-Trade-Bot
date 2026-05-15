import crypto from "crypto";

/** Slack signed-secrets: reject requests older than 5 minutes. */
export const SLACK_REQUEST_MAX_AGE_SEC = 300;

export type SlackSignatureFailureReason =
  | "missing_secret"
  | "invalid_timestamp"
  | "stale_timestamp"
  | "invalid_signature"
  | "replay";

export type SlackSignatureVerificationResult =
  | { ok: true }
  | { ok: false; reason: SlackSignatureFailureReason };

function safeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function isTimestampFresh(timestamp: string): boolean {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || ts <= 0) {
    return false;
  }
  const ageSec = Math.abs(Date.now() / 1000 - ts);
  return ageSec <= SLACK_REQUEST_MAX_AGE_SEC;
}

/** In-process dedup of signatures within the freshness window (best-effort on serverless). */
const seenRequestSignatures = new Map<string, number>();

function pruneSeenSignatures(nowMs: number): void {
  for (const [key, expiresAtMs] of seenRequestSignatures) {
    if (expiresAtMs <= nowMs) {
      seenRequestSignatures.delete(key);
    }
  }
}

function markSignatureSeen(signature: string): boolean {
  const nowMs = Date.now();
  pruneSeenSignatures(nowMs);

  if (seenRequestSignatures.has(signature)) {
    return false;
  }

  seenRequestSignatures.set(
    signature,
    nowMs + SLACK_REQUEST_MAX_AGE_SEC * 1000
  );
  return true;
}

export function verifySlackRequestSignature(
  rawBody: string,
  timestamp: string,
  signature: string
): SlackSignatureVerificationResult {
  const signingSecret = process.env.SLACK_SIGNING_SECRET;
  if (!signingSecret) {
    console.warn("Missing SLACK_SIGNING_SECRET; rejecting Slack action request.");
    return { ok: false, reason: "missing_secret" };
  }

  if (!isTimestampFresh(timestamp)) {
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || ts <= 0) {
      return { ok: false, reason: "invalid_timestamp" };
    }
    return { ok: false, reason: "stale_timestamp" };
  }

  const baseString = `v0:${timestamp}:${rawBody}`;
  const digest = crypto.createHmac("sha256", signingSecret).update(baseString).digest("hex");
  const expectedSignature = `v0=${digest}`;

  if (!safeEqual(expectedSignature, signature)) {
    return { ok: false, reason: "invalid_signature" };
  }

  if (!markSignatureSeen(signature)) {
    return { ok: false, reason: "replay" };
  }

  return { ok: true };
}

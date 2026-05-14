import jwt from "jsonwebtoken";

const TOKEN_EXPIRY = "7d";

type AuthPayload = {
  userId: string;
};

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is missing.");
  }
  return secret;
}

function createUnauthorizedError(message: string): Error {
  const error = new Error(message) as Error & { status: number };
  error.status = 401;
  return error;
}

export function signToken(userId: string): string {
  return jwt.sign({ userId }, getJwtSecret(), { expiresIn: TOKEN_EXPIRY });
}

export function verifyToken(token: string): AuthPayload {
  try {
    const decoded = jwt.verify(token, getJwtSecret());

    if (typeof decoded === "string" || !decoded || !("userId" in decoded)) {
      throw new Error("Token payload is invalid.");
    }

    return { userId: String(decoded.userId) };
  } catch {
    throw createUnauthorizedError("Invalid or expired token.");
  }
}

export function getAuthenticatedUserId(request: Request): string {
  const authHeader = request.headers.get("authorization");

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw createUnauthorizedError("Missing Authorization header with Bearer token.");
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    throw createUnauthorizedError("Bearer token is empty.");
  }

  return verifyToken(token).userId;
}

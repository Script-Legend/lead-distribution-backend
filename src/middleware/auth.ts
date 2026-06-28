import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../env";

export interface AuthUser {
  id: number;
  email: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: AuthUser): string {
  return jwt.sign(user, env.JWT_SECRET, { expiresIn: "8h" });
}

/**
 * Admin auth. The browser never reaches this backend directly — the Next.js
 * frontend holds the httpOnly cookie and forwards the JWT as a Bearer token.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.header("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
    req.user = { id: Number(payload.id), email: String(payload.email) };
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

/**
 * Guards the internal /public submit path so only the frontend (which knows the
 * shared key) may post a forwarded visitor IP.
 */
export function requireInternalKey(req: Request, res: Response, next: NextFunction) {
  const key = req.header("x-internal-key");
  if (key !== env.INTERNAL_API_KEY) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

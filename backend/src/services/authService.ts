import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Request, Response, NextFunction } from "express";
import { env } from "../config/env";
import { db } from "../db/client";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: "ADMIN" | "MANUFACTURER" | "CONSUMER";
  status: string;
  manufacturerId: string | null;
  walletAddress: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      manufacturerId: user.manufacturerId
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"] }
  );
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as { sub: string };
    const result = await db.query(
      `SELECT id, email, full_name, role, status, manufacturer_id, wallet_address
       FROM users WHERE id = $1`,
      [payload.sub]
    );

    if (result.rows.length === 0) {
      res.status(401).json({ error: "User session no longer exists" });
      return;
    }

    const row = result.rows[0];
    if (row.status !== "ACTIVE") {
      res.status(403).json({
        error: `Account status is ${row.status}. Contact an administrator.`
      });
      return;
    }

    req.user = {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      role: row.role,
      status: row.status,
      manufacturerId: row.manufacturer_id,
      walletAddress: row.wallet_address
    };
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired authentication token" });
  }
}

export function requireRole(...roles: Array<"ADMIN" | "MANUFACTURER" | "CONSUMER">) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${roles.join(" or ")}.`
      });
      return;
    }
    next();
  };
}

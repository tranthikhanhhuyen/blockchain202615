import crypto from "crypto";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client";
import {
  hashPassword,
  verifyPassword,
  signToken,
  requireAuth
} from "../services/authService";
import { logAudit } from "../services/auditService";

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6)
});

const registerConsumerSchema = z.object({
  fullName: z.string().min(2).max(150),
  email: z.string().email(),
  password: z.string().min(8)
});

const registerMfgSchema = z.object({
  fullName: z.string().min(2).max(150),
  email: z.string().email(),
  password: z.string().min(8),
  companyName: z.string().min(2).max(200),
  businessRegistrationNumber: z.string().min(3).max(100),
  countryOfOrigin: z.string().min(2).max(100),
  address: z.string().min(5).max(300),
  contactPhone: z.string().min(5).max(60),
  website: z.string().optional(),
  walletAddress: z
    .string()
    .regex(/^0x[a-fA-F0-9]{40}$/, "Invalid Ethereum wallet address")
    .optional()
    .or(z.literal(""))
});

router.post("/login", async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Please provide a valid email and password." });
      return;
    }

    const { email, password } = parsed.data;
    const result = await db.query(
      `SELECT u.*, m.company_name, m.verification_status AS mfg_status,
              m.wallet_address AS mfg_wallet, m.logo_url AS mfg_logo
       FROM users u
       LEFT JOIN manufacturers m ON m.id = u.manufacturer_id
       WHERE LOWER(u.email) = LOWER($1)`,
      [email]
    );

    if (result.rows.length === 0) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    const userRow = result.rows[0];
    const valid = await verifyPassword(password, userRow.password_hash);
    if (!valid) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    if (userRow.status === "PENDING") {
      res.status(403).json({
        error:
          "Your manufacturer account is pending administrator approval. Once approved, you will be able to sign in."
      });
      return;
    }

    if (userRow.status !== "ACTIVE") {
      res.status(403).json({
        error: `Account is currently ${userRow.status}. Please contact TRUSTCHAIN administration.`
      });
      return;
    }

    if (userRow.role === "MANUFACTURER" && userRow.mfg_status !== "APPROVED") {
      res.status(403).json({
        error: `Organization verification status is ${userRow.mfg_status || "PENDING"}. Administrator approval is required.`
      });
      return;
    }

    await db.query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [userRow.id]);

    const authUser = {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.full_name,
      role: userRow.role as "ADMIN" | "MANUFACTURER" | "CONSUMER",
      status: userRow.status,
      manufacturerId: userRow.manufacturer_id,
      walletAddress: userRow.wallet_address || userRow.mfg_wallet
    };

    const token = signToken(authUser);

    await logAudit({
      actorUserId: authUser.id,
      actorEmail: authUser.email,
      actorRole: authUser.role,
      action: "USER_LOGIN",
      entityType: "USER",
      entityId: authUser.id,
      summary: `${authUser.role} user ${authUser.email} signed in`,
      ipAddress: req.ip
    });

    res.json({
      token,
      user: {
        ...authUser,
        companyName: userRow.company_name || null,
        manufacturerStatus: userRow.mfg_status || null,
        logoUrl: userRow.mfg_logo || null
      }
    });
  } catch (err: any) {
    console.error("[auth/login]", err);
    res.status(500).json({ error: "Authentication service error" });
  }
});

router.post("/register-consumer", async (req, res) => {
  try {
    const parsed = registerConsumerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Please enter your name, valid email, and password (min 8 characters).",
        details: parsed.error.flatten().fieldErrors
      });
      return;
    }

    const { fullName, email, password } = parsed.data;
    const existingUser = await db.query(
      `SELECT id FROM users WHERE LOWER(email) = LOWER($1)`,
      [email]
    );
    if (existingUser.rows.length > 0) {
      res.status(409).json({ error: "An account with this email already exists." });
      return;
    }

    const passwordHash = await hashPassword(password);
    const userId = crypto.randomUUID();
    await db.query(
      `INSERT INTO users (id, email, password_hash, full_name, role, status)
       VALUES ($1, $2, $3, $4, 'CONSUMER', 'ACTIVE')`,
      [userId, email.toLowerCase(), passwordHash, fullName.trim()]
    );

    const authUser = {
      id: userId,
      email: email.toLowerCase(),
      fullName: fullName.trim(),
      role: "CONSUMER" as const,
      status: "ACTIVE",
      manufacturerId: null,
      walletAddress: null
    };
    const token = signToken(authUser);

    await logAudit({
      actorUserId: userId,
      actorEmail: authUser.email,
      actorRole: "CONSUMER",
      action: "CONSUMER_REGISTERED",
      entityType: "USER",
      entityId: userId,
      summary: `New consumer account registered: ${authUser.email}`,
      ipAddress: req.ip
    });

    res.status(201).json({
      token,
      user: authUser
    });
  } catch (err) {
    console.error("[auth/register-consumer]", err);
    res.status(500).json({ error: "Unable to create consumer account" });
  }
});

router.post("/register-manufacturer", async (req, res) => {
  try {
    const parsed = registerMfgSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Validation failed",
        details: parsed.error.flatten().fieldErrors
      });
      return;
    }

    const data = parsed.data;
    const existingUser = await db.query(
      `SELECT id FROM users WHERE LOWER(email) = LOWER($1)`,
      [data.email]
    );
    if (existingUser.rows.length > 0) {
      res.status(409).json({ error: "An account with this email already exists." });
      return;
    }

    const existingReg = await db.query(
      `SELECT id FROM manufacturers WHERE business_registration_number = $1`,
      [data.businessRegistrationNumber]
    );
    if (existingReg.rows.length > 0) {
      res
        .status(409)
        .json({ error: "A manufacturer with this business registration number already exists." });
      return;
    }

    const passwordHash = await hashPassword(data.password);
    const mfgId = crypto.randomUUID();
    const userId = crypto.randomUUID();

    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO manufacturers (
          id, company_name, business_registration_number, country_of_origin,
          address, contact_email, contact_phone, website, wallet_address,
          verification_status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'PENDING')`,
        [
          mfgId,
          data.companyName,
          data.businessRegistrationNumber,
          data.countryOfOrigin,
          data.address,
          data.email,
          data.contactPhone,
          data.website || null,
          data.walletAddress || null
        ]
      );

      await tx.query(
        `INSERT INTO users (
          id, email, password_hash, full_name, role, status, manufacturer_id, wallet_address
        ) VALUES ($1,$2,$3,$4,'MANUFACTURER','PENDING',$5,$6)`,
        [userId, data.email, passwordHash, data.fullName, mfgId, data.walletAddress || null]
      );

      await logAudit(
        {
          actorUserId: userId,
          actorEmail: data.email,
          actorRole: "MANUFACTURER",
          action: "MANUFACTURER_REGISTRATION_SUBMITTED",
          entityType: "MANUFACTURER",
          entityId: mfgId,
          summary: `New manufacturer onboarding request submitted for ${data.companyName}`,
          metadata: { businessRegistrationNumber: data.businessRegistrationNumber },
          ipAddress: req.ip
        },
        tx
      );
    });

    res.status(201).json({
      message:
        "Manufacturer onboarding application submitted. An administrator must approve your organization before you can sign in and register products on-chain.",
      manufacturerId: mfgId,
      status: "PENDING"
    });
  } catch (err: any) {
    console.error("[auth/register-manufacturer]", err);
    res.status(500).json({ error: "Unable to process manufacturer registration" });
  }
});

router.get("/me", requireAuth, async (req, res) => {
  try {
    let manufacturer = null;
    if (req.user?.manufacturerId) {
      const mRes = await db.query(`SELECT * FROM manufacturers WHERE id = $1`, [
        req.user.manufacturerId
      ]);
      manufacturer = mRes.rows[0] || null;
    }

    res.json({
      user: req.user,
      manufacturer
    });
  } catch (err) {
    console.error("[auth/me]", err);
    res.status(500).json({ error: "Unable to fetch profile" });
  }
});

router.put("/password", requireAuth, async (req, res) => {
  try {
    const schema = z.object({
      currentPassword: z.string().min(6),
      newPassword: z.string().min(8)
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "New password must be at least 8 characters." });
      return;
    }

    const userRes = await db.query(`SELECT password_hash FROM users WHERE id = $1`, [
      req.user!.id
    ]);
    const ok = await verifyPassword(parsed.data.currentPassword, userRes.rows[0].password_hash);
    if (!ok) {
      res.status(400).json({ error: "Current password is incorrect." });
      return;
    }

    const nextHash = await hashPassword(parsed.data.newPassword);
    await db.query(`UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`, [
      nextHash,
      req.user!.id
    ]);

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "PASSWORD_UPDATED",
      entityType: "USER",
      entityId: req.user!.id,
      summary: `User ${req.user!.email} updated account password`,
      ipAddress: req.ip
    });

    res.json({ message: "Password updated successfully." });
  } catch (err) {
    console.error("[auth/password]", err);
    res.status(500).json({ error: "Failed to update password" });
  }
});

export default router;

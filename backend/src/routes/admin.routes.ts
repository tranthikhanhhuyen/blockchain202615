import crypto from "crypto";
import { Router } from "express";
import { ethers } from "ethers";
import { z } from "zod";
import { db } from "../db/client";
import { requireAuth, requireRole, hashPassword } from "../services/authService";
import { logAudit } from "../services/auditService";
import {
  approveManufacturerOnChain,
  revokeManufacturerOnChain,
  revokeAuthenticationOnChainLocal,
  getChainHealth,
  getProvider,
  getDeploymentManifest,
  isSimulatedMode
} from "../services/blockchainService";
import {
  getDetectionThresholds,
  updateDetectionThresholds,
  LOCATION_ACCURACY_DISCLAIMER
} from "../services/counterfeitEngine";

const router = Router();
router.use(requireAuth, requireRole("ADMIN"));

function toCsv(rows: Record<string, any>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const escape = (val: any) => {
    if (val === null || val === undefined) return "";
    const str = typeof val === "object" ? JSON.stringify(val) : String(val);
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  return [headers.join(","), ...rows.map((r) => headers.map((h) => escape(r[h])).join(","))].join(
    "\n"
  );
}

// 1. Admin Dashboard Overview
router.get("/overview", async (_req, res) => {
  try {
    const [serialStats, mfgStats, txStats, alertStats, recentVerifications, recentAlerts, riskBreakdown] =
      await Promise.all([
        db.query(`
          SELECT
            COUNT(*)::int AS total_registered,
            COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_products,
            COUNT(*) FILTER (WHERE status = 'SUSPICIOUS')::int AS suspicious_products,
            COUNT(*) FILTER (WHERE status IN ('REVOKED', 'RECALLED'))::int AS revoked_products,
            COUNT(DISTINCT id) FILTER (
              WHERE id IN (SELECT product_serial_id FROM verification_records WHERE result_status = 'VERIFIED')
            )::int AS verified_products
          FROM product_serials
        `),
        db.query(`
          SELECT
            COUNT(*)::int AS total_manufacturers,
            COUNT(*) FILTER (WHERE verification_status = 'APPROVED')::int AS approved_manufacturers,
            COUNT(*) FILTER (WHERE verification_status = 'PENDING')::int AS pending_manufacturers
          FROM manufacturers
        `),
        db.query(`SELECT COUNT(*)::int AS total_transactions FROM blockchain_transactions`),
        db.query(`
          SELECT
            COUNT(*)::int AS total_alerts,
            COUNT(*) FILTER (WHERE investigation_status IN ('OPEN', 'INVESTIGATING'))::int AS open_alerts,
            COUNT(*) FILTER (WHERE risk_level = 'CRITICAL' AND investigation_status IN ('OPEN', 'INVESTIGATING'))::int AS critical_alerts
          FROM fraud_alerts
        `),
        db.query(`
          SELECT vr.id, vr.submitted_identifier, vr.verification_method, vr.result_status,
                 vr.risk_score, vr.verified_at, p.brand, p.name AS product_name,
                 sl.city, sl.country
          FROM verification_records vr
          LEFT JOIN product_serials ps ON ps.id = vr.product_serial_id
          LEFT JOIN products p ON p.id = ps.product_id
          LEFT JOIN scan_locations sl ON sl.verification_record_id = vr.id
          ORDER BY vr.verified_at DESC
          LIMIT 10
        `),
        db.query(`
          SELECT fa.*, p.brand, p.name AS product_name, m.company_name
          FROM fraud_alerts fa
          LEFT JOIN product_serials ps ON ps.id = fa.product_serial_id
          LEFT JOIN products p ON p.id = ps.product_id
          LEFT JOIN manufacturers m ON m.id = ps.manufacturer_id
          ORDER BY fa.detected_at DESC
          LIMIT 8
        `),
        db.query(`
          SELECT risk_level, COUNT(*)::int AS count
          FROM fraud_alerts
          GROUP BY risk_level
        `)
      ]);

    const chain = await getChainHealth();
    const s = serialStats.rows[0] || {};
    const m = mfgStats.rows[0] || {};
    const a = alertStats.rows[0] || {};

    res.json({
      stats: {
        totalRegisteredProducts: s.total_registered ?? 0,
        verifiedProducts: s.verified_products ?? 0,
        suspiciousProducts: s.suspicious_products ?? 0,
        revokedProducts: s.revoked_products ?? 0,
        registeredManufacturers: m.approved_manufacturers ?? 0,
        pendingManufacturers: m.pending_manufacturers ?? 0,
        totalBlockchainTransactions: txStats.rows[0]?.total_transactions ?? 0,
        openFraudAlerts: a.open_alerts ?? 0,
        criticalAlerts: a.critical_alerts ?? 0
      },
      blockchain: chain,
      recentVerifications: recentVerifications.rows,
      fraudAlerts: recentAlerts.rows,
      riskBreakdown: riskBreakdown.rows
    });
  } catch (err) {
    console.error("[admin/overview]", err);
    res.status(500).json({ error: "Failed to load admin overview" });
  }
});

// 2. Organizations (Manufacturers)
router.get("/organizations", async (req, res) => {
  try {
    const status = String(req.query.status || "").trim();
    const params: any[] = [];
    let where = "";
    if (status) {
      params.push(status);
      where = `WHERE m.verification_status = $1`;
    }

    const result = await db.query(
      `SELECT m.*,
        (SELECT COUNT(*)::int FROM products p WHERE p.manufacturer_id = m.id) AS product_line_count,
        (SELECT COUNT(*)::int FROM product_serials ps WHERE ps.manufacturer_id = m.id) AS serial_count,
        (SELECT COUNT(*)::int FROM users u WHERE u.manufacturer_id = m.id) AS user_count
       FROM manufacturers m
       ${where}
       ORDER BY
         CASE WHEN m.verification_status = 'PENDING' THEN 0 ELSE 1 END,
         m.created_at DESC`,
      params
    );

    res.json({ organizations: result.rows });
  } catch (err) {
    console.error("[admin/organizations]", err);
    res.status(500).json({ error: "Failed to load organizations" });
  }
});

router.post("/organizations/:id/approve", async (req, res) => {
  try {
    const mfgRes = await db.query(`SELECT * FROM manufacturers WHERE id = $1`, [req.params.id]);
    if (mfgRes.rows.length === 0) {
      res.status(404).json({ error: "Manufacturer organization not found." });
      return;
    }

    const mfg = mfgRes.rows[0];
    let walletAddress: string = req.body?.walletAddress?.trim() || mfg.wallet_address;

    // Assign an available wallet address if the manufacturer didn't specify one yet
    if (!walletAddress) {
      if (isSimulatedMode()) {
        walletAddress = ethers.Wallet.createRandom().address;
      } else {
        const provider = getProvider();
        const accounts = await provider.listAccounts();
        const usedRes = await db.query(
          `SELECT LOWER(wallet_address) AS w FROM manufacturers WHERE wallet_address IS NOT NULL`
        );
        const usedSet = new Set(usedRes.rows.map((r) => r.w));
        const available = accounts.slice(1).find((a) => !usedSet.has(a.address.toLowerCase()));
        if (!available) {
          res.status(400).json({ error: "Please provide an Ethereum wallet address for this manufacturer." });
          return;
        }
        walletAddress = available.address;
      }
    }

    const notes = String(req.body?.notes || "Approved by TRUSTCHAIN Administrator after KYB verification");
    const chainReceipt = await approveManufacturerOnChain(
      walletAddress,
      mfg.business_registration_number,
      mfg.id
    );

    const updated = await db.transaction(async (tx) => {
      const mUpd = await tx.query(
        `UPDATE manufacturers
         SET verification_status = 'APPROVED',
             wallet_address = $1,
             approval_notes = $2,
             approved_at = NOW(),
             on_chain_approval_tx = $3,
             updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [walletAddress, notes, chainReceipt.txHash, mfg.id]
      );

      // Activate associated pending manufacturer accounts
      await tx.query(
        `UPDATE users
         SET status = 'ACTIVE',
             wallet_address = COALESCE(wallet_address, $1),
             updated_at = NOW()
         WHERE manufacturer_id = $2 AND status = 'PENDING'`,
        [walletAddress, mfg.id]
      );

      await logAudit(
        {
          actorUserId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          action: "MANUFACTURER_APPROVED",
          entityType: "MANUFACTURER",
          entityId: mfg.id,
          summary: `Approved manufacturer ${mfg.company_name} and authorized wallet ${walletAddress} on ProductRegistry`,
          metadata: { txHash: chainReceipt.txHash, blockNumber: chainReceipt.blockNumber, walletAddress },
          ipAddress: req.ip
        },
        tx
      );

      return mUpd.rows[0];
    });

    res.json({
      organization: updated,
      transaction: chainReceipt
    });
  } catch (err: any) {
    console.error("[admin/organizations/approve]", err);
    res.status(400).json({
      error: err?.shortMessage || err?.message || "Failed to approve manufacturer on-chain"
    });
  }
});

router.post("/organizations/:id/reject", async (req, res) => {
  try {
    const actionStatus = req.body?.status === "SUSPENDED" ? "SUSPENDED" : "REJECTED";
    const reason = String(req.body?.reason || "Organization failed verification review");

    const mfgRes = await db.query(`SELECT * FROM manufacturers WHERE id = $1`, [req.params.id]);
    if (mfgRes.rows.length === 0) {
      res.status(404).json({ error: "Manufacturer not found." });
      return;
    }

    const mfg = mfgRes.rows[0];
    if (mfg.wallet_address) {
      await revokeManufacturerOnChain(mfg.wallet_address, reason, mfg.id).catch(() => null);
    }

    const updated = await db.transaction(async (tx) => {
      const mUpd = await tx.query(
        `UPDATE manufacturers
         SET verification_status = $1,
             approval_notes = $2,
             updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [actionStatus, reason, mfg.id]
      );

      if (actionStatus === "SUSPENDED") {
        await tx.query(
          `UPDATE users SET status = 'SUSPENDED', updated_at = NOW() WHERE manufacturer_id = $1`,
          [mfg.id]
        );
      }

      await logAudit(
        {
          actorUserId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          action: `MANUFACTURER_${actionStatus}`,
          entityType: "MANUFACTURER",
          entityId: mfg.id,
          summary: `Marked manufacturer ${mfg.company_name} as ${actionStatus}: ${reason}`,
          ipAddress: req.ip
        },
        tx
      );

      return mUpd.rows[0];
    });

    res.json({ organization: updated });
  } catch (err) {
    console.error("[admin/organizations/reject]", err);
    res.status(500).json({ error: "Failed to update organization status" });
  }
});

// 3. User Management
router.get("/users", async (_req, res) => {
  try {
    const result = await db.query(`
      SELECT u.id, u.email, u.full_name, u.role, u.status, u.manufacturer_id,
             u.wallet_address, u.last_login_at, u.created_at,
             m.company_name, m.verification_status AS mfg_status
      FROM users u
      LEFT JOIN manufacturers m ON m.id = u.manufacturer_id
      ORDER BY u.created_at DESC
    `);
    res.json({ users: result.rows });
  } catch (err) {
    console.error("[admin/users GET]", err);
    res.status(500).json({ error: "Failed to load users" });
  }
});

router.post("/users", async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().email(),
      fullName: z.string().min(2).max(160),
      password: z.string().min(8),
      role: z.enum(["ADMIN", "MANUFACTURER", "CONSUMER"]),
      manufacturerId: z.string().uuid().optional().nullable(),
      status: z.enum(["ACTIVE", "PENDING", "SUSPENDED"]).default("ACTIVE")
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid user input", details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (d.role === "MANUFACTURER" && !d.manufacturerId) {
      res.status(400).json({ error: "Manufacturer users must be linked to an organization." });
      return;
    }

    const pwHash = await hashPassword(d.password);
    const id = crypto.randomUUID();
    const inserted = await db.query(
      `INSERT INTO users (id, email, password_hash, full_name, role, status, manufacturer_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id, email, full_name, role, status, manufacturer_id, created_at`,
      [id, d.email.toLowerCase(), pwHash, d.fullName, d.role, d.status, d.manufacturerId || null]
    );

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "USER_CREATED",
      entityType: "USER",
      entityId: id,
      summary: `Created ${d.role} user account ${d.email}`,
      ipAddress: req.ip
    });

    res.status(201).json(inserted.rows[0]);
  } catch (err: any) {
    if (err?.code === "23505") {
      res.status(409).json({ error: "Email address is already in use." });
      return;
    }
    console.error("[admin/users POST]", err);
    res.status(500).json({ error: "Failed to create user" });
  }
});

router.put("/users/:id", async (req, res) => {
  try {
    const schema = z.object({
      fullName: z.string().min(2).max(160).optional(),
      role: z.enum(["ADMIN", "MANUFACTURER", "CONSUMER"]).optional(),
      status: z.enum(["ACTIVE", "PENDING", "SUSPENDED"]).optional(),
      manufacturerId: z.string().uuid().optional().nullable()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid user update payload" });
      return;
    }

    if (req.params.id === req.user!.id && parsed.data.status === "SUSPENDED") {
      res.status(400).json({ error: "You cannot suspend your own administrator account." });
      return;
    }

    const d = parsed.data;
    const updated = await db.query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           role = COALESCE($2, role),
           status = COALESCE($3, status),
           manufacturer_id = COALESCE($4, manufacturer_id),
           updated_at = NOW()
       WHERE id = $5
       RETURNING id, email, full_name, role, status, manufacturer_id, updated_at`,
      [d.fullName ?? null, d.role ?? null, d.status ?? null, d.manufacturerId ?? null, req.params.id]
    );

    if (updated.rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "USER_UPDATED",
      entityType: "USER",
      entityId: req.params.id,
      summary: `Updated user ${updated.rows[0].email} (role=${updated.rows[0].role}, status=${updated.rows[0].status})`,
      ipAddress: req.ip
    });

    res.json(updated.rows[0]);
  } catch (err) {
    console.error("[admin/users PUT]", err);
    res.status(500).json({ error: "Failed to update user" });
  }
});

// 4. All Products & Serials Management
router.get("/products", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const manufacturerId = String(req.query.manufacturerId || "").trim();
    const status = String(req.query.status || "").trim();

    const params: any[] = [];
    const where: string[] = ["1=1"];
    if (q) {
      params.push(`%${q}%`);
      where.push(
        `(ps.serial_number ILIKE $${params.length} OR ps.unique_product_id ILIKE $${params.length} OR p.name ILIKE $${params.length} OR p.brand ILIKE $${params.length} OR pb.batch_number ILIKE $${params.length})`
      );
    }
    if (manufacturerId) {
      params.push(manufacturerId);
      where.push(`ps.manufacturer_id = $${params.length}`);
    }
    if (status) {
      params.push(status);
      where.push(`ps.status = $${params.length}`);
    }

    const result = await db.query(
      `SELECT ps.*, p.sku, p.brand, p.name AS product_name, p.category, p.model, p.image_url,
              pb.batch_number, pb.manufacturing_date, pb.expiry_date,
              m.company_name, m.country_of_origin AS mfg_country,
              qr.scan_count, qr.last_scanned_at,
              (SELECT COUNT(*)::int FROM supply_chain_events sce WHERE sce.product_serial_id = ps.id) AS supply_chain_count,
              (SELECT COUNT(*)::int FROM fraud_alerts fa WHERE fa.product_serial_id = ps.id AND fa.investigation_status IN ('OPEN', 'INVESTIGATING')) AS open_alerts
       FROM product_serials ps
       JOIN products p ON p.id = ps.product_id
       JOIN product_batches pb ON pb.id = ps.batch_id
       JOIN manufacturers m ON m.id = ps.manufacturer_id
       LEFT JOIN qr_codes qr ON qr.product_serial_id = ps.id
       WHERE ${where.join(" AND ")}
       ORDER BY ps.created_at DESC`,
      params
    );

    res.json({ products: result.rows });
  } catch (err) {
    console.error("[admin/products GET]", err);
    res.status(500).json({ error: "Failed to load product registry" });
  }
});

router.post("/products/:id/flag", async (req, res) => {
  try {
    const reason = String(req.body?.reason || "").trim();
    if (reason.length < 5) {
      res.status(400).json({ error: "Please enter a clear reason (at least 5 characters)." });
      return;
    }

    const updated = await db.query(
      `UPDATE product_serials
       SET status = 'SUSPICIOUS',
           status_reason = $1,
           updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [reason, req.params.id]
    );
    if (updated.rows.length === 0) {
      res.status(404).json({ error: "Product serial not found." });
      return;
    }

    const row = updated.rows[0];
    await db.query(
      `INSERT INTO fraud_alerts (
        id, product_serial_id, serial_number, unique_product_id, rule_code,
        detection_reason, risk_level, investigation_status, assigned_admin_id
      ) VALUES ($1,$2,$3,$4,'ADMIN_MANUAL_FLAG',$5,'HIGH','INVESTIGATING',$6)`,
      [
        crypto.randomUUID(),
        row.id,
        row.serial_number,
        row.unique_product_id,
        `Flagged by Administrator: ${reason}`,
        req.user!.id
      ]
    );

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "PRODUCT_FLAGGED_SUSPICIOUS",
      entityType: "PRODUCT_SERIAL",
      entityId: row.id,
      summary: `Flagged ${row.serial_number} as SUSPICIOUS: ${reason}`,
      ipAddress: req.ip
    });

    res.json(row);
  } catch (err) {
    console.error("[admin/products/flag]", err);
    res.status(500).json({ error: "Failed to flag product" });
  }
});

router.post("/products/:id/revoke", async (req, res) => {
  try {
    const reason = String(req.body?.reason || "").trim();
    if (reason.length < 5) {
      res.status(400).json({ error: "A recorded revocation reason is required (min 5 chars)." });
      return;
    }

    const sRes = await db.query(`SELECT * FROM product_serials WHERE id = $1`, [req.params.id]);
    if (sRes.rows.length === 0) {
      res.status(404).json({ error: "Product serial not found." });
      return;
    }

    const s = sRes.rows[0];
    let txReceipt: { txHash: string; blockNumber: number } | null = null;
    if (s.registered_on_chain) {
      const r = await revokeAuthenticationOnChainLocal({
        serialNumber: s.serial_number,
        reason,
        productSerialId: s.id,
        manufacturerId: s.manufacturer_id
      });
      txReceipt = { txHash: r.txHash, blockNumber: r.blockNumber };
    }

    const updated = await db.query(
      `UPDATE product_serials
       SET status = 'REVOKED',
           status_reason = $1,
           revoked_at = NOW(),
           revoked_by = $2,
           revocation_tx_hash = COALESCE($3, revocation_tx_hash),
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [reason, req.user!.id, txReceipt?.txHash ?? null, s.id]
    );

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "PRODUCT_REVOKED_ON_CHAIN",
      entityType: "PRODUCT_SERIAL",
      entityId: s.id,
      summary: `Revoked product authentication for ${s.serial_number}: ${reason}`,
      metadata: { txHash: txReceipt?.txHash, blockNumber: txReceipt?.blockNumber },
      ipAddress: req.ip
    });

    res.json({
      serial: updated.rows[0],
      transaction: txReceipt
    });
  } catch (err: any) {
    console.error("[admin/products/revoke]", err);
    res.status(400).json({
      error: err?.shortMessage || err?.message || "Failed to revoke product on-chain"
    });
  }
});

// 5. Counterfeit Detection Center
router.get("/fraud-alerts", async (req, res) => {
  try {
    const riskLevel = String(req.query.riskLevel || "").trim();
    const status = String(req.query.status || "").trim();

    const params: any[] = [];
    const where: string[] = ["1=1"];
    if (riskLevel) {
      params.push(riskLevel);
      where.push(`fa.risk_level = $${params.length}`);
    }
    if (status) {
      params.push(status);
      where.push(`fa.investigation_status = $${params.length}`);
    }

    const [alertsRes, reportsRes, duplicateRes] = await Promise.all([
      db.query(
        `SELECT fa.*, ps.status AS serial_status, ps.blockchain_tx_hash,
                p.brand, p.name AS product_name, pb.batch_number, m.company_name,
                u.full_name AS assigned_admin_name
         FROM fraud_alerts fa
         LEFT JOIN product_serials ps ON ps.id = fa.product_serial_id
         LEFT JOIN products p ON p.id = ps.product_id
         LEFT JOIN product_batches pb ON pb.id = ps.batch_id
         LEFT JOIN manufacturers m ON m.id = ps.manufacturer_id
         LEFT JOIN users u ON u.id = fa.assigned_admin_id
         WHERE ${where.join(" AND ")}
         ORDER BY
           CASE fa.risk_level WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END,
           fa.detected_at DESC`,
        params
      ),
      db.query(
        `SELECT cr.*, ps.serial_number, p.name AS product_name, p.brand
         FROM counterfeit_reports cr
         LEFT JOIN product_serials ps ON ps.id = cr.product_serial_id
         LEFT JOIN products p ON p.id = ps.product_id
         ORDER BY cr.created_at DESC
         LIMIT 50`
      ),
      db.query(
        `SELECT ps.id, ps.serial_number, ps.unique_product_id, p.name AS product_name,
                COUNT(vr.id)::int AS scan_count,
                COUNT(DISTINCT sl.country)::int AS distinct_countries,
                MAX(vr.verified_at) AS last_scanned_at
         FROM product_serials ps
         JOIN products p ON p.id = ps.product_id
         JOIN verification_records vr ON vr.product_serial_id = ps.id
         LEFT JOIN scan_locations sl ON sl.verification_record_id = vr.id
         GROUP BY ps.id, p.name
         HAVING COUNT(vr.id) >= 3 OR COUNT(DISTINCT sl.country) >= 2
         ORDER BY scan_count DESC
         LIMIT 20`
      )
    ]);

    res.json({
      alerts: alertsRes.rows,
      counterfeitReports: reportsRes.rows,
      highFrequencySerials: duplicateRes.rows,
      locationDisclaimer: LOCATION_ACCURACY_DISCLAIMER
    });
  } catch (err) {
    console.error("[admin/fraud-alerts GET]", err);
    res.status(500).json({ error: "Failed to load Counterfeit Detection Center data" });
  }
});

router.patch("/fraud-alerts/:id", async (req, res) => {
  try {
    const schema = z.object({
      investigationStatus: z.enum([
        "OPEN",
        "INVESTIGATING",
        "CONFIRMED_COUNTERFEIT",
        "FALSE_POSITIVE",
        "RESOLVED"
      ]),
      resolutionNotes: z.string().max(1000).optional(),
      revokeProduct: z.boolean().optional()
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid alert update payload" });
      return;
    }

    const d = parsed.data;
    const alertRes = await db.query(`SELECT * FROM fraud_alerts WHERE id = $1`, [req.params.id]);
    if (alertRes.rows.length === 0) {
      res.status(404).json({ error: "Fraud alert not found." });
      return;
    }

    const alert = alertRes.rows[0];
    const isResolved = ["CONFIRMED_COUNTERFEIT", "FALSE_POSITIVE", "RESOLVED"].includes(
      d.investigationStatus
    );

    const updated = await db.query(
      `UPDATE fraud_alerts
       SET investigation_status = $1,
           resolution_notes = COALESCE($2, resolution_notes),
           assigned_admin_id = $3,
           resolved_at = CASE WHEN $4 THEN NOW() ELSE resolved_at END,
           updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [d.investigationStatus, d.resolutionNotes ?? null, req.user!.id, isResolved, alert.id]
    );

    let revocationTx: any = null;
    if (d.revokeProduct && alert.product_serial_id) {
      const sRes = await db.query(`SELECT * FROM product_serials WHERE id = $1`, [
        alert.product_serial_id
      ]);
      if (sRes.rows.length > 0) {
        const s = sRes.rows[0];
        const revReason =
          d.resolutionNotes ||
          `Revoked following counterfeit investigation (${alert.rule_code})`;
        if (s.registered_on_chain) {
          revocationTx = await revokeAuthenticationOnChainLocal({
            serialNumber: s.serial_number,
            reason: revReason,
            productSerialId: s.id,
            manufacturerId: s.manufacturer_id
          });
        }
        await db.query(
          `UPDATE product_serials
           SET status = 'REVOKED',
               status_reason = $1,
               revoked_at = NOW(),
               revoked_by = $2,
               revocation_tx_hash = COALESCE($3, revocation_tx_hash),
               updated_at = NOW()
           WHERE id = $4`,
          [revReason, req.user!.id, revocationTx?.txHash ?? null, s.id]
        );
      }
    } else if (d.investigationStatus === "FALSE_POSITIVE" && alert.product_serial_id) {
      // Restore ACTIVE status if no other open serious alerts remain
      const otherOpen = await db.query(
        `SELECT COUNT(*)::int AS cnt FROM fraud_alerts
         WHERE product_serial_id = $1 AND id != $2 AND investigation_status IN ('OPEN', 'INVESTIGATING')`,
        [alert.product_serial_id, alert.id]
      );
      if ((otherOpen.rows[0]?.cnt ?? 0) === 0) {
        await db.query(
          `UPDATE product_serials
           SET status = 'ACTIVE', status_reason = 'Cleared after admin false-positive review', updated_at = NOW()
           WHERE id = $1 AND status = 'SUSPICIOUS'`,
          [alert.product_serial_id]
        );
      }
    }

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "FRAUD_ALERT_UPDATED",
      entityType: "FRAUD_ALERT",
      entityId: alert.id,
      summary: `Updated fraud alert on ${alert.serial_number} to ${d.investigationStatus}${
        d.revokeProduct ? " + revoked product on-chain" : ""
      }`,
      metadata: { status: d.investigationStatus, revocationTx: revocationTx?.txHash },
      ipAddress: req.ip
    });

    res.json({ alert: updated.rows[0], revocationTx });
  } catch (err: any) {
    console.error("[admin/fraud-alerts PATCH]", err);
    res.status(400).json({ error: err?.shortMessage || err?.message || "Failed to update alert" });
  }
});

router.patch("/counterfeit-reports/:id", async (req, res) => {
  try {
    const schema = z.object({
      status: z.enum(["SUBMITTED", "UNDER_REVIEW", "LINKED_TO_ALERT", "RESOLVED", "DISMISSED"]),
      adminNotes: z.string().max(1000).optional()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid report status payload" });
      return;
    }

    const updated = await db.query(
      `UPDATE counterfeit_reports
       SET status = $1, admin_notes = COALESCE($2, admin_notes), updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [parsed.data.status, parsed.data.adminNotes ?? null, req.params.id]
    );
    if (updated.rows.length === 0) {
      res.status(404).json({ error: "Counterfeit report not found." });
      return;
    }
    res.json(updated.rows[0]);
  } catch (err) {
    console.error("[admin/counterfeit-reports PATCH]", err);
    res.status(500).json({ error: "Failed to update counterfeit report" });
  }
});

// 6. Blockchain Explorer
router.get("/explorer", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const contract = String(req.query.contract || "").trim();
    const eventType = String(req.query.eventType || "").trim();

    const params: any[] = [];
    const where: string[] = ["1=1"];
    if (q) {
      params.push(`%${q}%`);
      where.push(
        `(bt.tx_hash ILIKE $${params.length} OR bt.from_wallet ILIKE $${params.length} OR ps.serial_number ILIKE $${params.length} OR bt.event_type ILIKE $${params.length})`
      );
    }
    if (contract) {
      params.push(contract);
      where.push(`bt.contract_name = $${params.length}`);
    }
    if (eventType) {
      params.push(`%${eventType}%`);
      where.push(`bt.event_type ILIKE $${params.length}`);
    }

    const [txRes, chain] = await Promise.all([
      db.query(
        `SELECT bt.*, ps.serial_number, ps.unique_product_id, m.company_name
         FROM blockchain_transactions bt
         LEFT JOIN product_serials ps ON ps.id = bt.product_serial_id
         LEFT JOIN manufacturers m ON m.id = bt.manufacturer_id
         WHERE ${where.join(" AND ")}
         ORDER BY bt.block_number DESC, bt.tx_timestamp DESC
         LIMIT 200`,
        params
      ),
      getChainHealth()
    ]);

    res.json({
      blockchain: chain,
      transactions: txRes.rows
    });
  } catch (err) {
    console.error("[admin/explorer]", err);
    res.status(500).json({ error: "Failed to load blockchain explorer" });
  }
});

router.get("/explorer/:txHash", async (req, res) => {
  try {
    const dbRes = await db.query(
      `SELECT bt.*, ps.serial_number, ps.unique_product_id, m.company_name
       FROM blockchain_transactions bt
       LEFT JOIN product_serials ps ON ps.id = bt.product_serial_id
       LEFT JOIN manufacturers m ON m.id = bt.manufacturer_id
       WHERE bt.tx_hash = $1`,
      [req.params.txHash]
    );
    if (dbRes.rows.length === 0) {
      res.status(404).json({ error: "Transaction record not found." });
      return;
    }

    let onChainReceipt: any = null;
    if (isSimulatedMode()) {
      const txRow = dbRes.rows[0];
      onChainReceipt = {
        blockHash: ethers.keccak256(ethers.toUtf8Bytes(`sim-block-${txRow.block_number}`)),
        blockNumber: Number(txRow.block_number || 0),
        gasUsed: String(txRow.gas_used || "85000"),
        cumulativeGasUsed: String(txRow.gas_used || "85000"),
        status: txRow.status === "FAILED" ? "REVERTED" : "SUCCESS",
        logsCount: 1,
        nonce: 0
      };
    } else {
      try {
        const provider = getProvider();
        const [tx, receipt] = await Promise.all([
          provider.getTransaction(req.params.txHash),
          provider.getTransactionReceipt(req.params.txHash)
        ]);
        if (receipt) {
          onChainReceipt = {
            blockHash: receipt.blockHash,
            blockNumber: receipt.blockNumber,
            gasUsed: receipt.gasUsed.toString(),
            cumulativeGasUsed: receipt.cumulativeGasUsed.toString(),
            status: receipt.status === 1 ? "SUCCESS" : "REVERTED",
            logsCount: receipt.logs.length,
            nonce: tx?.nonce
          };
        }
      } catch {
        // RPC offline; return stored metadata cleanly
      }
    }

    res.json({
      transaction: dbRes.rows[0],
      onChainReceipt
    });
  } catch (err) {
    console.error("[admin/explorer/:txHash]", err);
    res.status(500).json({ error: "Failed to inspect transaction" });
  }
});

// 7. Reports & Analytics + CSV Export
router.get("/reports", async (_req, res) => {
  try {
    const [authStats, mfgActivity, dailyVerifications, regTrends, alertsByRule] = await Promise.all([
      db.query(`
        SELECT result_status AS status, COUNT(*)::int AS count
        FROM verification_records
        GROUP BY result_status
      `),
      db.query(`
        SELECT m.company_name, m.country_of_origin, m.verification_status,
               COUNT(DISTINCT ps.id)::int AS registered_units,
               COUNT(vr.id)::int AS total_scans,
               COUNT(DISTINCT fa.id) FILTER (WHERE fa.investigation_status IN ('OPEN', 'INVESTIGATING'))::int AS open_alerts
        FROM manufacturers m
        LEFT JOIN product_serials ps ON ps.manufacturer_id = m.id
        LEFT JOIN verification_records vr ON vr.product_serial_id = ps.id
        LEFT JOIN fraud_alerts fa ON fa.product_serial_id = ps.id
        GROUP BY m.id
        ORDER BY registered_units DESC
      `),
      db.query(`
        SELECT TO_CHAR(DATE_TRUNC('day', verified_at), 'YYYY-MM-DD') AS day,
               COUNT(*) FILTER (WHERE result_status = 'VERIFIED')::int AS verified,
               COUNT(*) FILTER (WHERE result_status = 'SUSPICIOUS')::int AS suspicious,
               COUNT(*) FILTER (WHERE result_status IN ('REVOKED', 'EXPIRED', 'NOT_FOUND'))::int AS other
        FROM verification_records
        GROUP BY 1
        ORDER BY 1 ASC
        LIMIT 30
      `),
      db.query(`
        SELECT TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS day,
               COUNT(*)::int AS registered
        FROM product_serials
        GROUP BY 1
        ORDER BY 1 ASC
        LIMIT 30
      `),
      db.query(`
        SELECT rule_code, risk_level, COUNT(*)::int AS count
        FROM fraud_alerts
        GROUP BY rule_code, risk_level
        ORDER BY count DESC
      `)
    ]);

    const totalVerifications = authStats.rows.reduce((sum, r) => sum + Number(r.count), 0);
    const verifiedCount = Number(
      authStats.rows.find((r) => r.status === "VERIFIED")?.count || 0
    );
    const verificationSuccessRate =
      totalVerifications > 0 ? Math.round((verifiedCount / totalVerifications) * 1000) / 10 : 0;

    res.json({
      verificationSuccessRate,
      totalVerifications,
      authenticityBreakdown: authStats.rows,
      manufacturerActivity: mfgActivity.rows,
      dailyVerifications: dailyVerifications.rows,
      registrationTrends: regTrends.rows,
      alertsByRule: alertsByRule.rows
    });
  } catch (err) {
    console.error("[admin/reports]", err);
    res.status(500).json({ error: "Failed to build analytics report" });
  }
});

router.get("/reports/export", async (req, res) => {
  try {
    const type = String(req.query.type || "products");
    let rows: any[] = [];
    let filename = `trustchain-${type}-${new Date().toISOString().slice(0, 10)}.csv`;

    if (type === "products") {
      const r = await db.query(`
        SELECT ps.unique_product_id, ps.serial_number, p.brand, p.name AS product_name,
               p.category, pb.batch_number, pb.manufacturing_date, pb.expiry_date,
               m.company_name AS manufacturer, ps.status, ps.registered_on_chain,
               ps.blockchain_tx_hash, ps.blockchain_block_number, ps.product_hash, ps.created_at
        FROM product_serials ps
        JOIN products p ON p.id = ps.product_id
        JOIN product_batches pb ON pb.id = ps.batch_id
        JOIN manufacturers m ON m.id = ps.manufacturer_id
        ORDER BY ps.created_at DESC
      `);
      rows = r.rows;
    } else if (type === "verifications") {
      const r = await db.query(`
        SELECT vr.id, vr.submitted_identifier, vr.verification_method, vr.result_status,
               vr.hash_valid, vr.blockchain_verified, vr.supply_chain_consistent,
               vr.risk_score, sl.city, sl.country, vr.verified_at, vr.explanation
        FROM verification_records vr
        LEFT JOIN scan_locations sl ON sl.verification_record_id = vr.id
        ORDER BY vr.verified_at DESC
      `);
      rows = r.rows;
    } else if (type === "fraud_alerts") {
      const r = await db.query(`
        SELECT serial_number, unique_product_id, rule_code, risk_level,
               investigation_status, detection_reason, resolution_notes, detected_at, resolved_at
        FROM fraud_alerts
        ORDER BY detected_at DESC
      `);
      rows = r.rows;
    } else if (type === "transactions") {
      const r = await db.query(`
        SELECT tx_hash, block_number, from_wallet, contract_name, contract_address,
               event_type, status, gas_used, tx_timestamp
        FROM blockchain_transactions
        ORDER BY block_number DESC
      `);
      rows = r.rows;
    } else if (type === "audit_logs") {
      const r = await db.query(`
        SELECT created_at, actor_email, actor_role, action, entity_type, entity_id, summary, ip_address
        FROM audit_logs
        ORDER BY created_at DESC
      `);
      rows = r.rows;
    } else {
      res.status(400).json({ error: "Unsupported export type." });
      return;
    }

    const csv = toCsv(rows);
    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "REPORT_EXPORTED_CSV",
      entityType: "REPORT",
      entityId: type,
      summary: `Exported ${rows.length} rows of ${type} report to CSV`,
      ipAddress: req.ip
    });

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    console.error("[admin/reports/export]", err);
    res.status(500).json({ error: "Failed to export CSV report" });
  }
});

// 8. Audit Logs
router.get("/audit-logs", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const role = String(req.query.role || "").trim();
    const params: any[] = [];
    const where: string[] = ["1=1"];

    if (q) {
      params.push(`%${q}%`);
      where.push(
        `(action ILIKE $${params.length} OR summary ILIKE $${params.length} OR actor_email ILIKE $${params.length} OR entity_type ILIKE $${params.length})`
      );
    }
    if (role) {
      params.push(role);
      where.push(`actor_role = $${params.length}`);
    }

    const result = await db.query(
      `SELECT * FROM audit_logs WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT 200`,
      params
    );
    res.json({ logs: result.rows });
  } catch (err) {
    console.error("[admin/audit-logs]", err);
    res.status(500).json({ error: "Failed to load audit logs" });
  }
});

// 9. Settings (Configurable Counterfeit Detection Thresholds + Network Info)
router.get("/settings", async (_req, res) => {
  try {
    const [thresholds, chain] = await Promise.all([getDetectionThresholds(), getChainHealth()]);
    let manifest: any = null;
    try {
      const m = getDeploymentManifest();
      manifest = {
        network: m.network,
        chainId: m.chainId,
        deployedAt: m.deployedAt,
        adminAddress: m.adminAddress,
        contracts: {
          ProductRegistry: m.contracts.ProductRegistry.address,
          SupplyChainTracker: m.contracts.SupplyChainTracker.address,
          AuthenticationManager: m.contracts.AuthenticationManager.address
        }
      };
    } catch {
      manifest = null;
    }

    res.json({
      thresholds,
      blockchain: chain,
      deployment: manifest,
      databaseDriver: db.getDriverName(),
      locationDisclaimer: LOCATION_ACCURACY_DISCLAIMER
    });
  } catch (err) {
    console.error("[admin/settings GET]", err);
    res.status(500).json({ error: "Failed to load platform settings" });
  }
});

router.put("/settings", async (req, res) => {
  try {
    const schema = z.object({
      rapidScanWindowMinutes: z.number().int().min(1).max(1440),
      rapidScanCountThreshold: z.number().int().min(2).max(100),
      maxPlausibleTravelKmh: z.number().min(100).max(5000),
      minGeoAnomalyDistanceKm: z.number().min(20).max(10000),
      geoAnomalyWindowMinutes: z.number().int().min(5).max(2880),
      requireSupplyChainBeforeSale: z.boolean()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid threshold values", details: parsed.error.flatten() });
      return;
    }

    const updated = await updateDetectionThresholds(parsed.data, req.user!.id);
    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "DETECTION_THRESHOLDS_UPDATED",
      entityType: "SYSTEM_SETTINGS",
      entityId: "counterfeit_detection_thresholds",
      summary: `Updated counterfeit detection thresholds (rapid>=${updated.rapidScanCountThreshold}/${updated.rapidScanWindowMinutes}m, maxSpeed=${updated.maxPlausibleTravelKmh}km/h)`,
      metadata: updated as unknown as Record<string, unknown>,
      ipAddress: req.ip
    });

    res.json({ thresholds: updated });
  } catch (err) {
    console.error("[admin/settings PUT]", err);
    res.status(500).json({ error: "Failed to update detection thresholds" });
  }
});

export default router;

import crypto from "crypto";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client";
import { requireAuth, requireRole } from "../services/authService";
import { logAudit } from "../services/auditService";
import {
  computeProductHash,
  computeMetadataHash,
  normalizeDateStr,
  registerProductOnChainLocal,
  verifySubmittedRegistrationTx,
  recordSupplyChainEventOnChainLocal,
  verifySubmittedSupplyChainTx,
  revokeAuthenticationOnChainLocal,
  verifySubmittedRevocationTx,
  recordBlockchainTx,
  getDeploymentManifest
} from "../services/blockchainService";
import { generateAndStoreQrCode } from "../services/qrService";
import { LOCATION_ACCURACY_DISCLAIMER } from "../services/counterfeitEngine";

const router = Router();
router.use(requireAuth, requireRole("MANUFACTURER"));

function getMfgId(req: any): string {
  if (!req.user?.manufacturerId) {
    throw new Error("Manufacturer organization context missing for this account");
  }
  return req.user.manufacturerId;
}

router.get("/overview", async (req, res) => {
  try {
    const mfgId = getMfgId(req);

    const [serialCounts, verifyStats, recentTxs, recentAlerts, mfgRow] = await Promise.all([
      db.query(
        `SELECT
          COUNT(*)::int AS total_registered,
          COUNT(*) FILTER (WHERE status = 'ACTIVE' AND registered_on_chain = true)::int AS active_products,
          COUNT(*) FILTER (WHERE status = 'SUSPICIOUS')::int AS suspicious_products,
          COUNT(*) FILTER (WHERE status = 'PENDING_REGISTRATION' OR registered_on_chain = false)::int AS pending_registrations,
          COUNT(*) FILTER (WHERE status IN ('REVOKED', 'RECALLED'))::int AS revoked_products
        FROM product_serials
        WHERE manufacturer_id = $1`,
        [mfgId]
      ),
      db.query(
        `SELECT
          COUNT(*)::int AS total_scans,
          COUNT(*) FILTER (WHERE vr.result_status = 'VERIFIED')::int AS verified_scans,
          COUNT(*) FILTER (WHERE vr.result_status = 'SUSPICIOUS')::int AS suspicious_scans,
          COUNT(DISTINCT vr.product_serial_id) FILTER (WHERE vr.result_status = 'VERIFIED')::int AS verified_products
        FROM verification_records vr
        JOIN product_serials ps ON ps.id = vr.product_serial_id
        WHERE ps.manufacturer_id = $1`,
        [mfgId]
      ),
      db.query(
        `SELECT bt.*, ps.serial_number, ps.unique_product_id
         FROM blockchain_transactions bt
         LEFT JOIN product_serials ps ON ps.id = bt.product_serial_id
         WHERE bt.manufacturer_id = $1
         ORDER BY bt.tx_timestamp DESC
         LIMIT 8`,
        [mfgId]
      ),
      db.query(
        `SELECT fa.*, p.name AS product_name, p.brand
         FROM fraud_alerts fa
         JOIN product_serials ps ON ps.id = fa.product_serial_id
         JOIN products p ON p.id = ps.product_id
         WHERE ps.manufacturer_id = $1
         ORDER BY fa.detected_at DESC
         LIMIT 6`,
        [mfgId]
      ),
      db.query(`SELECT * FROM manufacturers WHERE id = $1`, [mfgId])
    ]);

    const sc = serialCounts.rows[0] || {};
    const vs = verifyStats.rows[0] || {};

    res.json({
      manufacturer: mfgRow.rows[0],
      stats: {
        totalRegisteredProducts: sc.total_registered ?? 0,
        activeProducts: sc.active_products ?? 0,
        verifiedProducts: vs.verified_products ?? 0,
        suspiciousProducts: sc.suspicious_products ?? 0,
        pendingRegistrations: sc.pending_registrations ?? 0,
        revokedProducts: sc.revoked_products ?? 0,
        totalConsumerScans: vs.total_scans ?? 0,
        verifiedScans: vs.verified_scans ?? 0,
        suspiciousScans: vs.suspicious_scans ?? 0
      },
      recentTransactions: recentTxs.rows,
      recentAlerts: recentAlerts.rows
    });
  } catch (err) {
    console.error("[mfg/overview]", err);
    res.status(500).json({ error: "Failed to load manufacturer dashboard" });
  }
});

// Company Profile
router.get("/profile", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const result = await db.query(`SELECT * FROM manufacturers WHERE id = $1`, [mfgId]);
    res.json(result.rows[0]);
  } catch (err) {
    console.error("[mfg/profile GET]", err);
    res.status(500).json({ error: "Failed to load company profile" });
  }
});

router.put("/profile", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const schema = z.object({
      companyName: z.string().min(2).max(200),
      countryOfOrigin: z.string().min(2).max(100),
      address: z.string().min(5).max(300),
      contactEmail: z.string().email(),
      contactPhone: z.string().min(5).max(60),
      website: z.string().max(255).optional().nullable(),
      logoUrl: z.string().max(500).optional().nullable(),
      walletAddress: z
        .string()
        .regex(/^0x[a-fA-F0-9]{40}$/)
        .optional()
        .nullable()
        .or(z.literal(""))
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid profile data", details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const updated = await db.query(
      `UPDATE manufacturers
       SET company_name = $1,
           country_of_origin = $2,
           address = $3,
           contact_email = $4,
           contact_phone = $5,
           website = $6,
           logo_url = COALESCE($7, logo_url),
           wallet_address = COALESCE(NULLIF($8, ''), wallet_address),
           updated_at = NOW()
       WHERE id = $9
       RETURNING *`,
      [
        d.companyName,
        d.countryOfOrigin,
        d.address,
        d.contactEmail,
        d.contactPhone,
        d.website || null,
        d.logoUrl ?? null,
        d.walletAddress ?? "",
        mfgId
      ]
    );

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "COMPANY_PROFILE_UPDATED",
      entityType: "MANUFACTURER",
      entityId: mfgId,
      summary: `Updated company profile for ${d.companyName}`,
      ipAddress: req.ip
    });

    res.json(updated.rows[0]);
  } catch (err) {
    console.error("[mfg/profile PUT]", err);
    res.status(500).json({ error: "Failed to update company profile" });
  }
});

// Product Catalog (SKUs / Product Lines)
router.get("/products", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const q = String(req.query.q || "").trim();
    const category = String(req.query.category || "").trim();

    const params: any[] = [mfgId];
    const where: string[] = ["p.manufacturer_id = $1"];
    if (q) {
      params.push(`%${q}%`);
      where.push(`(p.name ILIKE $${params.length} OR p.sku ILIKE $${params.length} OR p.brand ILIKE $${params.length})`);
    }
    if (category) {
      params.push(category);
      where.push(`p.category = $${params.length}`);
    }

    const result = await db.query(
      `SELECT p.*,
        (SELECT COUNT(*)::int FROM product_batches pb WHERE pb.product_id = p.id) AS batch_count,
        (SELECT COUNT(*)::int FROM product_serials ps WHERE ps.product_id = p.id) AS serial_count,
        (SELECT COUNT(*)::int FROM product_serials ps WHERE ps.product_id = p.id AND ps.registered_on_chain = true) AS on_chain_count
       FROM products p
       WHERE ${where.join(" AND ")}
       ORDER BY p.created_at DESC`,
      params
    );
    res.json({ products: result.rows });
  } catch (err) {
    console.error("[mfg/products GET]", err);
    res.status(500).json({ error: "Failed to load products" });
  }
});

router.post("/products", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const schema = z.object({
      sku: z.string().min(3).max(80),
      brand: z.string().min(2).max(140),
      name: z.string().min(2).max(220),
      model: z.string().min(1).max(140),
      category: z.string().min(2).max(100),
      volumeMl: z.string().max(60).optional(),
      countryOfOrigin: z.string().min(2).max(100),
      description: z.string().min(5).max(2000),
      ingredients: z.string().max(2000).optional(),
      imageUrl: z.string().max(500).optional()
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid product data", details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const id = crypto.randomUUID();
    const inserted = await db.query(
      `INSERT INTO products (
        id, manufacturer_id, sku, brand, name, model, category, volume_ml,
        country_of_origin, description, ingredients, image_url, status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'ACTIVE')
      RETURNING *`,
      [
        id,
        mfgId,
        d.sku.trim().toUpperCase(),
        d.brand.trim(),
        d.name.trim(),
        d.model.trim(),
        d.category.trim(),
        d.volumeMl?.trim() || null,
        d.countryOfOrigin.trim(),
        d.description.trim(),
        d.ingredients?.trim() || null,
        d.imageUrl?.trim() || "/uploads/default-serum.jpg"
      ]
    );

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "PRODUCT_CREATED",
      entityType: "PRODUCT",
      entityId: id,
      summary: `Created product line ${d.brand} ${d.name} (${d.sku})`,
      ipAddress: req.ip
    });

    res.status(201).json(inserted.rows[0]);
  } catch (err: any) {
    if (err?.code === "23505") {
      res.status(409).json({ error: "A product with this SKU already exists." });
      return;
    }
    console.error("[mfg/products POST]", err);
    res.status(500).json({ error: "Failed to create product" });
  }
});

router.put("/products/:id", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const schema = z.object({
      model: z.string().min(1).max(140).optional(),
      category: z.string().min(2).max(100).optional(),
      volumeMl: z.string().max(60).optional(),
      description: z.string().min(5).max(2000).optional(),
      ingredients: z.string().max(2000).optional(),
      imageUrl: z.string().max(500).optional(),
      status: z.enum(["ACTIVE", "DISCONTINUED", "RECALLED"]).optional()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid update fields" });
      return;
    }

    const d = parsed.data;
    // Note: Only permitted off-chain attributes are editable (brand/name/sku are hash-bound for registered units)
    const updated = await db.query(
      `UPDATE products
       SET model = COALESCE($1, model),
           category = COALESCE($2, category),
           volume_ml = COALESCE($3, volume_ml),
           description = COALESCE($4, description),
           ingredients = COALESCE($5, ingredients),
           image_url = COALESCE($6, image_url),
           status = COALESCE($7, status),
           updated_at = NOW()
       WHERE id = $8 AND manufacturer_id = $9
       RETURNING *`,
      [
        d.model ?? null,
        d.category ?? null,
        d.volumeMl ?? null,
        d.description ?? null,
        d.ingredients ?? null,
        d.imageUrl ?? null,
        d.status ?? null,
        req.params.id,
        mfgId
      ]
    );

    if (updated.rows.length === 0) {
      res.status(404).json({ error: "Product not found in your organization." });
      return;
    }

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "PRODUCT_UPDATED",
      entityType: "PRODUCT",
      entityId: req.params.id,
      summary: `Updated off-chain product metadata for ${updated.rows[0].sku}`,
      ipAddress: req.ip
    });

    res.json(updated.rows[0]);
  } catch (err) {
    console.error("[mfg/products PUT]", err);
    res.status(500).json({ error: "Failed to update product" });
  }
});

// Batches
router.get("/batches", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const result = await db.query(
      `SELECT pb.*, p.name AS product_name, p.brand, p.sku,
        (SELECT COUNT(*)::int FROM product_serials ps WHERE ps.batch_id = pb.id) AS issued_serials
       FROM product_batches pb
       JOIN products p ON p.id = pb.product_id
       WHERE pb.manufacturer_id = $1
       ORDER BY pb.created_at DESC`,
      [mfgId]
    );
    res.json({ batches: result.rows });
  } catch (err) {
    console.error("[mfg/batches GET]", err);
    res.status(500).json({ error: "Failed to fetch batches" });
  }
});

router.post("/batches", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const schema = z.object({
      productId: z.string().uuid(),
      batchNumber: z.string().min(3).max(100),
      manufacturingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      facilityLocation: z.string().min(2).max(200),
      quantityPlanned: z.number().int().min(1).max(100000).default(100),
      qualityCertificateRef: z.string().max(120).optional()
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid batch data", details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (new Date(d.expiryDate) <= new Date(d.manufacturingDate)) {
      res.status(400).json({ error: "Expiry date must be later than manufacturing date." });
      return;
    }

    const prodCheck = await db.query(
      `SELECT id FROM products WHERE id = $1 AND manufacturer_id = $2`,
      [d.productId, mfgId]
    );
    if (prodCheck.rows.length === 0) {
      res.status(404).json({ error: "Product not found in your organization." });
      return;
    }

    const id = crypto.randomUUID();
    const inserted = await db.query(
      `INSERT INTO product_batches (
        id, product_id, manufacturer_id, batch_number, manufacturing_date,
        expiry_date, facility_location, quantity_planned, quality_certificate_ref, status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'ACTIVE')
      RETURNING *`,
      [
        id,
        d.productId,
        mfgId,
        d.batchNumber.trim().toUpperCase(),
        d.manufacturingDate,
        d.expiryDate,
        d.facilityLocation.trim(),
        d.quantityPlanned,
        d.qualityCertificateRef?.trim() || null
      ]
    );

    res.status(201).json(inserted.rows[0]);
  } catch (err: any) {
    if (err?.code === "23505") {
      res.status(409).json({ error: "Batch number already exists." });
      return;
    }
    console.error("[mfg/batches POST]", err);
    res.status(500).json({ error: "Failed to create batch" });
  }
});

// Individual Physical Product Serials
router.get("/serials", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const q = String(req.query.q || "").trim();
    const status = String(req.query.status || "").trim();
    const params: any[] = [mfgId];
    const where: string[] = ["ps.manufacturer_id = $1"];

    if (q) {
      params.push(`%${q}%`);
      where.push(
        `(ps.serial_number ILIKE $${params.length} OR ps.unique_product_id ILIKE $${params.length} OR p.name ILIKE $${params.length} OR pb.batch_number ILIKE $${params.length})`
      );
    }
    if (status) {
      params.push(status);
      where.push(`ps.status = $${params.length}`);
    }

    const result = await db.query(
      `SELECT ps.*, p.sku, p.brand, p.name AS product_name, p.model, p.category, p.image_url,
              pb.batch_number, pb.manufacturing_date, pb.expiry_date, pb.facility_location,
              qr.id AS qr_id, qr.qr_code_token, qr.qr_image_data_url, qr.verification_url,
              qr.scan_count, qr.first_scanned_at, qr.last_scanned_at,
              (SELECT COUNT(*)::int FROM supply_chain_events sce WHERE sce.product_serial_id = ps.id) AS supply_chain_count,
              (SELECT COUNT(*)::int FROM fraud_alerts fa WHERE fa.product_serial_id = ps.id AND fa.investigation_status IN ('OPEN', 'INVESTIGATING')) AS open_alert_count
       FROM product_serials ps
       JOIN products p ON p.id = ps.product_id
       JOIN product_batches pb ON pb.id = ps.batch_id
       LEFT JOIN qr_codes qr ON qr.product_serial_id = ps.id
       WHERE ${where.join(" AND ")}
       ORDER BY ps.created_at DESC`,
      params
    );

    res.json({ serials: result.rows });
  } catch (err) {
    console.error("[mfg/serials GET]", err);
    res.status(500).json({ error: "Failed to load individual product identities" });
  }
});

router.post("/serials", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const schema = z.object({
      productId: z.string().uuid(),
      batchId: z.string().uuid(),
      serialNumber: z.string().min(4).max(100).optional(),
      uniqueProductId: z.string().min(4).max(100).optional()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid serial creation parameters" });
      return;
    }

    const d = parsed.data;
    const prodBatch = await db.query(
      `SELECT p.*, pb.batch_number, pb.manufacturing_date, pb.expiry_date
       FROM products p
       JOIN product_batches pb ON pb.product_id = p.id
       WHERE p.id = $1 AND pb.id = $2 AND p.manufacturer_id = $3`,
      [d.productId, d.batchId, mfgId]
    );
    if (prodBatch.rows.length === 0) {
      res.status(404).json({ error: "Product and batch combination not found for your organization." });
      return;
    }

    const pb = prodBatch.rows[0];
    const randSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
    const skuPrefix = pb.sku.replace(/[^A-Z0-9]/gi, "").slice(0, 6).toUpperCase();
    const serialNumber = (d.serialNumber?.trim() || `TC-${skuPrefix}-${new Date().getFullYear()}-${randSuffix}`).toUpperCase();
    const uniqueProductId = (d.uniqueProductId?.trim() || `PID-${skuPrefix}-${randSuffix}`).toUpperCase();

    const productHash = computeProductHash({
      uniqueProductId,
      serialNumber,
      batchNumber: pb.batch_number,
      sku: pb.sku,
      brand: pb.brand,
      productName: pb.name,
      manufacturerId: mfgId,
      manufacturingDate: normalizeDateStr(pb.manufacturing_date),
      expiryDate: normalizeDateStr(pb.expiry_date)
    });

    const id = crypto.randomUUID();
    const inserted = await db.query(
      `INSERT INTO product_serials (
        id, unique_product_id, serial_number, product_id, batch_id, manufacturer_id,
        product_hash, hash_algorithm, registered_on_chain, status, status_reason
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,'KECCAK256',false,'PENDING_REGISTRATION','Awaiting on-chain registration')
      RETURNING *`,
      [id, uniqueProductId, serialNumber, d.productId, d.batchId, mfgId, productHash]
    );

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "PRODUCT_SERIAL_CREATED",
      entityType: "PRODUCT_SERIAL",
      entityId: id,
      summary: `Generated unique identity ${serialNumber} (${uniqueProductId}) with Keccak-256 hash`,
      metadata: { serialNumber, uniqueProductId, productHash },
      ipAddress: req.ip
    });

    res.status(201).json({
      ...inserted.rows[0],
      batch_number: pb.batch_number,
      manufacturing_date: normalizeDateStr(pb.manufacturing_date),
      expiry_date: normalizeDateStr(pb.expiry_date),
      product_name: pb.name,
      brand: pb.brand,
      sku: pb.sku
    });
  } catch (err: any) {
    if (err?.code === "23505") {
      res.status(409).json({ error: "Duplicate serial number or unique product ID." });
      return;
    }
    console.error("[mfg/serials POST]", err);
    res.status(500).json({ error: "Failed to create product serial identity" });
  }
});

router.get("/serials/:id", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const resDb = await db.query(
      `SELECT ps.*, p.sku, p.brand, p.name AS product_name, p.model, p.category, p.image_url,
              pb.batch_number, pb.manufacturing_date, pb.expiry_date, pb.facility_location,
              qr.qr_code_token, qr.verification_url, qr.qr_image_data_url, qr.payload_json,
              qr.scan_count, qr.first_scanned_at, qr.last_scanned_at
       FROM product_serials ps
       JOIN products p ON p.id = ps.product_id
       JOIN product_batches pb ON pb.id = ps.batch_id
       LEFT JOIN qr_codes qr ON qr.product_serial_id = ps.id
       WHERE ps.id = $1 AND ps.manufacturer_id = $2`,
      [req.params.id, mfgId]
    );
    if (resDb.rows.length === 0) {
      res.status(404).json({ error: "Product serial not found." });
      return;
    }

    const [events, txs, scans, alerts] = await Promise.all([
      db.query(
        `SELECT * FROM supply_chain_events WHERE product_serial_id = $1 ORDER BY event_timestamp ASC`,
        [req.params.id]
      ),
      db.query(
        `SELECT * FROM blockchain_transactions WHERE product_serial_id = $1 ORDER BY block_number DESC`,
        [req.params.id]
      ),
      db.query(
        `SELECT vr.*, sl.city, sl.country FROM verification_records vr
         LEFT JOIN scan_locations sl ON sl.verification_record_id = vr.id
         WHERE vr.product_serial_id = $1 ORDER BY vr.verified_at DESC LIMIT 20`,
        [req.params.id]
      ),
      db.query(
        `SELECT * FROM fraud_alerts WHERE product_serial_id = $1 ORDER BY detected_at DESC`,
        [req.params.id]
      )
    ]);

    res.json({
      serial: resDb.rows[0],
      supplyChainEvents: events.rows,
      transactions: txs.rows,
      verifications: scans.rows,
      fraudAlerts: alerts.rows
    });
  } catch (err) {
    console.error("[mfg/serials/:id]", err);
    res.status(500).json({ error: "Failed to load serial details" });
  }
});

// Blockchain Registration (MetaMask tx verification OR authorized local Hardhat signer fallback)
router.post("/serials/:id/register-blockchain", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const serialRes = await db.query(
      `SELECT ps.*, p.sku, p.brand, p.name AS product_name,
              pb.batch_number, pb.manufacturing_date, pb.expiry_date,
              m.wallet_address AS mfg_wallet, m.verification_status AS mfg_status
       FROM product_serials ps
       JOIN products p ON p.id = ps.product_id
       JOIN product_batches pb ON pb.id = ps.batch_id
       JOIN manufacturers m ON m.id = ps.manufacturer_id
       WHERE ps.id = $1 AND ps.manufacturer_id = $2`,
      [req.params.id, mfgId]
    );

    if (serialRes.rows.length === 0) {
      res.status(404).json({ error: "Product serial not found." });
      return;
    }

    const row = serialRes.rows[0];
    if (row.mfg_status !== "APPROVED") {
      res.status(403).json({ error: "Manufacturer organization must be APPROVED before on-chain registration." });
      return;
    }
    if (row.registered_on_chain) {
      res.status(409).json({ error: "This product serial is already registered on the blockchain." });
      return;
    }

    const mode = req.body?.mode || (req.body?.txHash ? "metamask" : "local_signer");
    let txHash: string;
    let blockNumber: number;
    let fromWallet: string;
    let gasUsed: string;

    if (mode === "metamask") {
      if (!req.body?.txHash || !/^0x[a-fA-F0-9]{64}$/.test(req.body.txHash)) {
        res.status(400).json({ error: "Valid MetaMask transaction hash (txHash) is required." });
        return;
      }
      const verified = await verifySubmittedRegistrationTx({
        txHash: req.body.txHash,
        expectedSerialNumber: row.serial_number,
        expectedProductHash: row.product_hash
      });
      txHash = verified.txHash;
      blockNumber = verified.blockNumber;
      fromWallet = verified.fromWallet;
      gasUsed = verified.gasUsed;

      await recordBlockchainTx({
        txHash,
        blockNumber,
        fromWallet,
        contractName: "ProductRegistry",
        contractAddress: verified.contractAddress,
        eventType: "ProductRegistered",
        gasUsed,
        productSerialId: row.id,
        manufacturerId: mfgId,
        payloadSummary: {
          uniqueProductId: row.unique_product_id,
          serialNumber: row.serial_number,
          batchNumber: row.batch_number,
          productHash: row.product_hash,
          signingMode: "MetaMask"
        }
      });
    } else {
      const mfgWallet = row.mfg_wallet;
      if (!mfgWallet) {
        res.status(400).json({
          error: "No authorized Ethereum wallet address is linked to this manufacturer."
        });
        return;
      }
      const receipt = await registerProductOnChainLocal({
        walletAddress: mfgWallet,
        uniqueProductId: row.unique_product_id,
        serialNumber: row.serial_number,
        batchNumber: row.batch_number,
        productHash: row.product_hash,
        manufacturingDate: normalizeDateStr(row.manufacturing_date),
        expiryDate: normalizeDateStr(row.expiry_date),
        productSerialId: row.id,
        manufacturerId: mfgId
      });
      txHash = receipt.txHash;
      blockNumber = receipt.blockNumber;
      fromWallet = receipt.wallet;
      gasUsed = receipt.gasUsed;
    }

    const regId = `BLK-${blockNumber}-${row.serial_number}`;
    const updated = await db.query(
      `UPDATE product_serials
       SET registered_on_chain = true,
           blockchain_registration_id = $1,
           blockchain_tx_hash = $2,
           blockchain_block_number = $3,
           registered_wallet = $4,
           registered_at = NOW(),
           status = 'ACTIVE',
           status_reason = 'Registered and verified on ProductRegistry smart contract',
           updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [regId, txHash, blockNumber, fromWallet, row.id]
    );

    // Automatically generate unique QR code right upon confirmed on-chain registration
    const qrCode = await generateAndStoreQrCode({
      productSerialId: row.id,
      uniqueProductId: row.unique_product_id,
      serialNumber: row.serial_number,
      batchNumber: row.batch_number,
      productHash: row.product_hash
    });

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "PRODUCT_REGISTERED_ON_CHAIN",
      entityType: "PRODUCT_SERIAL",
      entityId: row.id,
      summary: `Registered ${row.serial_number} on ProductRegistry (block #${blockNumber})`,
      metadata: { txHash, blockNumber, fromWallet, mode },
      ipAddress: req.ip
    });

    res.json({
      serial: updated.rows[0],
      qrCode,
      transaction: { txHash, blockNumber, fromWallet, gasUsed }
    });
  } catch (err: any) {
    console.error("[mfg/register-blockchain]", err);
    res.status(400).json({
      error: err?.shortMessage || err?.message || "Blockchain registration failed"
    });
  }
});

// QR Code Management
router.post("/serials/:id/qr", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const serialRes = await db.query(
      `SELECT ps.*, pb.batch_number
       FROM product_serials ps
       JOIN product_batches pb ON pb.id = ps.batch_id
       WHERE ps.id = $1 AND ps.manufacturer_id = $2`,
      [req.params.id, mfgId]
    );
    if (serialRes.rows.length === 0) {
      res.status(404).json({ error: "Product serial not found." });
      return;
    }

    const row = serialRes.rows[0];
    const qr = await generateAndStoreQrCode({
      productSerialId: row.id,
      uniqueProductId: row.unique_product_id,
      serialNumber: row.serial_number,
      batchNumber: row.batch_number,
      productHash: row.product_hash
    });

    res.json(qr);
  } catch (err) {
    console.error("[mfg/serials/:id/qr]", err);
    res.status(500).json({ error: "Failed to generate QR code" });
  }
});

router.get("/qr-codes", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const result = await db.query(
      `SELECT qr.*, ps.serial_number, ps.unique_product_id, ps.status AS serial_status,
              ps.registered_on_chain, ps.blockchain_tx_hash, ps.product_hash,
              p.brand, p.name AS product_name, p.sku, p.volume_ml,
              pb.batch_number, pb.manufacturing_date, pb.expiry_date,
              m.company_name,
              (SELECT COUNT(*)::int FROM fraud_alerts fa WHERE fa.product_serial_id = ps.id AND fa.investigation_status IN ('OPEN', 'INVESTIGATING')) AS duplicate_alert_count
       FROM qr_codes qr
       JOIN product_serials ps ON ps.id = qr.product_serial_id
       JOIN products p ON p.id = ps.product_id
       JOIN product_batches pb ON pb.id = ps.batch_id
       JOIN manufacturers m ON m.id = ps.manufacturer_id
       WHERE ps.manufacturer_id = $1
       ORDER BY qr.created_at DESC`,
      [mfgId]
    );
    res.json({ qrCodes: result.rows });
  } catch (err) {
    console.error("[mfg/qr-codes]", err);
    res.status(500).json({ error: "Failed to load QR codes" });
  }
});

// Supply Chain Tracking
router.get("/supply-chain", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const serialId = String(req.query.serialId || "").trim();
    const params: any[] = [mfgId];
    let filter = "";
    if (serialId) {
      params.push(serialId);
      filter = ` AND ps.id = $2`;
    }

    const result = await db.query(
      `SELECT sce.*, ps.serial_number, ps.unique_product_id, p.name AS product_name, p.brand, pb.batch_number
       FROM supply_chain_events sce
       JOIN product_serials ps ON ps.id = sce.product_serial_id
       JOIN products p ON p.id = ps.product_id
       JOIN product_batches pb ON pb.id = ps.batch_id
       WHERE ps.manufacturer_id = $1 ${filter}
       ORDER BY sce.event_timestamp DESC, sce.created_at DESC`,
      params
    );
    res.json({ events: result.rows });
  } catch (err) {
    console.error("[mfg/supply-chain GET]", err);
    res.status(500).json({ error: "Failed to load supply chain events" });
  }
});

router.post("/serials/:id/supply-chain", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const schema = z.object({
      eventType: z.enum([
        "MANUFACTURED",
        "PACKAGED",
        "TRANSFERRED_TO_DISTRIBUTOR",
        "RECEIVED_BY_DISTRIBUTOR",
        "TRANSFERRED_TO_RETAILER",
        "RECEIVED_BY_RETAILER",
        "AVAILABLE_FOR_SALE",
        "RECALL_INITIATED"
      ]),
      actorOrganization: z.string().min(2).max(200),
      actorRole: z.string().min(2).max(64).default("Manufacturer"),
      location: z.string().min(2).max(200),
      notes: z.string().max(1000).optional(),
      txHash: z.string().optional(),
      mode: z.enum(["metamask", "local_signer"]).optional()
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid supply chain event data", details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const serialRes = await db.query(
      `SELECT ps.*, m.wallet_address AS mfg_wallet
       FROM product_serials ps
       JOIN manufacturers m ON m.id = ps.manufacturer_id
       WHERE ps.id = $1 AND ps.manufacturer_id = $2`,
      [req.params.id, mfgId]
    );
    if (serialRes.rows.length === 0) {
      res.status(404).json({ error: "Product serial not found." });
      return;
    }

    const serialRow = serialRes.rows[0];
    if (!serialRow.registered_on_chain) {
      res.status(400).json({
        error: "Register this product on the blockchain before recording on-chain supply chain events."
      });
      return;
    }

    const metadataHash = computeMetadataHash({
      serialNumber: serialRow.serial_number,
      eventType: d.eventType,
      actorOrganization: d.actorOrganization,
      location: d.location,
      notes: d.notes || "",
      ts: Date.now()
    });

    let txHash: string;
    let blockNumber: number;
    const mode = d.mode || (d.txHash ? "metamask" : "local_signer");

    if (mode === "metamask" && d.txHash) {
      const verified = await verifySubmittedSupplyChainTx({
        txHash: d.txHash,
        expectedSerialNumber: serialRow.serial_number
      });
      txHash = verified.txHash;
      blockNumber = verified.blockNumber;

      await recordBlockchainTx({
        txHash,
        blockNumber,
        fromWallet: verified.fromWallet,
        contractName: "SupplyChainTracker",
        contractAddress: verified.contractAddress,
        eventType: `SupplyChain:${d.eventType}`,
        gasUsed: verified.gasUsed,
        productSerialId: serialRow.id,
        manufacturerId: mfgId,
        payloadSummary: {
          serialNumber: serialRow.serial_number,
          eventType: d.eventType,
          actorOrganization: d.actorOrganization,
          location: d.location
        }
      });
    } else {
      const receipt = await recordSupplyChainEventOnChainLocal({
        walletAddress: serialRow.mfg_wallet,
        serialNumber: serialRow.serial_number,
        eventType: d.eventType,
        actorOrganization: d.actorOrganization,
        location: d.location,
        metadataHash,
        notes: d.notes || "",
        productSerialId: serialRow.id,
        manufacturerId: mfgId
      });
      txHash = receipt.txHash;
      blockNumber = receipt.blockNumber;
    }

    const eventId = crypto.randomUUID();
    const inserted = await db.query(
      `INSERT INTO supply_chain_events (
        id, product_serial_id, event_type, actor_organization, actor_role,
        location, notes, metadata_hash, blockchain_tx_hash, blockchain_block_number,
        recorded_by, event_timestamp
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())
      RETURNING *`,
      [
        eventId,
        serialRow.id,
        d.eventType,
        d.actorOrganization,
        d.actorRole,
        d.location,
        d.notes || null,
        metadataHash,
        txHash,
        blockNumber,
        req.user!.id
      ]
    );

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "SUPPLY_CHAIN_EVENT_RECORDED",
      entityType: "SUPPLY_CHAIN_EVENT",
      entityId: eventId,
      summary: `Recorded ${d.eventType} for ${serialRow.serial_number} at ${d.location}`,
      metadata: { txHash, blockNumber, eventType: d.eventType },
      ipAddress: req.ip
    });

    res.status(201).json(inserted.rows[0]);
  } catch (err: any) {
    console.error("[mfg/supply-chain POST]", err);
    res.status(400).json({
      error: err?.shortMessage || err?.message || "Failed to record supply chain event"
    });
  }
});

// Blockchain Transactions
router.get("/transactions", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const result = await db.query(
      `SELECT bt.*, ps.serial_number, ps.unique_product_id, p.name AS product_name
       FROM blockchain_transactions bt
       LEFT JOIN product_serials ps ON ps.id = bt.product_serial_id
       LEFT JOIN products p ON p.id = ps.product_id
       WHERE bt.manufacturer_id = $1
       ORDER BY bt.block_number DESC, bt.tx_timestamp DESC`,
      [mfgId]
    );
    res.json({ transactions: result.rows });
  } catch (err) {
    console.error("[mfg/transactions]", err);
    res.status(500).json({ error: "Failed to load blockchain transactions" });
  }
});

// Verification Analytics
router.get("/analytics", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const [perProduct, recentScans, statusDist] = await Promise.all([
      db.query(
        `SELECT p.id, p.sku, p.brand, p.name,
                COUNT(DISTINCT ps.id)::int AS total_units,
                COUNT(vr.id)::int AS total_scans,
                COUNT(vr.id) FILTER (WHERE vr.result_status = 'VERIFIED')::int AS verified_scans,
                COUNT(vr.id) FILTER (WHERE vr.result_status = 'SUSPICIOUS')::int AS suspicious_scans,
                MIN(vr.verified_at) AS first_scan_at,
                MAX(vr.verified_at) AS latest_scan_at
         FROM products p
         LEFT JOIN product_serials ps ON ps.product_id = p.id
         LEFT JOIN verification_records vr ON vr.product_serial_id = ps.id
         WHERE p.manufacturer_id = $1
         GROUP BY p.id
         ORDER BY total_scans DESC`,
        [mfgId]
      ),
      db.query(
        `SELECT vr.id, vr.result_status, vr.verification_method, vr.explanation, vr.risk_score,
                vr.verified_at, ps.serial_number, ps.unique_product_id,
                p.name AS product_name, p.brand,
                sl.city, sl.country
         FROM verification_records vr
         JOIN product_serials ps ON ps.id = vr.product_serial_id
         JOIN products p ON p.id = ps.product_id
         LEFT JOIN scan_locations sl ON sl.verification_record_id = vr.id
         WHERE ps.manufacturer_id = $1
         ORDER BY vr.verified_at DESC
         LIMIT 50`,
        [mfgId]
      ),
      db.query(
        `SELECT vr.result_status AS status, COUNT(*)::int AS count
         FROM verification_records vr
         JOIN product_serials ps ON ps.id = vr.product_serial_id
         WHERE ps.manufacturer_id = $1
         GROUP BY vr.result_status`,
        [mfgId]
      )
    ]);

    res.json({
      productAnalytics: perProduct.rows,
      recentScans: recentScans.rows,
      statusDistribution: statusDist.rows,
      locationDisclaimer: LOCATION_ACCURACY_DISCLAIMER
    });
  } catch (err) {
    console.error("[mfg/analytics]", err);
    res.status(500).json({ error: "Failed to load verification analytics" });
  }
});

// Recall Management
router.get("/recalls", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const result = await db.query(
      `SELECT pr.*, ps.serial_number, ps.unique_product_id, pb.batch_number,
              p.name AS product_name, p.brand, u.full_name AS requested_by_name
       FROM product_recalls pr
       LEFT JOIN product_serials ps ON ps.id = pr.product_serial_id
       LEFT JOIN product_batches pb ON pb.id = COALESCE(pr.batch_id, ps.batch_id)
       LEFT JOIN products p ON p.id = COALESCE(ps.product_id, pb.product_id)
       JOIN users u ON u.id = pr.requested_by
       WHERE pr.manufacturer_id = $1
       ORDER BY pr.requested_at DESC`,
      [mfgId]
    );
    res.json({ recalls: result.rows });
  } catch (err) {
    console.error("[mfg/recalls GET]", err);
    res.status(500).json({ error: "Failed to load recalls" });
  }
});

router.post("/recalls", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const schema = z.object({
      scope: z.enum(["SINGLE_SERIAL", "BATCH"]),
      productSerialId: z.string().uuid().optional(),
      batchId: z.string().uuid().optional(),
      reason: z.string().min(8).max(1000),
      severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("HIGH"),
      executeImmediately: z.boolean().optional(),
      txHash: z.string().optional()
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid recall request", details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (d.scope === "SINGLE_SERIAL" && !d.productSerialId) {
      res.status(400).json({ error: "productSerialId is required for SINGLE_SERIAL recall." });
      return;
    }
    if (d.scope === "BATCH" && !d.batchId) {
      res.status(400).json({ error: "batchId is required for BATCH recall." });
      return;
    }

    let affectedCount = 1;
    if (d.scope === "SINGLE_SERIAL") {
      const check = await db.query(
        `SELECT id FROM product_serials WHERE id = $1 AND manufacturer_id = $2`,
        [d.productSerialId, mfgId]
      );
      if (check.rows.length === 0) {
        res.status(404).json({ error: "Serial not found in your organization." });
        return;
      }
    } else {
      const check = await db.query(
        `SELECT COUNT(*)::int AS cnt FROM product_serials WHERE batch_id = $1 AND manufacturer_id = $2`,
        [d.batchId, mfgId]
      );
      affectedCount = Math.max(check.rows[0]?.cnt ?? 0, 1);
    }

    const recallId = crypto.randomUUID();
    const recallCode = `RCL-${new Date().getFullYear()}-${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const inserted = await db.query(
      `INSERT INTO product_recalls (
        id, recall_code, manufacturer_id, product_serial_id, batch_id,
        scope, reason, severity, status, requested_by, affected_count
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'REQUESTED',$9,$10)
      RETURNING *`,
      [
        recallId,
        recallCode,
        mfgId,
        d.productSerialId || null,
        d.batchId || null,
        d.scope,
        d.reason.trim(),
        d.severity,
        req.user!.id,
        affectedCount
      ]
    );

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "PRODUCT_RECALL_REQUESTED",
      entityType: "PRODUCT_RECALL",
      entityId: recallId,
      summary: `Requested recall ${recallCode} (${d.scope}, ${d.severity}): ${d.reason}`,
      ipAddress: req.ip
    });

    res.status(201).json(inserted.rows[0]);
  } catch (err) {
    console.error("[mfg/recalls POST]", err);
    res.status(500).json({ error: "Failed to create recall request" });
  }
});

// Execute an approved (or owner-authorized) recall revocation on-chain
router.post("/recalls/:id/execute", async (req, res) => {
  try {
    const mfgId = getMfgId(req);
    const recallRes = await db.query(
      `SELECT pr.*, m.wallet_address AS mfg_wallet
       FROM product_recalls pr
       JOIN manufacturers m ON m.id = pr.manufacturer_id
       WHERE pr.id = $1 AND pr.manufacturer_id = $2`,
      [req.params.id, mfgId]
    );

    if (recallRes.rows.length === 0) {
      res.status(404).json({ error: "Recall record not found." });
      return;
    }

    const recall = recallRes.rows[0];
    if (recall.status === "EXECUTED") {
      res.status(409).json({ error: "This recall has already been executed on-chain." });
      return;
    }

    const targetSerialsRes =
      recall.scope === "SINGLE_SERIAL"
        ? await db.query(
            `SELECT * FROM product_serials WHERE id = $1 AND manufacturer_id = $2`,
            [recall.product_serial_id, mfgId]
          )
        : await db.query(
            `SELECT * FROM product_serials WHERE batch_id = $1 AND manufacturer_id = $2`,
            [recall.batch_id, mfgId]
          );

    let lastTxHash: string | null = null;
    const manifest = getDeploymentManifest();

    for (const s of targetSerialsRes.rows) {
      let txHash: string | null = null;
      if (s.registered_on_chain) {
        if (req.body?.txHash && recall.scope === "SINGLE_SERIAL") {
          const verified = await verifySubmittedRevocationTx({
            txHash: req.body.txHash,
            expectedSerialNumber: s.serial_number
          });
          txHash = verified.txHash;
          await recordBlockchainTx({
            txHash: verified.txHash,
            blockNumber: verified.blockNumber,
            fromWallet: verified.fromWallet,
            contractName: "AuthenticationManager",
            contractAddress: manifest.contracts.AuthenticationManager.address,
            eventType: "AuthenticationRevoked",
            gasUsed: verified.gasUsed,
            productSerialId: s.id,
            manufacturerId: mfgId,
            payloadSummary: { serialNumber: s.serial_number, reason: recall.reason, recallCode: recall.recall_code }
          });
        } else {
          const r = await revokeAuthenticationOnChainLocal({
            walletAddress: recall.mfg_wallet,
            serialNumber: s.serial_number,
            reason: `Recall ${recall.recall_code}: ${recall.reason}`,
            productSerialId: s.id,
            manufacturerId: mfgId
          });
          txHash = r.txHash;
        }
        lastTxHash = txHash;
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
        [`Recall ${recall.recall_code}: ${recall.reason}`, req.user!.id, txHash, s.id]
      );
    }

    if (recall.scope === "BATCH" && recall.batch_id) {
      await db.query(`UPDATE product_batches SET status = 'RECALLED', updated_at = NOW() WHERE id = $1`, [
        recall.batch_id
      ]);
    }

    const updated = await db.query(
      `UPDATE product_recalls
       SET status = 'EXECUTED',
           revocation_tx_hash = $1,
           executed_at = NOW(),
           updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [lastTxHash, recall.id]
    );

    await logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: "PRODUCT_RECALL_EXECUTED",
      entityType: "PRODUCT_RECALL",
      entityId: recall.id,
      summary: `Executed recall ${recall.recall_code} and revoked ${targetSerialsRes.rows.length} product unit(s) on-chain`,
      metadata: { revocationTxHash: lastTxHash, count: targetSerialsRes.rows.length },
      ipAddress: req.ip
    });

    res.json({
      recall: updated.rows[0],
      revokedCount: targetSerialsRes.rows.length,
      txHash: lastTxHash
    });
  } catch (err: any) {
    console.error("[mfg/recalls/:id/execute]", err);
    res.status(400).json({
      error: err?.shortMessage || err?.message || "Failed to execute on-chain recall revocation"
    });
  }
});

export default router;

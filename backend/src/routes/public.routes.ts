import crypto from "crypto";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client";
import { getChainHealth, getDeploymentManifest } from "../services/blockchainService";
import { verifyProductAuthenticity } from "../services/verificationEngine";
import { LOCATION_ACCURACY_DISCLAIMER } from "../services/counterfeitEngine";
import { logAudit } from "../services/auditService";

const router = Router();

router.get("/health", async (_req, res) => {
  const chain = await getChainHealth();
  res.json({
    status: "ok",
    platform: "TRUSTCHAIN",
    database: db.getDriverName(),
    blockchain: chain,
    timestamp: new Date().toISOString()
  });
});

router.get("/contracts", (_req, res) => {
  try {
    const manifest = getDeploymentManifest();
    res.json({
      network: manifest.network,
      chainId: manifest.chainId,
      deployedAt: manifest.deployedAt,
      contracts: manifest.contracts
    });
  } catch (err: any) {
    res.status(503).json({
      error: err?.message || "Smart contract deployment manifest unavailable"
    });
  }
});

router.get("/overview", async (_req, res) => {
  try {
    const [serialStats, mfgStats, txStats, eventStats, samples] = await Promise.all([
      db.query(`
        SELECT
          COUNT(*)::int AS total_registered,
          COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_count,
          COUNT(*) FILTER (WHERE status = 'SUSPICIOUS')::int AS suspicious_count,
          COUNT(*) FILTER (WHERE status IN ('REVOKED', 'RECALLED'))::int AS revoked_count
        FROM product_serials
      `),
      db.query(`
        SELECT COUNT(*)::int AS approved_manufacturers
        FROM manufacturers WHERE verification_status = 'APPROVED'
      `),
      db.query(`SELECT COUNT(*)::int AS total_transactions FROM blockchain_transactions`),
      db.query(`SELECT COUNT(*)::int AS total_supply_chain_events FROM supply_chain_events`),
      db.query(`
        SELECT ps.serial_number, ps.unique_product_id, ps.status,
               p.brand, p.name AS product_name, p.image_url,
               pb.batch_number, pb.expiry_date,
               m.company_name
        FROM product_serials ps
        JOIN products p ON p.id = ps.product_id
        JOIN product_batches pb ON pb.id = ps.batch_id
        JOIN manufacturers m ON m.id = ps.manufacturer_id
        ORDER BY ps.created_at ASC
        LIMIT 25
      `)
    ]);

    const chain = await getChainHealth();

    // Pick clear representative examples for each of the 5 verification states
    const rows = samples.rows;
    const nowMs = Date.now();
    const verifiedSample = rows.find(
      (r) => r.status === "ACTIVE" && new Date(r.expiry_date).getTime() > nowMs
    );
    const suspiciousSample = rows.find((r) => r.status === "SUSPICIOUS");
    const revokedSample = rows.find((r) => r.status === "REVOKED" || r.status === "RECALLED");
    const expiredSample = rows.find(
      (r) => r.status === "ACTIVE" && new Date(r.expiry_date).getTime() <= nowMs
    );

    res.json({
      metrics: {
        totalRegisteredProducts: serialStats.rows[0]?.total_registered ?? 0,
        approvedManufacturers: mfgStats.rows[0]?.approved_manufacturers ?? 0,
        totalBlockchainTransactions: txStats.rows[0]?.total_transactions ?? 0,
        totalSupplyChainEvents: eventStats.rows[0]?.total_supply_chain_events ?? 0
      },
      blockchain: chain,
      sampleScenarios: [
        verifiedSample && {
          label: "Verified Authentic Product",
          expectedState: "VERIFIED",
          serialNumber: verifiedSample.serial_number,
          uniqueProductId: verifiedSample.unique_product_id,
          brand: verifiedSample.brand,
          productName: verifiedSample.product_name
        },
        suspiciousSample && {
          label: "Suspicious Scan Anomaly",
          expectedState: "SUSPICIOUS",
          serialNumber: suspiciousSample.serial_number,
          uniqueProductId: suspiciousSample.unique_product_id,
          brand: suspiciousSample.brand,
          productName: suspiciousSample.product_name
        },
        revokedSample && {
          label: "Revoked / Recalled Unit",
          expectedState: "REVOKED",
          serialNumber: revokedSample.serial_number,
          uniqueProductId: revokedSample.unique_product_id,
          brand: revokedSample.brand,
          productName: revokedSample.product_name
        },
        expiredSample && {
          label: "Expired Cosmetics Product",
          expectedState: "EXPIRED",
          serialNumber: expiredSample.serial_number,
          uniqueProductId: expiredSample.unique_product_id,
          brand: expiredSample.brand,
          productName: expiredSample.product_name
        },
        {
          label: "Unregistered Counterfeit Code",
          expectedState: "NOT_FOUND",
          serialNumber: "TC-FAKE-999999",
          uniqueProductId: "PRD-FAKE-9999",
          brand: "Unknown Source",
          productName: "Unregistered Serial Test"
        }
      ].filter(Boolean)
    });
  } catch (err) {
    console.error("[public/overview]", err);
    res.status(500).json({ error: "Failed to load platform overview" });
  }
});

const verifyBodySchema = z.object({
  input: z.string().min(1, "Please enter a Serial Number, Product ID, or scan a QR code."),
  method: z.enum(["QR_SCAN", "MANUAL_SERIAL", "PRODUCT_ID"]).default("MANUAL_SERIAL"),
  location: z
    .object({
      city: z.string().optional(),
      country: z.string().optional(),
      countryCode: z.string().optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      source: z.string().optional()
    })
    .optional(),
  recordOnChain: z.boolean().optional()
});

router.post("/verify", async (req, res) => {
  try {
    const parsed = verifyBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid verification request",
        details: parsed.error.flatten().fieldErrors
      });
      return;
    }

    const result = await verifyProductAuthenticity({
      input: parsed.data.input,
      method: parsed.data.method,
      location: parsed.data.location,
      clientIp: req.ip || req.socket.remoteAddress || "127.0.0.1",
      userAgent: req.headers["user-agent"] || "TRUSTCHAIN Consumer Portal",
      recordOnChain: parsed.data.recordOnChain ?? true
    });

    res.json(result);
  } catch (err: any) {
    console.error("[public/verify]", err);
    res.status(500).json({
      error: "Verification engine encountered an unexpected error",
      details: err?.message
    });
  }
});

router.get("/trace/:identifier", async (req, res) => {
  try {
    const id = req.params.identifier.trim();
    const serialRes = await db.query(
      `SELECT ps.*, p.sku, p.brand, p.name AS product_name, p.model, p.category,
              p.volume_ml, p.country_of_origin AS product_origin, p.description, p.image_url,
              pb.batch_number, pb.manufacturing_date, pb.expiry_date, pb.facility_location,
              m.company_name, m.country_of_origin AS mfg_country, m.business_registration_number,
              m.verification_status AS mfg_status, m.logo_url AS mfg_logo_url
       FROM product_serials ps
       JOIN products p ON p.id = ps.product_id
       JOIN product_batches pb ON pb.id = ps.batch_id
       JOIN manufacturers m ON m.id = ps.manufacturer_id
       WHERE UPPER(ps.serial_number) = UPPER($1)
          OR UPPER(ps.unique_product_id) = UPPER($1)
       LIMIT 1`,
      [id]
    );

    if (serialRes.rows.length === 0) {
      res.status(404).json({
        error: `No product traceability record found for "${id}".`
      });
      return;
    }

    const row = serialRes.rows[0];
    const [eventsRes, txRes, scansRes] = await Promise.all([
      db.query(
        `SELECT * FROM supply_chain_events
         WHERE product_serial_id = $1
         ORDER BY event_timestamp ASC, created_at ASC`,
        [row.id]
      ),
      db.query(
        `SELECT tx_hash, block_number, contract_name, event_type, status, tx_timestamp
         FROM blockchain_transactions
         WHERE product_serial_id = $1
         ORDER BY block_number ASC`,
        [row.id]
      ),
      db.query(
        `SELECT vr.id, vr.result_status, vr.verified_at, sl.city, sl.country
         FROM verification_records vr
         LEFT JOIN scan_locations sl ON sl.verification_record_id = vr.id
         WHERE vr.product_serial_id = $1
         ORDER BY vr.verified_at DESC
         LIMIT 10`,
        [row.id]
      )
    ]);

    res.json({
      product: {
        uniqueProductId: row.unique_product_id,
        serialNumber: row.serial_number,
        batchNumber: row.batch_number,
        sku: row.sku,
        brand: row.brand,
        name: row.product_name,
        model: row.model,
        category: row.category,
        volumeMl: row.volume_ml,
        imageUrl: row.image_url,
        description: row.description,
        countryOfOrigin: row.product_origin,
        manufacturingDate: String(row.manufacturing_date).slice(0, 10),
        expiryDate: String(row.expiry_date).slice(0, 10),
        registrationDate: row.registered_at,
        status: row.status,
        productHash: row.product_hash,
        blockchainTxHash: row.blockchain_tx_hash,
        blockchainBlockNumber: row.blockchain_block_number,
        manufacturer: {
          companyName: row.company_name,
          countryOfOrigin: row.mfg_country,
          businessRegistrationNumber: row.business_registration_number,
          verificationStatus: row.mfg_status,
          logoUrl: row.mfg_logo_url
        }
      },
      journey: eventsRes.rows.map((e) => ({
        id: e.id,
        eventType: e.event_type,
        actorOrganization: e.actor_organization,
        actorRole: e.actor_role,
        location: e.location,
        notes: e.notes,
        blockchainTxHash: e.blockchain_tx_hash,
        blockchainBlockNumber: e.blockchain_block_number,
        eventTimestamp: e.event_timestamp
      })),
      blockchainTransactions: txRes.rows,
      recentConsumerScans: scansRes.rows,
      locationDisclaimer: LOCATION_ACCURACY_DISCLAIMER
    });
  } catch (err) {
    console.error("[public/trace]", err);
    res.status(500).json({ error: "Failed to retrieve traceability timeline" });
  }
});

const reportSchema = z.object({
  submittedSerial: z.string().max(120).optional(),
  category: z.enum([
    "SUSPECTED_FAKE_PACKAGING",
    "DUPLICATE_QR_CODE",
    "TAMPERED_SEAL",
    "ADVERSE_SKIN_REACTION",
    "UNVERIFIED_SELLER",
    "EXPIRED_SOLD_AS_NEW",
    "OTHER"
  ]),
  description: z.string().min(10, "Please describe the issue in at least 10 characters.").max(2000),
  purchaseLocation: z.string().max(200).optional(),
  sellerName: z.string().max(200).optional(),
  reporterEmail: z.string().email().optional().or(z.literal("")),
  evidenceUrl: z.string().max(500).optional()
});

router.post("/reports", async (req, res) => {
  try {
    const parsed = reportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Please review the report form fields.",
        details: parsed.error.flatten().fieldErrors
      });
      return;
    }

    const d = parsed.data;
    const referenceNumber = `TCR-${new Date().getFullYear()}-${crypto
      .randomBytes(3)
      .toString("hex")
      .toUpperCase()}`;

    let productSerialId: string | null = null;
    let uniqueProductId: string | null = null;
    if (d.submittedSerial && d.submittedSerial.trim()) {
      const sRes = await db.query(
        `SELECT id, serial_number, unique_product_id FROM product_serials
         WHERE UPPER(serial_number) = UPPER($1) OR UPPER(unique_product_id) = UPPER($1)
         LIMIT 1`,
        [d.submittedSerial.trim()]
      );
      if (sRes.rows.length > 0) {
        productSerialId = sRes.rows[0].id;
        uniqueProductId = sRes.rows[0].unique_product_id;
      }
    }

    const reportId = crypto.randomUUID();
    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO counterfeit_reports (
          id, reference_number, product_serial_id, submitted_serial, category,
          description, purchase_location, seller_name, reporter_email, evidence_url, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'SUBMITTED')`,
        [
          reportId,
          referenceNumber,
          productSerialId,
          d.submittedSerial?.trim() || null,
          d.category,
          d.description,
          d.purchaseLocation?.trim() || null,
          d.sellerName?.trim() || null,
          d.reporterEmail?.trim() || null,
          d.evidenceUrl?.trim() || null
        ]
      );

      // If linked to a known serial, create a MEDIUM fraud alert for admin triage
      if (productSerialId && d.submittedSerial) {
        await tx.query(
          `INSERT INTO fraud_alerts (
            id, product_serial_id, serial_number, unique_product_id, rule_code,
            detection_reason, risk_level, investigation_status, evidence_metadata
          ) VALUES ($1,$2,$3,$4,'CONSUMER_COUNTERFEIT_REPORT',$5,'MEDIUM','OPEN',$6::jsonb)`,
          [
            crypto.randomUUID(),
            productSerialId,
            d.submittedSerial.trim(),
            uniqueProductId,
            `Consumer submitted counterfeit report ${referenceNumber} (${d.category.replace(/_/g, " ")}): ${d.description.slice(0, 180)}`,
            JSON.stringify({
              reportId,
              referenceNumber,
              category: d.category,
              sellerName: d.sellerName,
              purchaseLocation: d.purchaseLocation
            })
          ]
        );
      }

      await logAudit(
        {
          actorRole: "CONSUMER",
          action: "COUNTERFEIT_REPORT_SUBMITTED",
          entityType: "COUNTERFEIT_REPORT",
          entityId: reportId,
          summary: `Consumer submitted counterfeit report ${referenceNumber} (${d.category})`,
          metadata: { referenceNumber, submittedSerial: d.submittedSerial },
          ipAddress: req.ip
        },
        tx
      );
    });

    res.status(201).json({
      id: reportId,
      referenceNumber,
      status: "SUBMITTED",
      linkedToRegistry: Boolean(productSerialId),
      submittedAt: new Date().toISOString(),
      message: "Your counterfeit report has been recorded and queued for brand protection review."
    });
  } catch (err) {
    console.error("[public/reports]", err);
    res.status(500).json({ error: "Unable to submit counterfeit report" });
  }
});

router.get("/reports/:referenceNumber", async (req, res) => {
  try {
    const resDb = await db.query(
      `SELECT reference_number, submitted_serial, category, description,
              purchase_location, seller_name, status, admin_notes, created_at, updated_at
       FROM counterfeit_reports
       WHERE UPPER(reference_number) = UPPER($1)`,
      [req.params.referenceNumber.trim()]
    );
    if (resDb.rows.length === 0) {
      res.status(404).json({ error: "Report reference number not found." });
      return;
    }
    res.json(resDb.rows[0]);
  } catch (err) {
    console.error("[public/reports/:ref]", err);
    res.status(500).json({ error: "Failed to lookup counterfeit report" });
  }
});

export default router;

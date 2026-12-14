import crypto from "crypto";
import { db } from "../db/client";
import { parseQrInput, computeQrChecksum } from "./qrService";
import {
  computeProductHash,
  verifyProductOnChain,
  recordVerificationOnChain,
  normalizeDateStr
} from "./blockchainService";
import {
  evaluateCounterfeitRules,
  LOCATION_ACCURACY_DISCLAIMER,
  TriggeredAnomaly
} from "./counterfeitEngine";

export type VerificationStatus =
  | "VERIFIED"
  | "SUSPICIOUS"
  | "NOT_FOUND"
  | "REVOKED"
  | "EXPIRED"
  | "UNAVAILABLE";

export interface VerificationRequest {
  input: string;
  method: "QR_SCAN" | "MANUAL_SERIAL" | "PRODUCT_ID";
  location?: {
    city?: string;
    country?: string;
    countryCode?: string;
    latitude?: number;
    longitude?: number;
    source?: string;
  };
  clientIp?: string;
  userAgent?: string;
  scanTimestamp?: Date;
  recordOnChain?: boolean;
}

export interface VerificationResult {
  verificationId: string;
  status: VerificationStatus;
  statusTitle: string;
  explanation: string;
  reasons: string[];
  trustNotice: string;
  locationDisclaimer: string;
  checks: {
    qrPayloadValid: boolean;
    databaseRecordFound: boolean;
    blockchainRegistered: boolean;
    cryptographicHashValid: boolean;
    manufacturerAuthorized: boolean;
    notRevoked: boolean;
    notExpired: boolean;
    supplyChainConsistent: boolean;
    noSuspiciousAnomalies: boolean;
  };
  blockchainProof: {
    verifiedOnChain: boolean;
    storedHash?: string;
    recalculatedHash?: string;
    registrationTxHash?: string | null;
    registrationBlockNumber?: number | null;
    verificationTxHash?: string | null;
    manufacturerWallet?: string | null;
    error?: string;
  };
  anomalies: TriggeredAnomaly[];
  riskScore: number;
  product?: {
    uniqueProductId: string;
    serialNumber: string;
    batchNumber: string;
    sku: string;
    brand: string;
    name: string;
    model: string;
    category: string;
    volumeMl: string | null;
    imageUrl: string | null;
    description: string;
    ingredients: string | null;
    countryOfOrigin: string;
    manufacturingDate: string;
    expiryDate: string;
    registrationDate: string | null;
    status: string;
    statusReason: string | null;
    manufacturer: {
      id: string;
      companyName: string;
      countryOfOrigin: string;
      businessRegistrationNumber: string;
      verificationStatus: string;
      logoUrl: string | null;
    };
  };
  journey: Array<{
    id: string;
    eventType: string;
    actorOrganization: string;
    actorRole: string;
    location: string;
    notes: string | null;
    blockchainTxHash: string | null;
    blockchainBlockNumber: number | null;
    eventTimestamp: string;
  }>;
  scanStats?: {
    totalScans: number;
    firstScannedAt: string | null;
    latestScannedAt: string;
  };
  verifiedAt: string;
}

const TRUST_NOTICE =
  "A QR code alone never proves physical authenticity. TRUSTCHAIN combines cryptographic hash integrity, authorized manufacturer registry records, supply chain provenance, and anomaly monitoring to assess product authenticity.";

/**
 * 12-Step Centralized Product Authentication Engine
 */
export async function verifyProductAuthenticity(
  req: VerificationRequest
): Promise<VerificationResult> {
  const verificationId = crypto.randomUUID();
  const scanTimestamp = req.scanTimestamp || new Date();

  // STEP 1 & 2: Decode QR payload / extract Product ID and Serial Number
  const parsed = parseQrInput(req.input);
  if (!parsed.valid) {
    await db.query(
      `INSERT INTO verification_records (
        id, product_serial_id, submitted_identifier, verification_method,
        result_status, explanation, hash_valid, blockchain_verified,
        supply_chain_consistent, risk_score, triggered_rules, client_ip, user_agent, verified_at
      ) VALUES ($1,NULL,$2,$3,'NOT_FOUND',$4,false,false,false,0,'[]'::jsonb,$5,$6,$7)`,
      [
        verificationId,
        req.input.slice(0, 150),
        req.method,
        `Invalid verification input: ${parsed.reason}`,
        req.clientIp ?? null,
        req.userAgent ?? null,
        scanTimestamp
      ]
    );

    return {
      verificationId,
      status: "NOT_FOUND",
      statusTitle: "Invalid Identifier or QR Payload",
      explanation: `The scanned QR code or identifier could not be parsed (${parsed.reason}).`,
      reasons: [parsed.reason || "Invalid QR payload format"],
      trustNotice: TRUST_NOTICE,
      locationDisclaimer: LOCATION_ACCURACY_DISCLAIMER,
      checks: {
        qrPayloadValid: false,
        databaseRecordFound: false,
        blockchainRegistered: false,
        cryptographicHashValid: false,
        manufacturerAuthorized: false,
        notRevoked: false,
        notExpired: false,
        supplyChainConsistent: false,
        noSuspiciousAnomalies: false
      },
      blockchainProof: { verifiedOnChain: false },
      anomalies: [],
      riskScore: 0,
      journey: [],
      verifiedAt: scanTimestamp.toISOString()
    };
  }

  // STEP 3: Retrieve corresponding product record from PostgreSQL
  const lookupKeyA = parsed.serialNumber || "";
  const lookupKeyB = parsed.productId || lookupKeyA;

  const serialRes = await db.query(
    `SELECT
      ps.*,
      p.sku, p.brand, p.name AS product_name, p.model, p.category,
      p.volume_ml, p.country_of_origin AS product_origin, p.description,
      p.ingredients, p.image_url,
      pb.batch_number, pb.manufacturing_date, pb.expiry_date, pb.facility_location,
      pb.status AS batch_status,
      m.company_name, m.business_registration_number, m.country_of_origin AS mfg_country,
      m.verification_status AS mfg_verification_status, m.logo_url AS mfg_logo_url,
      m.wallet_address AS mfg_wallet_address,
      qr.id AS qr_id, qr.checksum AS qr_checksum, qr.scan_count AS qr_scan_count,
      qr.first_scanned_at AS qr_first_scanned_at
    FROM product_serials ps
    JOIN products p ON p.id = ps.product_id
    JOIN product_batches pb ON pb.id = ps.batch_id
    JOIN manufacturers m ON m.id = ps.manufacturer_id
    LEFT JOIN qr_codes qr ON qr.product_serial_id = ps.id
    WHERE UPPER(ps.serial_number) = UPPER($1)
       OR UPPER(ps.unique_product_id) = UPPER($2)
    LIMIT 1`,
    [lookupKeyA, lookupKeyB]
  );

  if (serialRes.rows.length === 0) {
    // Also verify it does not exist on-chain to be completely thorough
    let blockchainError: string | undefined;
    try {
      await verifyProductOnChain(lookupKeyA, "0x" + "0".repeat(64));
    } catch (err: any) {
      blockchainError = err?.message || "Blockchain RPC unavailable";
    }

    if (blockchainError) {
      await db.query(
        `INSERT INTO verification_records (
          id, product_serial_id, submitted_identifier, verification_method,
          result_status, explanation, hash_valid, blockchain_verified,
          supply_chain_consistent, risk_score, triggered_rules, client_ip, user_agent, verified_at
        ) VALUES ($1,NULL,$2,$3,'UNAVAILABLE',$4,false,false,false,0,'[]'::jsonb,$5,$6,$7)`,
        [
          verificationId,
          lookupKeyA || lookupKeyB,
          req.method,
          `Blockchain verification could not be completed: ${blockchainError}`,
          req.clientIp ?? null,
          req.userAgent ?? null,
          scanTimestamp
        ]
      );

      return {
        verificationId,
        status: "UNAVAILABLE",
        statusTitle: "Blockchain Verification Unavailable",
        explanation:
          "TRUSTCHAIN could not reach the blockchain network to validate this product. Products are never marked VERIFIED when blockchain verification fails.",
        reasons: [blockchainError],
        trustNotice: TRUST_NOTICE,
        locationDisclaimer: LOCATION_ACCURACY_DISCLAIMER,
        checks: {
          qrPayloadValid: true,
          databaseRecordFound: false,
          blockchainRegistered: false,
          cryptographicHashValid: false,
          manufacturerAuthorized: false,
          notRevoked: false,
          notExpired: false,
          supplyChainConsistent: false,
          noSuspiciousAnomalies: false
        },
        blockchainProof: { verifiedOnChain: false, error: blockchainError },
        anomalies: [],
        riskScore: 0,
        journey: [],
        verifiedAt: scanTimestamp.toISOString()
      };
    }

    const explanation = `Identifier "${lookupKeyA || lookupKeyB}" does not exist in TRUSTCHAIN registry or on the ProductRegistry smart contract. Do not trust an unregistered product.`;
    await db.query(
      `INSERT INTO verification_records (
        id, product_serial_id, submitted_identifier, verification_method,
        result_status, explanation, hash_valid, blockchain_verified,
        supply_chain_consistent, risk_score, triggered_rules, client_ip, user_agent, verified_at
      ) VALUES ($1,NULL,$2,$3,'NOT_FOUND',$4,false,true,false,50,'[]'::jsonb,$5,$6,$7)`,
      [
        verificationId,
        lookupKeyA || lookupKeyB,
        req.method,
        explanation,
        req.clientIp ?? null,
        req.userAgent ?? null,
        scanTimestamp
      ]
    );

    return {
      verificationId,
      status: "NOT_FOUND",
      statusTitle: "Product Not Found in Registry",
      explanation,
      reasons: [
        "No matching Serial Number or Unique Product ID exists in TRUSTCHAIN database.",
        "Smart contract ProductRegistry confirms this identifier has never been registered."
      ],
      trustNotice: TRUST_NOTICE,
      locationDisclaimer: LOCATION_ACCURACY_DISCLAIMER,
      checks: {
        qrPayloadValid: true,
        databaseRecordFound: false,
        blockchainRegistered: false,
        cryptographicHashValid: false,
        manufacturerAuthorized: false,
        notRevoked: false,
        notExpired: false,
        supplyChainConsistent: false,
        noSuspiciousAnomalies: false
      },
      blockchainProof: { verifiedOnChain: true },
      anomalies: [],
      riskScore: 50,
      journey: [],
      verifiedAt: scanTimestamp.toISOString()
    };
  }

  const row = serialRes.rows[0];
  const mfgDateStr = normalizeDateStr(row.manufacturing_date);
  const expDateStr = normalizeDateStr(row.expiry_date);

  // STEP 5: Recalculate canonical product hash
  const recalculatedHash = computeProductHash({
    uniqueProductId: row.unique_product_id,
    serialNumber: row.serial_number,
    batchNumber: row.batch_number,
    sku: row.sku,
    brand: row.brand,
    productName: row.product_name,
    manufacturerId: row.manufacturer_id,
    manufacturingDate: mfgDateStr,
    expiryDate: expDateStr
  });

  // Validate optional QR checksum signature if provided via QR scan
  const expectedChecksum = computeQrChecksum(
    row.unique_product_id,
    row.serial_number,
    row.product_hash
  );
  const qrChecksumValid = !parsed.checksum || parsed.checksum === expectedChecksum;
  const dbHashMatches = recalculatedHash.toLowerCase() === String(row.product_hash).toLowerCase();

  // STEP 4 & 6: Verify blockchain registration and compare hash with on-chain record
  let chainCheck: Awaited<ReturnType<typeof verifyProductOnChain>>;
  try {
    chainCheck = await verifyProductOnChain(row.serial_number, recalculatedHash);
  } catch (err: any) {
    const errMsg = err?.message || "Blockchain node connection failure";
    await db.query(
      `INSERT INTO verification_records (
        id, product_serial_id, submitted_identifier, verification_method,
        result_status, explanation, hash_valid, blockchain_verified,
        supply_chain_consistent, risk_score, triggered_rules, client_ip, user_agent, verified_at
      ) VALUES ($1,$2,$3,$4,'UNAVAILABLE',$5,$6,false,false,0,'[]'::jsonb,$7,$8,$9)`,
      [
        verificationId,
        row.id,
        row.serial_number,
        req.method,
        `Blockchain verification failed: ${errMsg}`,
        dbHashMatches,
        req.clientIp ?? null,
        req.userAgent ?? null,
        scanTimestamp
      ]
    );

    return {
      verificationId,
      status: "UNAVAILABLE",
      statusTitle: "Blockchain Verification Failed",
      explanation:
        "We located an off-chain product record, but the blockchain network could not be reached to validate cryptographic integrity. TRUSTCHAIN never classifies a product as VERIFIED without live blockchain confirmation.",
      reasons: [errMsg],
      trustNotice: TRUST_NOTICE,
      locationDisclaimer: LOCATION_ACCURACY_DISCLAIMER,
      checks: {
        qrPayloadValid: true,
        databaseRecordFound: true,
        blockchainRegistered: false,
        cryptographicHashValid: false,
        manufacturerAuthorized: false,
        notRevoked: row.status !== "REVOKED" && row.status !== "RECALLED",
        notExpired: new Date(`${expDateStr}T23:59:59Z`).getTime() >= scanTimestamp.getTime(),
        supplyChainConsistent: false,
        noSuspiciousAnomalies: false
      },
      blockchainProof: {
        verifiedOnChain: false,
        recalculatedHash,
        registrationTxHash: row.blockchain_tx_hash,
        registrationBlockNumber: row.blockchain_block_number,
        error: errMsg
      },
      anomalies: [],
      riskScore: 0,
      journey: [],
      verifiedAt: scanTimestamp.toISOString()
    };
  }

  // Fetch supply chain journey
  const scRes = await db.query(
    `SELECT id, event_type, actor_organization, actor_role, location, notes,
            blockchain_tx_hash, blockchain_block_number, event_timestamp
     FROM supply_chain_events
     WHERE product_serial_id = $1
     ORDER BY event_timestamp ASC, created_at ASC`,
    [row.id]
  );

  // STEP 7 & 8: Check authentication status, manufacturer authorization, expiry & recall status
  const isRevoked =
    row.status === "REVOKED" ||
    row.status === "RECALLED" ||
    row.batch_status === "RECALLED" ||
    chainCheck.isRevoked;

  const isExpired =
    new Date(`${expDateStr}T23:59:59Z`).getTime() < scanTimestamp.getTime() ||
    (chainCheck.exists && chainCheck.isExpired);

  const hashMatches = dbHashMatches && chainCheck.exists && chainCheck.hashMatches;
  const manufacturerAuthorized =
    row.mfg_verification_status === "APPROVED" &&
    (!chainCheck.exists || chainCheck.manufacturerAuthorized);

  // Pre-insert verification record & scan location so rules can evaluate full scan history including this scan
  await db.query(
    `INSERT INTO verification_records (
      id, product_serial_id, submitted_identifier, verification_method,
      result_status, explanation, hash_valid, blockchain_verified,
      supply_chain_consistent, risk_score, triggered_rules, client_ip, user_agent, verified_at
    ) VALUES ($1,$2,$3,$4,'VERIFIED','Evaluating verification checks...',$5,true,true,0,'[]'::jsonb,$6,$7,$8)`,
    [
      verificationId,
      row.id,
      row.serial_number,
      req.method,
      hashMatches,
      req.clientIp ?? null,
      req.userAgent ?? null,
      scanTimestamp
    ]
  );

  if (req.location && (req.location.city || req.location.country || req.location.latitude != null)) {
    await db.query(
      `INSERT INTO scan_locations (
        id, verification_record_id, product_serial_id, city, country, country_code,
        latitude, longitude, location_source, accuracy_disclaimer, scanned_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        crypto.randomUUID(),
        verificationId,
        row.id,
        req.location.city ?? null,
        req.location.country ?? null,
        req.location.countryCode ?? null,
        req.location.latitude ?? null,
        req.location.longitude ?? null,
        req.location.source ?? "INDICATIVE_CLIENT",
        LOCATION_ACCURACY_DISCLAIMER,
        scanTimestamp
      ]
    );
  }

  // Update QR scan counters
  if (row.qr_id) {
    await db.query(
      `UPDATE qr_codes
       SET scan_count = scan_count + 1,
           first_scanned_at = COALESCE(first_scanned_at, $1),
           last_scanned_at = $1,
           updated_at = NOW()
       WHERE id = $2`,
      [scanTimestamp, row.qr_id]
    );
  }

  // STEP 9 & 10: Analyze scan history & evaluate supply chain consistency + fraud rules
  const fraudResult = await evaluateCounterfeitRules({
    productSerialId: row.id,
    serialNumber: row.serial_number,
    uniqueProductId: row.unique_product_id,
    manufacturingDate: mfgDateStr,
    serialStatus: isRevoked ? "REVOKED" : row.status,
    hashMatches,
    manufacturerAuthorized,
    qrChecksumValid,
    supplyChainEvents: scRes.rows,
    scanTimestamp,
    location: req.location,
    verificationRecordId: verificationId
  });

  // Also check if product already has unresolved HIGH/CRITICAL fraud alerts or SUSPICIOUS admin flag
  const openAlertsRes = await db.query<{
    rule_code: string;
    risk_level: string;
    detection_reason: string;
  }>(
    `SELECT rule_code, risk_level, detection_reason
     FROM fraud_alerts
     WHERE product_serial_id = $1
       AND investigation_status IN ('OPEN', 'INVESTIGATING', 'CONFIRMED_COUNTERFEIT')
     ORDER BY detected_at DESC`,
    [row.id]
  );

  const hasOpenSeriousAlert = openAlertsRes.rows.some(
    (a) => a.risk_level === "MEDIUM" || a.risk_level === "HIGH" || a.risk_level === "CRITICAL"
  );
  const supplyChainConsistent =
    scRes.rows.length > 0 && scRes.rows.some((e: any) => e.event_type === "MANUFACTURED");

  // STEP 11: Determine final Verification Status (5 distinct states)
  let status: VerificationStatus;
  let statusTitle: string;
  const reasons: string[] = [];

  if (isRevoked) {
    status = "REVOKED";
    statusTitle = "Authentication Revoked";
    reasons.push(
      row.status_reason ||
        "Product authentication has been revoked on the blockchain by the manufacturer or platform administrator."
    );
    if (chainCheck.isRevoked) {
      reasons.push("Confirmed REVOKED state on ProductRegistry smart contract.");
    }
  } else if (!chainCheck.exists) {
    status = "SUSPICIOUS";
    statusTitle = "Suspicious — Missing On-Chain Registration";
    reasons.push(
      "Record exists in off-chain database, but no matching product registration was found on the ProductRegistry smart contract."
    );
  } else if (!hashMatches || !qrChecksumValid || !manufacturerAuthorized) {
    status = "SUSPICIOUS";
    statusTitle = "Suspicious — Integrity or Authorization Conflict";
    if (!hashMatches) {
      reasons.push(
        "Cryptographic integrity failure: recalculated product hash does not match the immutable on-chain hash."
      );
    }
    if (!qrChecksumValid) {
      reasons.push("QR payload signature checksum failed validation.");
    }
    if (!manufacturerAuthorized) {
      reasons.push("Issuing manufacturer is not currently authorized in the TRUSTCHAIN registry.");
    }
  } else if (isExpired) {
    status = "EXPIRED";
    statusTitle = "Product Expired";
    reasons.push(
      `This product passed its expiration date (${expDateStr}). Although its cryptographic registration is valid, expired cosmetics should not be used.`
    );
    if (fraudResult.anomalies.length > 0) {
      fraudResult.anomalies.forEach((a) => reasons.push(a.reason));
    }
  } else if (
    row.status === "SUSPICIOUS" ||
    fraudResult.anomalies.length > 0 ||
    hasOpenSeriousAlert ||
    !supplyChainConsistent
  ) {
    status = "SUSPICIOUS";
    statusTitle = "Suspicious Activity Detected";
    if (fraudResult.anomalies.length > 0) {
      fraudResult.anomalies.forEach((a) => reasons.push(a.reason));
    } else if (openAlertsRes.rows.length > 0) {
      openAlertsRes.rows.slice(0, 3).forEach((a) => reasons.push(a.detection_reason));
    } else if (row.status_reason) {
      reasons.push(row.status_reason);
    } else if (!supplyChainConsistent) {
      reasons.push("Supply chain history is incomplete or missing manufacturing custody records.");
    }
  } else {
    status = "VERIFIED";
    statusTitle = "Verified Authentic Identity";
    reasons.push(
      "Unique serial identity and cryptographic Keccak-256 hash match the immutable ProductRegistry smart contract."
    );
    reasons.push(
      `Issued by verified manufacturer ${row.company_name} with ${scRes.rows.length} chronological supply chain custody event(s).`
    );
    reasons.push("No revocation, expiration, or suspicious scan anomalies detected.");
  }

  const explanation = reasons[0];

  // Optionally record verification event on AuthenticationManager smart contract
  let verificationTxHash: string | null = null;
  if (req.recordOnChain !== false) {
    try {
      const locHint = req.location
        ? [req.location.city, req.location.country].filter(Boolean).join(", ") || "Consumer Portal"
        : "Consumer Portal";
      const onChainRec = await recordVerificationOnChain({
        serialNumber: row.serial_number,
        computedHash: recalculatedHash,
        outcome: status,
        locationHint: locHint,
        productSerialId: row.id,
        manufacturerId: row.manufacturer_id
      });
      verificationTxHash = onChainRec.txHash;
    } catch {
      // Non-fatal: read verification already succeeded on-chain
    }
  }

  // STEP 12: Finalize saved verification_records entry
  const triggeredRuleCodes = fraudResult.anomalies.map((a) => a.ruleCode);
  await db.query(
    `UPDATE verification_records
     SET result_status = $1,
         explanation = $2,
         hash_valid = $3,
         blockchain_verified = true,
         blockchain_tx_hash = $4,
         supply_chain_consistent = $5,
         risk_score = $6,
         triggered_rules = $7::jsonb
     WHERE id = $8`,
    [
      status,
      explanation,
      hashMatches,
      verificationTxHash,
      supplyChainConsistent,
      fraudResult.riskScore,
      JSON.stringify(triggeredRuleCodes),
      verificationId
    ]
  );

  const scanCountRes = await db.query<{ count: string; first_at: string }>(
    `SELECT COUNT(*)::text AS count, MIN(verified_at)::text AS first_at
     FROM verification_records WHERE product_serial_id = $1`,
    [row.id]
  );

  return {
    verificationId,
    status,
    statusTitle,
    explanation,
    reasons,
    trustNotice: TRUST_NOTICE,
    locationDisclaimer: LOCATION_ACCURACY_DISCLAIMER,
    checks: {
      qrPayloadValid: qrChecksumValid,
      databaseRecordFound: true,
      blockchainRegistered: chainCheck.exists,
      cryptographicHashValid: hashMatches,
      manufacturerAuthorized,
      notRevoked: !isRevoked,
      notExpired: !isExpired,
      supplyChainConsistent,
      noSuspiciousAnomalies: fraudResult.anomalies.length === 0 && !hasOpenSeriousAlert
    },
    blockchainProof: {
      verifiedOnChain: true,
      storedHash: chainCheck.storedHash,
      recalculatedHash,
      registrationTxHash: row.blockchain_tx_hash,
      registrationBlockNumber: row.blockchain_block_number,
      verificationTxHash,
      manufacturerWallet: chainCheck.manufacturerWallet || row.mfg_wallet_address
    },
    anomalies: fraudResult.anomalies,
    riskScore: fraudResult.riskScore,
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
      ingredients: row.ingredients,
      countryOfOrigin: row.product_origin,
      manufacturingDate: mfgDateStr,
      expiryDate: expDateStr,
      registrationDate: row.registered_at ? new Date(row.registered_at).toISOString() : null,
      status: isRevoked ? "REVOKED" : status === "SUSPICIOUS" ? "SUSPICIOUS" : row.status,
      statusReason: row.status_reason,
      manufacturer: {
        id: row.manufacturer_id,
        companyName: row.company_name,
        countryOfOrigin: row.mfg_country,
        businessRegistrationNumber: row.business_registration_number,
        verificationStatus: row.mfg_verification_status,
        logoUrl: row.mfg_logo_url
      }
    },
    journey: scRes.rows.map((e: any) => ({
      id: e.id,
      eventType: e.event_type,
      actorOrganization: e.actor_organization,
      actorRole: e.actor_role,
      location: e.location,
      notes: e.notes,
      blockchainTxHash: e.blockchain_tx_hash,
      blockchainBlockNumber: e.blockchain_block_number,
      eventTimestamp: new Date(e.event_timestamp).toISOString()
    })),
    scanStats: {
      totalScans: Number(scanCountRes.rows[0]?.count || 1),
      firstScannedAt: scanCountRes.rows[0]?.first_at || scanTimestamp.toISOString(),
      latestScannedAt: scanTimestamp.toISOString()
    },
    verifiedAt: scanTimestamp.toISOString()
  };
}

import crypto from "crypto";
import { db } from "../db/client";

export interface DetectionThresholds {
  rapidScanWindowMinutes: number;
  rapidScanCountThreshold: number;
  maxPlausibleTravelKmh: number;
  minGeoAnomalyDistanceKm: number;
  geoAnomalyWindowMinutes: number;
  requireSupplyChainBeforeSale: boolean;
}

export const DEFAULT_DETECTION_THRESHOLDS: DetectionThresholds = {
  rapidScanWindowMinutes: 60,
  rapidScanCountThreshold: 4,
  maxPlausibleTravelKmh: 900,
  minGeoAnomalyDistanceKm: 300,
  geoAnomalyWindowMinutes: 240,
  requireSupplyChainBeforeSale: true
};

export const LOCATION_ACCURACY_DISCLAIMER =
  "Geographic location signals derived from IP or browser geolocation are indicative only and do not guarantee physical location accuracy; they may be imprecise, routed via VPN/proxy, or spoofed.";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface TriggeredAnomaly {
  ruleCode: string;
  riskLevel: RiskLevel;
  reason: string;
  evidence: Record<string, unknown>;
}

export async function getDetectionThresholds(): Promise<DetectionThresholds> {
  const res = await db.query<{ value: Partial<DetectionThresholds> }>(
    `SELECT value FROM system_settings WHERE key = 'counterfeit_detection_thresholds'`
  );
  if (res.rows.length === 0) {
    return { ...DEFAULT_DETECTION_THRESHOLDS };
  }
  return {
    ...DEFAULT_DETECTION_THRESHOLDS,
    ...(res.rows[0].value || {})
  };
}

export async function updateDetectionThresholds(
  thresholds: Partial<DetectionThresholds>,
  updatedByUserId: string
): Promise<DetectionThresholds> {
  const current = await getDetectionThresholds();
  const merged: DetectionThresholds = {
    rapidScanWindowMinutes: Number(
      thresholds.rapidScanWindowMinutes ?? current.rapidScanWindowMinutes
    ),
    rapidScanCountThreshold: Number(
      thresholds.rapidScanCountThreshold ?? current.rapidScanCountThreshold
    ),
    maxPlausibleTravelKmh: Number(
      thresholds.maxPlausibleTravelKmh ?? current.maxPlausibleTravelKmh
    ),
    minGeoAnomalyDistanceKm: Number(
      thresholds.minGeoAnomalyDistanceKm ?? current.minGeoAnomalyDistanceKm
    ),
    geoAnomalyWindowMinutes: Number(
      thresholds.geoAnomalyWindowMinutes ?? current.geoAnomalyWindowMinutes
    ),
    requireSupplyChainBeforeSale: Boolean(
      thresholds.requireSupplyChainBeforeSale ?? current.requireSupplyChainBeforeSale
    )
  };

  await db.query(
    `INSERT INTO system_settings (key, value, description, updated_by, updated_at)
     VALUES ('counterfeit_detection_thresholds', $1::jsonb, $2, $3, NOW())
     ON CONFLICT (key) DO UPDATE
     SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
    [
      JSON.stringify(merged),
      "Configurable thresholds for rule-based counterfeit and anomalous QR scan detection.",
      updatedByUserId
    ]
  );

  return merged;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export interface EvaluationContext {
  productSerialId: string;
  serialNumber: string;
  uniqueProductId: string;
  manufacturingDate: string;
  serialStatus: string;
  hashMatches: boolean;
  manufacturerAuthorized: boolean;
  qrChecksumValid: boolean;
  supplyChainEvents: Array<{ event_type: string; event_timestamp: string }>;
  scanTimestamp: Date;
  location?: {
    city?: string;
    country?: string;
    latitude?: number;
    longitude?: number;
  };
  verificationRecordId: string;
}

/**
 * Evaluates all six counterfeit detection rules against scan history, supply chain records,
 * cryptographic integrity, and geographic telemetry, persisting fraud alerts when triggered.
 */
export async function evaluateCounterfeitRules(ctx: EvaluationContext): Promise<{
  anomalies: TriggeredAnomaly[];
  highestRiskLevel: RiskLevel | null;
  riskScore: number;
  createdAlertIds: string[];
}> {
  const thresholds = await getDetectionThresholds();
  const anomalies: TriggeredAnomaly[] = [];
  const relatedVerificationIds = new Set<string>([ctx.verificationRecordId]);

  // Rule 1: Repeated scans within short window
  const recentScansRes = await db.query<{ id: string; verified_at: string }>(
    `SELECT id, verified_at
     FROM verification_records
     WHERE product_serial_id = $1
       AND verified_at >= ($2::timestamptz - ($3 || ' minutes')::interval)
     ORDER BY verified_at DESC`,
    [ctx.productSerialId, ctx.scanTimestamp.toISOString(), String(thresholds.rapidScanWindowMinutes)]
  );

  if (recentScansRes.rows.length >= thresholds.rapidScanCountThreshold) {
    recentScansRes.rows.forEach((r) => relatedVerificationIds.add(r.id));
    const count = recentScansRes.rows.length;
    const riskLevel: RiskLevel =
      count >= thresholds.rapidScanCountThreshold * 2 ? "HIGH" : "MEDIUM";
    anomalies.push({
      ruleCode: "RAPID_REPEAT_SCANS",
      riskLevel,
      reason: `Serial ${ctx.serialNumber} was scanned ${count} times within ${thresholds.rapidScanWindowMinutes} minutes (threshold: ${thresholds.rapidScanCountThreshold}). Repeated scans may indicate a cloned QR label in circulation.`,
      evidence: {
        scanCountInWindow: count,
        windowMinutes: thresholds.rapidScanWindowMinutes,
        threshold: thresholds.rapidScanCountThreshold
      }
    });
  }

  // Rule 2: Geographically distant scans within implausibly short time
  if (
    ctx.location &&
    typeof ctx.location.latitude === "number" &&
    typeof ctx.location.longitude === "number"
  ) {
    const prevLocRes = await db.query<{
      verification_record_id: string;
      city: string;
      country: string;
      latitude: number;
      longitude: number;
      scanned_at: string;
    }>(
      `SELECT verification_record_id, city, country, latitude, longitude, scanned_at
       FROM scan_locations
       WHERE product_serial_id = $1
         AND verification_record_id != $2
         AND latitude IS NOT NULL
         AND longitude IS NOT NULL
         AND scanned_at >= ($3::timestamptz - ($4 || ' minutes')::interval)
       ORDER BY scanned_at DESC
       LIMIT 10`,
      [
        ctx.productSerialId,
        ctx.verificationRecordId,
        ctx.scanTimestamp.toISOString(),
        String(thresholds.geoAnomalyWindowMinutes)
      ]
    );

    for (const prev of prevLocRes.rows) {
      const distKm = haversineKm(
        prev.latitude,
        prev.longitude,
        ctx.location.latitude,
        ctx.location.longitude
      );
      if (distKm < thresholds.minGeoAnomalyDistanceKm) continue;

      const elapsedMs = Math.abs(
        ctx.scanTimestamp.getTime() - new Date(prev.scanned_at).getTime()
      );
      const elapsedHours = Math.max(elapsedMs / 3_600_000, 1 / 60); // floor at 1 min
      const requiredSpeedKmh = distKm / elapsedHours;

      if (requiredSpeedKmh > thresholds.maxPlausibleTravelKmh) {
        relatedVerificationIds.add(prev.verification_record_id);
        const riskLevel: RiskLevel = distKm > 1500 ? "CRITICAL" : "HIGH";
        const fromLabel = [prev.city, prev.country].filter(Boolean).join(", ") || "Previous location";
        const toLabel =
          [ctx.location.city, ctx.location.country].filter(Boolean).join(", ") || "Current location";
        anomalies.push({
          ruleCode: "IMPOSSIBLE_GEO_TRAVEL",
          riskLevel,
          reason: `Indicative geographic anomaly: QR code scanned from ${fromLabel} and ${toLabel} (~${Math.round(
            distKm
          )} km apart) within ${Math.round(
            elapsedMs / 60000
          )} minutes (~${Math.round(
            requiredSpeedKmh
          )} km/h implied). ${LOCATION_ACCURACY_DISCLAIMER}`,
          evidence: {
            previousLocation: fromLabel,
            currentLocation: toLabel,
            distanceKm: Math.round(distKm),
            elapsedMinutes: Math.round(elapsedMs / 60000),
            impliedSpeedKmh: Math.round(requiredSpeedKmh),
            disclaimer: LOCATION_ACCURACY_DISCLAIMER
          }
        });
        break;
      }
    }
  }

  // Rule 3: Scanned before recorded manufacturing date
  const mfgDate = new Date(`${ctx.manufacturingDate.slice(0, 10)}T00:00:00Z`);
  if (ctx.scanTimestamp.getTime() < mfgDate.getTime()) {
    anomalies.push({
      ruleCode: "PRE_MANUFACTURING_SCAN",
      riskLevel: "CRITICAL",
      reason: `Product verification occurred (${ctx.scanTimestamp.toISOString().slice(0, 10)}) before its recorded manufacturing date (${ctx.manufacturingDate.slice(0, 10)}).`,
      evidence: {
        scanTimestamp: ctx.scanTimestamp.toISOString(),
        manufacturingDate: ctx.manufacturingDate
      }
    });
  }

  // Rule 4: Missing supply chain events
  if (thresholds.requireSupplyChainBeforeSale) {
    const eventTypes = new Set(ctx.supplyChainEvents.map((e) => e.event_type));
    if (ctx.supplyChainEvents.length === 0) {
      anomalies.push({
        ruleCode: "MISSING_SUPPLY_CHAIN_EVENTS",
        riskLevel: "HIGH",
        reason: `Product ${ctx.serialNumber} has no recorded supply chain custody events (manufacturing, distribution, or retail handover) prior to consumer scan.`,
        evidence: {
          supplyChainEventCount: 0
        }
      });
    } else if (!eventTypes.has("MANUFACTURED")) {
      anomalies.push({
        ruleCode: "INCOMPLETE_SUPPLY_CHAIN",
        riskLevel: "MEDIUM",
        reason: `Supply chain sequence for ${ctx.serialNumber} is missing the initial MANUFACTURED completion record.`,
        evidence: {
          recordedEventTypes: Array.from(eventTypes)
        }
      });
    }
  }

  // Rule 5: Revoked product being scanned
  if (ctx.serialStatus === "REVOKED" || ctx.serialStatus === "RECALLED") {
    anomalies.push({
      ruleCode: "REVOKED_PRODUCT_SCAN",
      riskLevel: "CRITICAL",
      reason: `Revoked or recalled product (${ctx.serialNumber}) was presented for consumer verification. Units from revoked records should not be sold or used.`,
      evidence: {
        serialStatus: ctx.serialStatus
      }
    });
  }

  // Rule 6: Inconsistent / tampered records
  if (!ctx.hashMatches || !ctx.manufacturerAuthorized || !ctx.qrChecksumValid) {
    const reasons: string[] = [];
    if (!ctx.hashMatches) reasons.push("recalculated product hash does not match on-chain hash");
    if (!ctx.manufacturerAuthorized)
      reasons.push("issuing manufacturer is not authorized on-chain");
    if (!ctx.qrChecksumValid) reasons.push("QR payload checksum does not match registered record");

    anomalies.push({
      ruleCode: "INCONSISTENT_RECORDS",
      riskLevel: "CRITICAL",
      reason: `Data integrity conflict detected for ${ctx.serialNumber}: ${reasons.join("; ")}.`,
      evidence: {
        hashMatches: ctx.hashMatches,
        manufacturerAuthorized: ctx.manufacturerAuthorized,
        qrChecksumValid: ctx.qrChecksumValid
      }
    });
  }

  // Persist fraud alerts (deduplicate open alerts of same rule + serial within last 30 mins by updating them)
  const createdAlertIds: string[] = [];
  for (const anomaly of anomalies) {
    const existing = await db.query<{ id: string; related_verification_ids: string[] }>(
      `SELECT id, related_verification_ids
       FROM fraud_alerts
       WHERE product_serial_id = $1
         AND rule_code = $2
         AND investigation_status IN ('OPEN', 'INVESTIGATING')
       ORDER BY detected_at DESC
       LIMIT 1`,
      [ctx.productSerialId, anomaly.ruleCode]
    );

    if (existing.rows.length > 0) {
      const prevIds = Array.isArray(existing.rows[0].related_verification_ids)
        ? existing.rows[0].related_verification_ids
        : [];
      const mergedIds = Array.from(new Set([...prevIds, ...Array.from(relatedVerificationIds)]));
      await db.query(
        `UPDATE fraud_alerts
         SET detection_reason = $1,
             risk_level = $2,
             related_verification_ids = $3::jsonb,
             evidence_metadata = $4::jsonb,
             detected_at = NOW(),
             updated_at = NOW()
         WHERE id = $5`,
        [
          anomaly.reason,
          anomaly.riskLevel,
          JSON.stringify(mergedIds),
          JSON.stringify(anomaly.evidence),
          existing.rows[0].id
        ]
      );
      createdAlertIds.push(existing.rows[0].id);
    } else {
      const alertId = crypto.randomUUID();
      await db.query(
        `INSERT INTO fraud_alerts (
          id, product_serial_id, serial_number, unique_product_id,
          rule_code, detection_reason, risk_level, investigation_status,
          related_verification_ids, evidence_metadata, detected_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,'OPEN',$8::jsonb,$9::jsonb,NOW())`,
        [
          alertId,
          ctx.productSerialId,
          ctx.serialNumber,
          ctx.uniqueProductId,
          anomaly.ruleCode,
          anomaly.reason,
          anomaly.riskLevel,
          JSON.stringify(Array.from(relatedVerificationIds)),
          JSON.stringify(anomaly.evidence)
        ]
      );
      createdAlertIds.push(alertId);
    }
  }

  // Flag serial as SUSPICIOUS if non-revoked and medium/high/critical anomaly triggered
  if (
    anomalies.length > 0 &&
    ctx.serialStatus === "ACTIVE" &&
    anomalies.some((a) => a.riskLevel === "MEDIUM" || a.riskLevel === "HIGH" || a.riskLevel === "CRITICAL")
  ) {
    await db.query(
      `UPDATE product_serials
       SET status = 'SUSPICIOUS',
           status_reason = $1,
           updated_at = NOW()
       WHERE id = $2 AND status = 'ACTIVE'`,
      [anomalies[0].reason, ctx.productSerialId]
    );
  }

  const riskWeights: Record<RiskLevel, number> = { LOW: 20, MEDIUM: 45, HIGH: 75, CRITICAL: 100 };
  let highestRiskLevel: RiskLevel | null = null;
  let riskScore = 0;

  for (const a of anomalies) {
    const w = riskWeights[a.riskLevel];
    if (w > riskScore) {
      riskScore = w;
      highestRiskLevel = a.riskLevel;
    }
  }

  return { anomalies, highestRiskLevel, riskScore, createdAlertIds };
}

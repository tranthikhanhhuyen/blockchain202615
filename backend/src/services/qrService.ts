import crypto from "crypto";
import QRCode from "qrcode";
import { env } from "../config/env";
import { db, DbExecutor } from "../db/client";

export interface QrPayload {
  v: number;
  platform: "TRUSTCHAIN";
  productId: string;
  serialNumber: string;
  batchNumber: string;
  productHash: string;
  checksum: string;
}

export function computeQrChecksum(
  productId: string,
  serialNumber: string,
  productHash: string
): string {
  return crypto
    .createHash("sha256")
    .update(`TRUSTCHAIN:QR:v1:${productId}:${serialNumber}:${productHash}`)
    .digest("hex")
    .slice(0, 16);
}

export function buildQrPayload(params: {
  productId: string;
  serialNumber: string;
  batchNumber: string;
  productHash: string;
}): { payload: QrPayload; payloadJson: string; verificationUrl: string; checksum: string } {
  const checksum = computeQrChecksum(params.productId, params.serialNumber, params.productHash);
  const payload: QrPayload = {
    v: 1,
    platform: "TRUSTCHAIN",
    productId: params.productId,
    serialNumber: params.serialNumber,
    batchNumber: params.batchNumber,
    productHash: params.productHash,
    checksum
  };
  const payloadJson = JSON.stringify(payload);
  const verificationUrl = `${env.PUBLIC_APP_URL}/verify?serial=${encodeURIComponent(
    params.serialNumber
  )}&pid=${encodeURIComponent(params.productId)}&sig=${encodeURIComponent(checksum)}`;

  return { payload, payloadJson, verificationUrl, checksum };
}

export function parseQrInput(rawInput: string): {
  valid: boolean;
  serialNumber?: string;
  productId?: string;
  checksum?: string;
  productHash?: string;
  reason?: string;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, reason: "Empty QR payload or identifier" };
  }

  // Case 1: Structured JSON payload
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.platform !== "TRUSTCHAIN" || !parsed.serialNumber) {
        return { valid: false, reason: "QR JSON payload is missing TRUSTCHAIN identity fields" };
      }
      return {
        valid: true,
        serialNumber: String(parsed.serialNumber).trim(),
        productId: parsed.productId ? String(parsed.productId).trim() : undefined,
        checksum: parsed.checksum ? String(parsed.checksum).trim() : undefined,
        productHash: parsed.productHash ? String(parsed.productHash).trim() : undefined
      };
    } catch {
      return { valid: false, reason: "Malformed JSON inside QR payload" };
    }
  }

  // Case 2: Verification URL
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const url = new URL(trimmed);
      const serial = url.searchParams.get("serial");
      const pid = url.searchParams.get("pid");
      const sig = url.searchParams.get("sig");
      if (!serial && !pid) {
        return { valid: false, reason: "QR URL does not contain a serial or product ID parameter" };
      }
      return {
        valid: true,
        serialNumber: serial?.trim() || undefined,
        productId: pid?.trim() || undefined,
        checksum: sig?.trim() || undefined
      };
    } catch {
      return { valid: false, reason: "Invalid URL in QR payload" };
    }
  }

  // Case 3: Direct Serial Number or Unique Product ID
  if (/^[A-Za-z0-9\-_]{4,100}$/.test(trimmed)) {
    return {
      valid: true,
      serialNumber: trimmed,
      productId: trimmed
    };
  }

  return { valid: false, reason: "Unrecognized QR payload format or invalid characters" };
}

export async function generateAndStoreQrCode(
  params: {
    productSerialId: string;
    uniqueProductId: string;
    serialNumber: string;
    batchNumber: string;
    productHash: string;
  },
  executor: DbExecutor = db
) {
  const { payloadJson, verificationUrl, checksum } = buildQrPayload({
    productId: params.uniqueProductId,
    serialNumber: params.serialNumber,
    batchNumber: params.batchNumber,
    productHash: params.productHash
  });

  // Encode verificationUrl so standard camera scanners and our web scanner both decode cleanly
  const qrImageDataUrl = await QRCode.toDataURL(verificationUrl, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 320,
    color: {
      dark: "#0F1E3A",
      light: "#FFFFFF"
    }
  });

  const existing = await executor.query(
    `SELECT * FROM qr_codes WHERE product_serial_id = $1`,
    [params.productSerialId]
  );

  if (existing.rows.length > 0) {
    const updated = await executor.query(
      `UPDATE qr_codes
       SET payload_json = $1, verification_url = $2, qr_image_data_url = $3,
           checksum = $4, updated_at = NOW()
       WHERE product_serial_id = $5
       RETURNING *`,
      [payloadJson, verificationUrl, qrImageDataUrl, checksum, params.productSerialId]
    );
    return updated.rows[0];
  }

  const qrToken = `QR-${params.serialNumber}`;
  const inserted = await executor.query(
    `INSERT INTO qr_codes (
      id, product_serial_id, qr_code_token, payload_json,
      verification_url, qr_image_data_url, checksum
    ) VALUES ($1, $2, $3, $4, $5, $6, $7)
    RETURNING *`,
    [
      crypto.randomUUID(),
      params.productSerialId,
      qrToken,
      payloadJson,
      verificationUrl,
      qrImageDataUrl,
      checksum
    ]
  );

  return inserted.rows[0];
}

import test from "node:test";
import assert from "node:assert/strict";
import { computeProductHash } from "../services/blockchainService";
import { buildQrPayload, parseQrInput } from "../services/qrService";
import { haversineKm } from "../services/counterfeitEngine";
import { verifyProductAuthenticity } from "../services/verificationEngine";
import { db } from "../db/client";

test("computeProductHash is deterministic and sensitive to tampering", () => {
  const base = {
    uniqueProductId: "PID-TEST-001",
    serialNumber: "TC-TEST-001",
    batchNumber: "BCH-001",
    sku: "LUM-SER-30",
    brand: "Lumiere Botanics",
    productName: "Cellular Radiance Vitamin C+ Serum",
    manufacturerId: "11111111-1111-1111-1111-111111111111",
    manufacturingDate: "2026-01-15",
    expiryDate: "2028-01-15"
  };

  const h1 = computeProductHash(base);
  const h2 = computeProductHash({ ...base });
  const hTampered = computeProductHash({ ...base, expiryDate: "2029-01-15" });

  assert.equal(h1, h2);
  assert.match(h1, /^0x[a-f0-9]{64}$/);
  assert.notEqual(h1, hTampered);
});

test("QR payload builder and parser validate URL, JSON, and direct serials", () => {
  const hash = "0x" + "a".repeat(64);
  const built = buildQrPayload({
    productId: "PID-LUM-0001",
    serialNumber: "TC-LUM-2026-0001",
    batchNumber: "BCH-LUM-2601",
    productHash: hash
  });

  const fromUrl = parseQrInput(built.verificationUrl);
  assert.equal(fromUrl.valid, true);
  assert.equal(fromUrl.serialNumber, "TC-LUM-2026-0001");
  assert.equal(fromUrl.checksum, built.checksum);

  const fromJson = parseQrInput(built.payloadJson);
  assert.equal(fromJson.valid, true);
  assert.equal(fromJson.productId, "PID-LUM-0001");

  const fromEmpty = parseQrInput("   ");
  assert.equal(fromEmpty.valid, false);
});

test("Haversine distance computes accurate intercontinental distance", () => {
  // Paris to Ho Chi Minh City (~10,100 km)
  const km = haversineKm(48.8566, 2.3522, 10.8231, 106.6297);
  assert.ok(km > 9900 && km < 10300, `Expected ~10100km, got ${km}`);
});

test("Verification Engine classifies all 5 distinct verification states against live seeded DB & Hardhat chain", async () => {
  const verified = await verifyProductAuthenticity({
    input: "TC-LUM-2026-0001",
    method: "MANUAL_SERIAL",
    recordOnChain: false
  });
  assert.equal(verified.status, "VERIFIED");
  assert.equal(verified.checks.cryptographicHashValid, true);
  assert.equal(verified.checks.blockchainRegistered, true);
  assert.ok(verified.journey.length >= 3);

  const suspicious = await verifyProductAuthenticity({
    input: "TC-LUM-2026-S019",
    method: "QR_SCAN",
    recordOnChain: false
  });
  assert.equal(suspicious.status, "SUSPICIOUS");

  const revoked = await verifyProductAuthenticity({
    input: "TC-LUM-2026-R022",
    method: "MANUAL_SERIAL",
    recordOnChain: false
  });
  assert.equal(revoked.status, "REVOKED");
  assert.equal(revoked.checks.notRevoked, false);

  const expired = await verifyProductAuthenticity({
    input: "TC-SOR-2024-E024",
    method: "MANUAL_SERIAL",
    recordOnChain: false
  });
  assert.equal(expired.status, "EXPIRED");
  assert.equal(expired.checks.notExpired, false);

  const notFound = await verifyProductAuthenticity({
    input: "TC-FAKE-999999",
    method: "MANUAL_SERIAL",
    recordOnChain: false
  });
  assert.equal(notFound.status, "NOT_FOUND");
  assert.equal(notFound.checks.databaseRecordFound, false);

  await db.close();
});

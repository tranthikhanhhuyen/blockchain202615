import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4001/api";
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || "admin@trustchain.io";
const ADMIN_PASS = process.env.SEED_ADMIN_PASSWORD || "TrustAdmin!2026";
const MFG_PASS = process.env.SEED_MFG_PASSWORD || "TrustMfg!2026";

async function req(path: string, opts: RequestInit = {}, token?: string) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {})
    }
  });
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${path}: ${JSON.stringify(json)}`);
  }
  return json;
}

async function main() {
  console.log("=== TRUSTCHAIN 15-STEP END-TO-END VERIFICATION ===");

  // Health check
  const health = await req("/public/health");
  assert.equal(health.blockchain.connected, true, "Hardhat blockchain must be connected");
  console.log(`[Health] OK — ${health.database}, Block #${health.blockchain.blockNumber}`);

  // STEP 1: Admin logs in and approves pending manufacturer Veritas Botanical Skincare
  const adminLogin = await req("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASS })
  });
  const adminToken = adminLogin.token;
  assert.equal(adminLogin.user.role, "ADMIN");

  const orgsRes = await req("/admin/organizations?status=PENDING", {}, adminToken);
  const veritas = orgsRes.organizations.find((o: any) =>
    o.company_name.includes("Veritas Botanical")
  );
  assert.ok(veritas, "Pending manufacturer Veritas Botanical Skincare must exist");

  const approved = await req(
    `/admin/organizations/${veritas.id}/approve`,
    {
      method: "POST",
      body: JSON.stringify({ notes: "E2E Step 1 KYB Approved" })
    },
    adminToken
  );
  assert.equal(approved.organization.verification_status, "APPROVED");
  assert.match(approved.transaction.txHash, /^0x[a-f0-9]{64}$/);
  console.log(`[STEP 1] Approved Veritas Botanical on-chain: ${approved.transaction.txHash}`);

  // STEP 2: Newly approved Manufacturer logs in and creates a skincare product + batch
  const mfgLogin = await req("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "onboarding@veritasbotanical.example", password: MFG_PASS })
  });
  const mfgToken = mfgLogin.token;
  assert.equal(mfgLogin.user.role, "MANUFACTURER");

  const skuCode = `VER-CAM-${Date.now().toString().slice(-4)}`;
  const product = await req(
    "/manufacturer/products",
    {
      method: "POST",
      body: JSON.stringify({
        sku: skuCode,
        brand: "Veritas Botanical",
        name: "Kyoto Camellia Barrier Repair Serum",
        model: "VB-2026-CAM30",
        category: "Facial Serum",
        volumeMl: "30 ml",
        countryOfOrigin: "Japan",
        description: "Cold-pressed Japanese camellia oil and ceramide skin barrier serum.",
        ingredients: "Camellia Japonica Seed Oil, Squalane, Ceramide NP, Tocopherol"
      })
    },
    mfgToken
  );
  assert.ok(product.id);

  const batch = await req(
    "/manufacturer/batches",
    {
      method: "POST",
      body: JSON.stringify({
        productId: product.id,
        batchNumber: `BCH-VER-${Date.now().toString().slice(-4)}`,
        manufacturingDate: "2026-10-01",
        expiryDate: "2028-10-01",
        facilityLocation: "Kyoto GMP Lab 01, Japan",
        quantityPlanned: 200
      })
    },
    mfgToken
  );
  console.log(`[STEP 2] Manufacturer created SKU ${product.sku} & Batch ${batch.batch_number}`);

  // STEP 3 & 4: Create individual serial number & generate Keccak-256 product hash
  const serial = await req(
    "/manufacturer/serials",
    {
      method: "POST",
      body: JSON.stringify({
        productId: product.id,
        batchId: batch.id
      })
    },
    mfgToken
  );
  assert.match(serial.product_hash, /^0x[a-f0-9]{64}$/);
  console.log(
    `[STEP 3-4] Issued unique serial ${serial.serial_number} with Keccak-256 ${serial.product_hash.slice(0, 18)}...`
  );

  // STEP 5, 6, 7: Register on ProductRegistry smart contract -> confirm tx -> unique QR generated
  const registered = await req(
    `/manufacturer/serials/${serial.id}/register-blockchain`,
    {
      method: "POST",
      body: JSON.stringify({ mode: "local_signer" })
    },
    mfgToken
  );
  assert.match(registered.transaction.txHash, /^0x[a-f0-9]{64}$/);
  assert.ok(registered.qrCode.qr_image_data_url.startsWith("data:image/png;base64,"));
  console.log(
    `[STEP 5-7] Anchored on ProductRegistry (Block #${registered.transaction.blockNumber}, Tx ${registered.transaction.txHash.slice(0, 16)}...) & generated unique QR`
  );

  // STEP 8: Record manufacturing & supply chain events on SupplyChainTracker
  const scEvents = [
    { eventType: "MANUFACTURED", actorOrganization: "Veritas Botanical Skincare K.K.", actorRole: "Manufacturer", location: "Kyoto, Japan", notes: "Passed GMP QC" },
    { eventType: "TRANSFERRED_TO_DISTRIBUTOR", actorOrganization: "Kansai Beauty Logistics", actorRole: "Distributor", location: "Osaka, Japan", notes: "Sealed pallet" },
    { eventType: "TRANSFERRED_TO_RETAILER", actorOrganization: "Ginza Prestige Cosmetics", actorRole: "Retailer", location: "Tokyo, Japan", notes: "Delivered to flagship" },
    { eventType: "AVAILABLE_FOR_SALE", actorOrganization: "Ginza Prestige Cosmetics", actorRole: "Retailer", location: "Tokyo, Japan", notes: "Cleared for retail shelf" }
  ];
  for (const ev of scEvents) {
    const rec = await req(
      `/manufacturer/serials/${serial.id}/supply-chain`,
      {
        method: "POST",
        body: JSON.stringify({ ...ev, mode: "local_signer" })
      },
      mfgToken
    );
    assert.match(rec.blockchain_tx_hash, /^0x[a-f0-9]{64}$/);
  }
  console.log(`[STEP 8] Recorded ${scEvents.length} on-chain supply chain custody milestones`);

  // STEP 9, 10, 11: Consumer scans QR code in Tokyo -> expects VERIFIED + full journey
  const verify1 = await req("/public/verify", {
    method: "POST",
    body: JSON.stringify({
      input: registered.qrCode.verification_url,
      method: "QR_SCAN",
      location: { city: "Tokyo", country: "Japan", countryCode: "JP", latitude: 35.6762, longitude: 139.6503 }
    })
  });
  assert.equal(verify1.status, "VERIFIED");
  assert.equal(verify1.checks.cryptographicHashValid, true);
  assert.equal(verify1.checks.blockchainRegistered, true);
  assert.equal(verify1.journey.length, 4);
  console.log(`[STEP 9-11] Consumer QR scan verified: status=${verify1.status}, journey=${verify1.journey.length} stages`);

  // STEP 12 & 13: Simulate copied QR code scanned from Paris, France moments later (~9,700 km away)
  const verify2 = await req("/public/verify", {
    method: "POST",
    body: JSON.stringify({
      input: registered.qrCode.verification_url,
      method: "QR_SCAN",
      location: { city: "Paris", country: "France", countryCode: "FR", latitude: 48.8566, longitude: 2.3522, source: "SIMULATED_REMOTE_SCAN" }
    })
  });
  assert.equal(verify2.status, "SUSPICIOUS");
  assert.ok(
    verify2.anomalies.some((a: any) => a.ruleCode === "IMPOSSIBLE_GEO_TRAVEL"),
    "Expected IMPOSSIBLE_GEO_TRAVEL anomaly"
  );
  console.log(`[STEP 12-13] Cloned QR remote scan flagged: status=${verify2.status}, riskScore=${verify2.riskScore}`);

  // STEP 14 & 15: Admin investigates alert and revokes authentication on-chain
  const alertsRes = await req("/admin/fraud-alerts", {}, adminToken);
  const targetAlert = alertsRes.alerts.find((a: any) => a.serial_number === serial.serial_number);
  assert.ok(targetAlert, "Fraud alert for newly scanned serial must exist");

  const investigated = await req(
    `/admin/fraud-alerts/${targetAlert.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        investigationStatus: "CONFIRMED_COUNTERFEIT",
        resolutionNotes: "Confirmed cloned QR across Tokyo & Paris within seconds; revoking authentication on-chain.",
        revokeProduct: true
      })
    },
    adminToken
  );
  assert.equal(investigated.alert.investigation_status, "CONFIRMED_COUNTERFEIT");
  assert.match(investigated.revocationTx.txHash, /^0x[a-f0-9]{64}$/);
  console.log(
    `[STEP 14-15] Admin investigated & revoked on-chain (Tx ${investigated.revocationTx.txHash.slice(0, 16)}...)`
  );

  // Confirm consumer now sees REVOKED
  const verify3 = await req("/public/verify", {
    method: "POST",
    body: JSON.stringify({ input: serial.serial_number, method: "MANUAL_SERIAL" })
  });
  assert.equal(verify3.status, "REVOKED");
  console.log(`[Confirm] Consumer re-verification after revocation: status=${verify3.status}`);

  // Verify CSV report export works
  const csvRes = await fetch(`${BASE}/admin/reports/export?type=products`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(csvRes.status, 200);
  const csvText = await csvRes.text();
  assert.ok(csvText.includes("serial_number") && csvText.includes(serial.serial_number));
  console.log(`[Export] Verified CSV export (${csvText.split("\n").length} lines)`);

  console.log("=== ALL 15 END-TO-END STEPS PASSED SUCCESSFULLY! ===");
}

main().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});

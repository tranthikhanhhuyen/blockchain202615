import crypto from "crypto";
import fs from "fs";
import path from "path";
import { env } from "../config/env";
import { db } from "./client";
import { runMigrations } from "./migrate";
import { hashPassword } from "../services/authService";
import {
  approveManufacturerOnChain,
  computeMetadataHash,
  computeProductHash,
  getDeploymentManifest,
  recordSupplyChainEventOnChainLocal,
  registerProductOnChainLocal,
  revokeAuthenticationOnChainLocal
} from "../services/blockchainService";
import { generateAndStoreQrCode } from "../services/qrService";
import {
  DEFAULT_DETECTION_THRESHOLDS,
  LOCATION_ACCURACY_DISCLAIMER
} from "../services/counterfeitEngine";
import { logAudit } from "../services/auditService";

function generateCosmeticSvg(
  filename: string,
  title: string,
  brand: string,
  accent: string,
  bg: string,
  bottleType: "dropper" | "jar" | "tube" | "pump"
) {
  const uploadsDir = env.UPLOADS_DIR;
  try {
    fs.mkdirSync(uploadsDir, { recursive: true });
    const target = path.join(uploadsDir, filename);
    if (!fs.existsSync(target)) {
      const bottleSvg =
        bottleType === "dropper"
          ? `<rect x="148" y="46" width="24" height="32" rx="6" fill="#0F1E3A"/>
             <rect x="140" y="76" width="40" height="18" rx="3" fill="#CBD5E1"/>
             <rect x="115" y="94" width="90" height="148" rx="18" fill="${accent}" opacity="0.92"/>
             <rect x="126" y="128" width="68" height="84" rx="4" fill="#FFFFFF"/>`
          : bottleType === "jar"
          ? `<rect x="104" y="110" width="112" height="26" rx="6" fill="#0F1E3A"/>
             <rect x="100" y="136" width="120" height="104" rx="18" fill="${accent}" opacity="0.9"/>
             <rect x="116" y="158" width="88" height="58" rx="4" fill="#FFFFFF"/>`
          : bottleType === "tube"
          ? `<path d="M122 52 H198 L184 214 H136 Z" fill="${accent}" opacity="0.92"/>
             <rect x="142" y="214" width="36" height="26" rx="4" fill="#0F1E3A"/>
             <rect x="134" y="96" width="52" height="82" rx="4" fill="#FFFFFF"/>`
          : `<rect x="145" y="42" width="30" height="12" rx="3" fill="#0F1E3A"/>
             <rect x="155" y="54" width="10" height="22" fill="#94A3B8"/>
             <rect x="136" y="76" width="48" height="18" rx="4" fill="#0F1E3A"/>
             <rect x="114" y="94" width="92" height="148" rx="14" fill="${accent}" opacity="0.92"/>
             <rect x="126" y="126" width="68" height="86" rx="4" fill="#FFFFFF"/>`;

      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="300" viewBox="0 0 320 300">
  <rect width="320" height="300" rx="12" fill="${bg}"/>
  <circle cx="160" cy="155" r="96" fill="#FFFFFF" opacity="0.55"/>
  ${bottleSvg}
  <text x="160" y="164" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="9" font-weight="700" fill="#0F1E3A" letter-spacing="1.2">${brand
    .slice(0, 14)
    .toUpperCase()}</text>
  <text x="160" y="182" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="8" fill="#475569">${title.slice(
    0,
    18
  )}</text>
  <text x="160" y="274" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="11" font-weight="600" fill="#1E293B">${brand} — ${title}</text>
</svg>`;

      fs.writeFileSync(target, svg, "utf-8");
    }
  } catch {
    // static assets served from public/uploads on read-only FS
  }
  return `/uploads/${filename}`;
}

function generateLogoSvg(filename: string, initials: string, accent: string) {
  const uploadsDir = env.UPLOADS_DIR;
  try {
    fs.mkdirSync(uploadsDir, { recursive: true });
    const target = path.join(uploadsDir, filename);
    if (!fs.existsSync(target)) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <rect width="96" height="96" rx="16" fill="#0F1E3A"/>
  <rect x="8" y="8" width="80" height="80" rx="12" fill="none" stroke="${accent}" stroke-width="2" opacity="0.65"/>
  <text x="48" y="57" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="28" font-weight="700" fill="#FFFFFF" letter-spacing="2">${initials}</text>
</svg>`;
      fs.writeFileSync(target, svg, "utf-8");
    }
  } catch {
    // static assets served from public/uploads on read-only FS
  }
  return `/uploads/${filename}`;
}

export async function seedIfEmpty() {
  console.log("[seed] Running migrations...");
  await runMigrations();

  // Check if already seeded
  const existingUsers = await db.query(`SELECT COUNT(*)::int AS cnt FROM users`);
  if ((existingUsers.rows[0]?.cnt ?? 0) > 0 && !process.argv.includes("--force")) {
    console.log("[seed] Database already contains data. Pass --force to reset and re-seed.");
    await db.close();
    return;
  }

  if (process.argv.includes("--force")) {
    console.log("[seed] Clearing existing tables for clean re-seed...");
    await db.exec(`
      TRUNCATE TABLE
        audit_logs, product_recalls, counterfeit_reports, fraud_alerts,
        scan_locations, verification_records, blockchain_transactions,
        supply_chain_events, qr_codes, product_serials, product_batches,
        products, users, manufacturers, system_settings
      CASCADE;
    `);
  }

  const manifest = getDeploymentManifest(true);
  console.log("[seed] Loaded contract deployment manifest:", manifest.contracts.ProductRegistry.address);

  // Use photorealistic studio cosmetics photography (falling back to generated SVG only if missing)
  const uploadsDir = path.resolve(__dirname, "../../uploads");
  const photoOrFallback = (
    jpgName: string,
    svgName: string,
    title: string,
    brand: string,
    accent: string,
    bg: string,
    bottleType: "dropper" | "jar" | "tube" | "pump"
  ) => {
    if (fs.existsSync(path.join(uploadsDir, jpgName))) {
      return `/uploads/${jpgName}`;
    }
    return generateCosmeticSvg(svgName, title, brand, accent, bg, bottleType);
  };

  const imgDropper = photoOrFallback("lumiere-serum.jpg", "lumiere-serum.svg", "Cellular C+ Serum", "Lumiere Botanics", "#2563EB", "#EFF6FF", "dropper");
  const imgCream = photoOrFallback("lumiere-cream.jpg", "lumiere-cream.svg", "Hydra-Velvet Cream", "Lumiere Botanics", "#1E3A5F", "#F1F5F9", "jar");
  const imgSpf = photoOrFallback("aurelia-spf.jpg", "aurelia-spf.svg", "Clinical UV Shield 50+", "Aurelia Derma", "#0284C7", "#F0F9FF", "tube");
  const imgRetinol = photoOrFallback("aurelia-retinol.jpg", "aurelia-retinol.svg", "Retinal Night Repair", "Aurelia Derma", "#1D4ED8", "#EFF6FF", "pump");
  const imgEssence = photoOrFallback("soraia-essence.jpg", "soraia-essence.svg", "Ceramide Barrier Essence", "Soraia K-Beauty", "#0F766E", "#F0FDFA", "pump");
  const imgAmpoule = photoOrFallback("soraia-ampoule.jpg", "soraia-ampoule.svg", "Peptide Glow Ampoule", "Soraia K-Beauty", "#334155", "#F8FAFC", "dropper");
  const imgEyeCream = photoOrFallback("aurelia-eye.jpg", "aurelia-eye.svg", "Peptide Eye Concentrate", "Aurelia Derma", "#0369A1", "#F0F9FF", "jar");
  const imgCleanser = photoOrFallback("lumiere-cleanser.jpg", "lumiere-cleanser.svg", "Botanical Micellar Gel", "Lumiere Botanics", "#1E40AF", "#EFF6FF", "tube");
  photoOrFallback("default-serum.jpg", "default-serum.svg", "Skincare Formula", "TRUSTCHAIN", "#1E3A8A", "#F8FAFC", "dropper");

  const logoLum = generateLogoSvg("logo-lumiere.svg", "LB", "#60A5FA");
  const logoAur = generateLogoSvg("logo-aurelia.svg", "AD", "#38BDF8");
  const logoSor = generateLogoSvg("logo-soraia.svg", "SK", "#2DD4BF");
  const logoVer = generateLogoSvg("logo-veritas.svg", "VB", "#94A3B8");

  // 1. Seed Manufacturers
  const mfgLumId = crypto.randomUUID();
  const mfgAurId = crypto.randomUUID();
  const mfgSorId = crypto.randomUUID();
  const mfgVerId = crypto.randomUUID(); // PENDING for E2E Step 1

  const wallets = manifest.demoManufacturerWallets;

  const manufacturers = [
    {
      id: mfgLumId,
      name: "Lumiere Botanics Laboratories",
      regNo: "FR-RCS-PARIS-884210",
      country: "France",
      address: "24 Rue du Faubourg Saint-Honore, 75008 Paris, France",
      email: "quality@lumierebotanics.example",
      phone: "+33 1 42 68 55 10",
      website: "https://lumierebotanics.example",
      logo: logoLum,
      wallet: wallets.lumiere,
      status: "APPROVED"
    },
    {
      id: mfgAurId,
      name: "Aurelia Derma Sciences AG",
      regNo: "CH-CHE-419.882.104",
      country: "Switzerland",
      address: "Bahnhofstrasse 62, 8001 Zurich, Switzerland",
      email: "compliance@aureliaderma.example",
      phone: "+41 44 211 90 40",
      website: "https://aureliaderma.example",
      logo: logoAur,
      wallet: wallets.aurelia,
      status: "APPROVED"
    },
    {
      id: mfgSorId,
      name: "Soraia K-Beauty Co., Ltd.",
      regNo: "KR-BIZ-214-88-09431",
      country: "South Korea",
      address: "428 Teheran-ro, Gangnam-gu, Seoul 06192, South Korea",
      email: "regulatory@soraiakbeauty.example",
      phone: "+82 2 554 7820",
      website: "https://soraiakbeauty.example",
      logo: logoSor,
      wallet: wallets.soraia,
      status: "APPROVED"
    },
    {
      id: mfgVerId,
      name: "Veritas Botanical Skincare K.K.",
      regNo: "JP-CORP-1300-01-092411",
      country: "Japan",
      address: "182 Karasuma-dori, Nakagyo Ward, Kyoto 604-8152, Japan",
      email: "onboarding@veritasbotanical.example",
      phone: "+81 75 221 4490",
      website: "https://veritasbotanical.example",
      logo: logoVer,
      wallet: wallets.veritas,
      status: "PENDING"
    }
  ];

  for (const m of manufacturers) {
    await db.query(
      `INSERT INTO manufacturers (
        id, company_name, business_registration_number, country_of_origin, address,
        contact_email, contact_phone, website, logo_url, wallet_address, verification_status,
        approval_notes, approved_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        m.id,
        m.name,
        m.regNo,
        m.country,
        m.address,
        m.email,
        m.phone,
        m.website,
        m.logo,
        m.wallet,
        m.status,
        m.status === "APPROVED" ? "Verified EU/ISO 22716 GMP cosmetics manufacturer" : "Awaiting KYB compliance review",
        m.status === "APPROVED" ? new Date() : null
      ]
    );

    if (m.status === "APPROVED") {
      try {
        const tx = await approveManufacturerOnChain(m.wallet, m.regNo, m.id);
        await db.query(`UPDATE manufacturers SET on_chain_approval_tx = $1 WHERE id = $2`, [
          tx.txHash,
          m.id
        ]);
      } catch (e: any) {
        console.warn(`[seed] approveManufacturer warning for ${m.name}:`, e?.shortMessage || e?.message);
      }
    }
  }

  // 2. Seed Users (Admin + Manufacturers)
  const adminId = crypto.randomUUID();
  const lumUserId = crypto.randomUUID();
  const aurUserId = crypto.randomUUID();
  const sorUserId = crypto.randomUUID();
  const verUserId = crypto.randomUUID();

  const adminPw = await hashPassword(env.SEED_ADMIN_PASSWORD);
  const mfgPw = await hashPassword(env.SEED_MFG_PASSWORD);
  const consumerPw = await hashPassword(env.SEED_CONSUMER_PASSWORD);
  const consumerId = crypto.randomUUID();

  const users = [
    {
      id: adminId,
      email: env.SEED_ADMIN_EMAIL,
      pw: adminPw,
      name: "Claire Vance",
      role: "ADMIN",
      status: "ACTIVE",
      mfgId: null,
      wallet: manifest.adminAddress
    },
    {
      id: lumUserId,
      email: "manufacturer@lumierebotanics.example",
      pw: mfgPw,
      name: "Henri Laurent",
      role: "MANUFACTURER",
      status: "ACTIVE",
      mfgId: mfgLumId,
      wallet: wallets.lumiere
    },
    {
      id: aurUserId,
      email: "manufacturer@aureliaderma.example",
      pw: mfgPw,
      name: "Dr. Elena Meier",
      role: "MANUFACTURER",
      status: "ACTIVE",
      mfgId: mfgAurId,
      wallet: wallets.aurelia
    },
    {
      id: sorUserId,
      email: "manufacturer@soraiakbeauty.example",
      pw: mfgPw,
      name: "Ji-Hoon Park",
      role: "MANUFACTURER",
      status: "ACTIVE",
      mfgId: mfgSorId,
      wallet: wallets.soraia
    },
    {
      id: verUserId,
      email: "onboarding@veritasbotanical.example",
      pw: mfgPw,
      name: "Kenji Takahashi",
      role: "MANUFACTURER",
      status: "PENDING",
      mfgId: mfgVerId,
      wallet: wallets.veritas
    },
    {
      id: consumerId,
      email: env.SEED_CONSUMER_EMAIL,
      pw: consumerPw,
      name: "Minh Anh Nguyen",
      role: "CONSUMER",
      status: "ACTIVE",
      mfgId: null,
      wallet: null
    }
  ];

  for (const u of users) {
    await db.query(
      `INSERT INTO users (id, email, password_hash, full_name, role, status, manufacturer_id, wallet_address)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [u.id, u.email, u.pw, u.name, u.role, u.status, u.mfgId, u.wallet]
    );
  }

  // 3. Seed System Settings
  await db.query(
    `INSERT INTO system_settings (key, value, description, updated_by)
     VALUES ('counterfeit_detection_thresholds', $1::jsonb, $2, $3)`,
    [
      JSON.stringify(DEFAULT_DETECTION_THRESHOLDS),
      "Configurable thresholds for rule-based counterfeit and anomalous QR scan detection.",
      adminId
    ]
  );

  // 4. Seed 8 Cosmetics & Skincare Product Lines
  const productLines = [
    {
      id: crypto.randomUUID(),
      mfgId: mfgLumId,
      sku: "LUM-SER-30",
      brand: "Lumiere Botanics",
      name: "Cellular Radiance Vitamin C+ Serum",
      model: "LB-2026-C15",
      category: "Facial Serum",
      volume: "30 ml",
      origin: "France",
      desc: "Stabilized 15% L-ascorbic acid and ferulic botanical antioxidant serum formulated for clinical brightening and barrier resilience.",
      ingredients: "Aqua, 3-O-Ethyl Ascorbic Acid, Ferulic Acid, Sodium Hyaluronate, Tocopherol, Centella Asiatica Extract",
      img: imgDropper
    },
    {
      id: crypto.randomUUID(),
      mfgId: mfgLumId,
      sku: "LUM-CRM-50",
      brand: "Lumiere Botanics",
      name: "Hydra-Velvet Ceramide Recovery Cream",
      model: "LB-2026-HV50",
      category: "Moisturizer",
      volume: "50 ml",
      origin: "France",
      desc: "Rich biomimetic lipid barrier moisturizer infused with triple ceramides and French thermal mineral complex.",
      ingredients: "Aqua, Squalane, Ceramide NP, Ceramide AP, Shea Butter, Niacinamide, Panthenol",
      img: imgCream
    },
    {
      id: crypto.randomUUID(),
      mfgId: mfgLumId,
      sku: "LUM-CLN-150",
      brand: "Lumiere Botanics",
      name: "Botanical pH-Balanced Micellar Gel Cleanser",
      model: "LB-2026-CL150",
      category: "Cleanser",
      volume: "150 ml",
      origin: "France",
      desc: "Sulfate-free amino acid cleansing gel that removes UV filters and urban particulates without stripping skin lipids.",
      ingredients: "Aqua, Sodium Cocoyl Glutamate, Glycerin, Chamomilla Recutita Extract, Allantoin",
      img: imgCleanser
    },
    {
      id: crypto.randomUUID(),
      mfgId: mfgAurId,
      sku: "AUR-SPF-50",
      brand: "Aurelia Derma",
      name: "Clinical Invisible UV Defense SPF 50+ PA++++",
      model: "AD-UV50-CLIN",
      category: "Sunscreen",
      volume: "50 ml",
      origin: "Switzerland",
      desc: "Broad-spectrum photostable dermatological sunscreen engineered for sensitive post-procedure skin.",
      ingredients: "Aqua, Bis-Ethylhexyloxyphenol Methoxyphenyl Triazine, Diethylamino Hydroxybenzoyl Hexyl Benzoate, Ectoin, Niacinamide",
      img: imgSpf
    },
    {
      id: crypto.randomUUID(),
      mfgId: mfgAurId,
      sku: "AUR-RET-30",
      brand: "Aurelia Derma",
      name: "Encapsulated Retinal 0.1% Night Repair Emulsion",
      model: "AD-RET-01",
      category: "Anti-Aging Treatment",
      volume: "30 ml",
      origin: "Switzerland",
      desc: "Time-released liposomal retinaldehyde treatment targeting fine lines, texture refinement, and evening skin tone.",
      ingredients: "Aqua, Caprylic/Capric Triglyceride, Retinal, Bakuchiol, Bisabolol, Ceramide EOP",
      img: imgRetinol
    },
    {
      id: crypto.randomUUID(),
      mfgId: mfgAurId,
      sku: "AUR-EYE-15",
      brand: "Aurelia Derma",
      name: "Tri-Peptide Firming Eye Concentrate",
      model: "AD-EYE-TP15",
      category: "Eye Care",
      volume: "15 ml",
      origin: "Switzerland",
      desc: "Ophthalmologist-tested peptide complex targeting periorbital elasticity and under-eye microcirculation.",
      ingredients: "Aqua, Palmitoyl Tripeptide-1, Acetyl Hexapeptide-8, Caffeine, Squalane, Hyaluronic Acid",
      img: imgEyeCream
    },
    {
      id: crypto.randomUUID(),
      mfgId: mfgSorId,
      sku: "SOR-ESS-120",
      brand: "Soraia K-Beauty",
      name: "Bio-Ferment Ceramide Barrier Essence",
      model: "SK-BF120",
      category: "Essence & Toner",
      volume: "120 ml",
      origin: "South Korea",
      desc: "Triple-fermented bifida and panthenol essence designed to calm redness and reinforce skin microbiome balance.",
      ingredients: "Bifida Ferment Lysate, Butylene Glycol, Niacinamide, Panthenol, Madecassoside, Ceramide NP",
      img: imgEssence
    },
    {
      id: crypto.randomUUID(),
      mfgId: mfgSorId,
      sku: "SOR-AMP-50",
      brand: "Soraia K-Beauty",
      name: "Collagen Peptide Glass-Skin Ampoule",
      model: "SK-AMP-50",
      category: "Facial Serum",
      volume: "50 ml",
      origin: "South Korea",
      desc: "Low-molecular marine collagen and copper peptide ampoule providing intensive multi-layer hydration.",
      ingredients: "Aqua, Hydrolyzed Collagen, Copper Tripeptide-1, Adenosine, Sodium Hyaluronate, Glycerin",
      img: imgAmpoule
    }
  ];

  for (const p of productLines) {
    await db.query(
      `INSERT INTO products (
        id, manufacturer_id, sku, brand, name, model, category, volume_ml,
        country_of_origin, description, ingredients, image_url, status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'ACTIVE')`,
      [
        p.id,
        p.mfgId,
        p.sku,
        p.brand,
        p.name,
        p.model,
        p.category,
        p.volume,
        p.origin,
        p.desc,
        p.ingredients,
        p.img
      ]
    );
  }

  // 5. Seed Batches (including 2 expired batches for EXPIRED test scenarios)
  const batches = [
    { id: crypto.randomUUID(), prod: productLines[0], batchNo: "BCH-LUM-2601", mfgDate: "2026-01-15", expDate: "2028-01-15", facility: "Paris GMP Lab 02, France", qty: 500, cert: "ISO22716-FR-2601" },
    { id: crypto.randomUUID(), prod: productLines[1], batchNo: "BCH-LUM-2602", mfgDate: "2026-02-10", expDate: "2028-02-10", facility: "Paris GMP Lab 02, France", qty: 400, cert: "ISO22716-FR-2602" },
    { id: crypto.randomUUID(), prod: productLines[2], batchNo: "BCH-LUM-2603", mfgDate: "2026-03-05", expDate: "2028-03-05", facility: "Lyon Formulation Plant, France", qty: 600, cert: "ISO22716-FR-2603" },
    { id: crypto.randomUUID(), prod: productLines[3], batchNo: "BCH-AUR-2604", mfgDate: "2026-02-20", expDate: "2028-02-20", facility: "Zurich Cleanroom Facility, Switzerland", qty: 500, cert: "SWISSMED-2604" },
    { id: crypto.randomUUID(), prod: productLines[4], batchNo: "BCH-AUR-2605", mfgDate: "2026-03-18", expDate: "2028-03-18", facility: "Zurich Cleanroom Facility, Switzerland", qty: 350, cert: "SWISSMED-2605" },
    { id: crypto.randomUUID(), prod: productLines[5], batchNo: "BCH-AUR-2606", mfgDate: "2026-04-02", expDate: "2028-04-02", facility: "Basel Derma Lab, Switzerland", qty: 300, cert: "SWISSMED-2606" },
    { id: crypto.randomUUID(), prod: productLines[6], batchNo: "BCH-SOR-2607", mfgDate: "2026-02-14", expDate: "2028-02-14", facility: "Seongnam Bio-Lab, South Korea", qty: 750, cert: "KFDA-GMP-2607" },
    { id: crypto.randomUUID(), prod: productLines[7], batchNo: "BCH-SOR-2608", mfgDate: "2026-04-12", expDate: "2028-04-12", facility: "Seongnam Bio-Lab, South Korea", qty: 600, cert: "KFDA-GMP-2608" },
    // Expired batch 1 (expired in March 2026)
    { id: crypto.randomUUID(), prod: productLines[6], batchNo: "BCH-SOR-2403-EXP", mfgDate: "2024-03-15", expDate: "2026-03-15", facility: "Seongnam Bio-Lab, South Korea", qty: 200, cert: "KFDA-GMP-2403" },
    // Expired batch 2 (expired in June 2026)
    { id: crypto.randomUUID(), prod: productLines[0], batchNo: "BCH-LUM-2406-EXP", mfgDate: "2024-06-30", expDate: "2026-06-30", facility: "Paris GMP Lab 02, France", qty: 200, cert: "ISO22716-FR-2406" }
  ];

  for (const b of batches) {
    await db.query(
      `INSERT INTO product_batches (
        id, product_id, manufacturer_id, batch_number, manufacturing_date, expiry_date,
        facility_location, quantity_planned, quality_certificate_ref, status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'ACTIVE')`,
      [b.id, b.prod.id, b.prod.mfgId, b.batchNo, b.mfgDate, b.expDate, b.facility, b.qty, b.cert]
    );
  }

  // Helper to get wallet & user by mfgId
  const mfgWalletMap: Record<string, { wallet: string; userId: string; name: string }> = {
    [mfgLumId]: { wallet: wallets.lumiere, userId: lumUserId, name: "Lumiere Botanics Laboratories" },
    [mfgAurId]: { wallet: wallets.aurelia, userId: aurUserId, name: "Aurelia Derma Sciences AG" },
    [mfgSorId]: { wallet: wallets.soraia, userId: sorUserId, name: "Soraia K-Beauty Co., Ltd." }
  };

  // 6. Seed 25 Individually Identifiable Physical Product Units across all 5 states!
  const unitSpecs: Array<{
    serial: string;
    pid: string;
    batchIdx: number;
    scenario: "VERIFIED" | "SUSPICIOUS_GEO" | "SUSPICIOUS_BURST" | "SUSPICIOUS_NO_SC" | "REVOKED_RECALL" | "REVOKED_FRAUD" | "EXPIRED";
    distributor: { name: string; loc: string };
    retailer: { name: string; loc: string };
  }> = [
    // 18 VERIFIED units across Lumiere, Aurelia, Soraia
    { serial: "TC-LUM-2026-0001", pid: "PID-LUM-0001", batchIdx: 0, scenario: "VERIFIED", distributor: { name: "EuroCosmetics Logistics SAS", loc: "Lyon, France" }, retailer: { name: "Maison Beaute Champs-Elysees", loc: "Paris, France" } },
    { serial: "TC-LUM-2026-0002", pid: "PID-LUM-0002", batchIdx: 0, scenario: "VERIFIED", distributor: { name: "EuroCosmetics Logistics SAS", loc: "Lyon, France" }, retailer: { name: "Galeries Apothecary", loc: "London, UK" } },
    { serial: "TC-LUM-2026-0003", pid: "PID-LUM-0003", batchIdx: 0, scenario: "VERIFIED", distributor: { name: "APAC Luxury Beauty Dist.", loc: "Singapore" }, retailer: { name: "Saigon Prestige Skincare", loc: "Ho Chi Minh City, Vietnam" } },
    { serial: "TC-LUM-2026-0004", pid: "PID-LUM-0004", batchIdx: 1, scenario: "VERIFIED", distributor: { name: "EuroCosmetics Logistics SAS", loc: "Frankfurt, Germany" }, retailer: { name: "DermaHaus Boutique", loc: "Munich, Germany" } },
    { serial: "TC-LUM-2026-0005", pid: "PID-LUM-0005", batchIdx: 1, scenario: "VERIFIED", distributor: { name: "Nordic Skincare Supply", loc: "Stockholm, Sweden" }, retailer: { name: "Vela Skin Studio", loc: "Copenhagen, Denmark" } },
    { serial: "TC-LUM-2026-0006", pid: "PID-LUM-0006", batchIdx: 2, scenario: "VERIFIED", distributor: { name: "EuroCosmetics Logistics SAS", loc: "Paris, France" }, retailer: { name: "Pharmacie Saint-Germain", loc: "Paris, France" } },
    { serial: "TC-AUR-2026-0007", pid: "PID-AUR-0007", batchIdx: 3, scenario: "VERIFIED", distributor: { name: "Helvetia MedCosmetic Dist.", loc: "Geneva, Switzerland" }, retailer: { name: "Zurich DermClinic Pharmacy", loc: "Zurich, Switzerland" } },
    { serial: "TC-AUR-2026-0008", pid: "PID-AUR-0008", batchIdx: 3, scenario: "VERIFIED", distributor: { name: "Helvetia MedCosmetic Dist.", loc: "Milan, Italy" }, retailer: { name: "Farmacia Brera Milano", loc: "Milan, Italy" } },
    { serial: "TC-AUR-2026-0009", pid: "PID-AUR-0009", batchIdx: 3, scenario: "VERIFIED", distributor: { name: "APAC Clinical Beauty Hub", loc: "Singapore" }, retailer: { name: "Orchard Skin Atelier", loc: "Singapore" } },
    { serial: "TC-AUR-2026-0010", pid: "PID-AUR-0010", batchIdx: 4, scenario: "VERIFIED", distributor: { name: "Helvetia MedCosmetic Dist.", loc: "Basel, Switzerland" }, retailer: { name: "Clinique Derma Wien", loc: "Vienna, Austria" } },
    { serial: "TC-AUR-2026-0011", pid: "PID-AUR-0011", batchIdx: 4, scenario: "VERIFIED", distributor: { name: "TransAtlantic Skincare Corp.", loc: "Newark, USA" }, retailer: { name: "Soho Apothecary NYC", loc: "New York, USA" } },
    { serial: "TC-AUR-2026-0012", pid: "PID-AUR-0012", batchIdx: 5, scenario: "VERIFIED", distributor: { name: "Helvetia MedCosmetic Dist.", loc: "Zurich, Switzerland" }, retailer: { name: "Lausanne Skin Institute", loc: "Lausanne, Switzerland" } },
    { serial: "TC-SOR-2026-0013", pid: "PID-SOR-0013", batchIdx: 6, scenario: "VERIFIED", distributor: { name: "K-Beauty Global Export", loc: "Incheon, South Korea" }, retailer: { name: "Myeongdong Flagship Store", loc: "Seoul, South Korea" } },
    { serial: "TC-SOR-2026-0014", pid: "PID-SOR-0014", batchIdx: 6, scenario: "VERIFIED", distributor: { name: "K-Beauty Global Export", loc: "Incheon, South Korea" }, retailer: { name: "Shibuya Beauty Vault", loc: "Tokyo, Japan" } },
    { serial: "TC-SOR-2026-0015", pid: "PID-SOR-0015", batchIdx: 6, scenario: "VERIFIED", distributor: { name: "VN K-Skincare Imports", loc: "Ho Chi Minh City, Vietnam" }, retailer: { name: "District 1 Glow Concept", loc: "Ho Chi Minh City, Vietnam" } },
    { serial: "TC-SOR-2026-0016", pid: "PID-SOR-0016", batchIdx: 7, scenario: "VERIFIED", distributor: { name: "K-Beauty Global Export", loc: "Busan, South Korea" }, retailer: { name: "Gangnam Derma Bar", loc: "Seoul, South Korea" } },
    { serial: "TC-SOR-2026-0017", pid: "PID-SOR-0017", batchIdx: 7, scenario: "VERIFIED", distributor: { name: "Pacific Beauty Logistics", loc: "Los Angeles, USA" }, retailer: { name: "K-Glow Beverly Boutique", loc: "Los Angeles, USA" } },
    { serial: "TC-LUM-2026-0018", pid: "PID-LUM-0018", batchIdx: 2, scenario: "VERIFIED", distributor: { name: "EuroCosmetics Logistics SAS", loc: "Brussels, Belgium" }, retailer: { name: "Antwerp Pure Skin", loc: "Antwerp, Belgium" } },

    // 3 SUSPICIOUS units
    { serial: "TC-LUM-2026-S019", pid: "PID-LUM-S019", batchIdx: 0, scenario: "SUSPICIOUS_GEO", distributor: { name: "EuroCosmetics Logistics SAS", loc: "Lyon, France" }, retailer: { name: "Maison Beaute Champs-Elysees", loc: "Paris, France" } },
    { serial: "TC-AUR-2026-S020", pid: "PID-AUR-S020", batchIdx: 3, scenario: "SUSPICIOUS_BURST", distributor: { name: "Helvetia MedCosmetic Dist.", loc: "Geneva, Switzerland" }, retailer: { name: "Zurich DermClinic Pharmacy", loc: "Zurich, Switzerland" } },
    { serial: "TC-SOR-2026-S021", pid: "PID-SOR-S021", batchIdx: 7, scenario: "SUSPICIOUS_NO_SC", distributor: { name: "K-Beauty Global Export", loc: "Incheon, South Korea" }, retailer: { name: "Unverified Gray Channel", loc: "Unknown" } },

    // 2 REVOKED units
    { serial: "TC-LUM-2026-R022", pid: "PID-LUM-R022", batchIdx: 1, scenario: "REVOKED_RECALL", distributor: { name: "EuroCosmetics Logistics SAS", loc: "Lyon, France" }, retailer: { name: "Galeries Apothecary", loc: "London, UK" } },
    { serial: "TC-AUR-2026-R023", pid: "PID-AUR-R023", batchIdx: 4, scenario: "REVOKED_FRAUD", distributor: { name: "Helvetia MedCosmetic Dist.", loc: "Zurich, Switzerland" }, retailer: { name: "Online Marketplace Seizure", loc: "Berlin, Germany" } },

    // 2 EXPIRED units
    { serial: "TC-SOR-2024-E024", pid: "PID-SOR-E024", batchIdx: 8, scenario: "EXPIRED", distributor: { name: "K-Beauty Global Export", loc: "Incheon, South Korea" }, retailer: { name: "Seoul Outlet Store", loc: "Seoul, South Korea" } },
    { serial: "TC-LUM-2024-E025", pid: "PID-LUM-E025", batchIdx: 9, scenario: "EXPIRED", distributor: { name: "EuroCosmetics Logistics SAS", loc: "Lyon, France" }, retailer: { name: "Nice Duty Free", loc: "Nice, France" } }
  ];

  console.log(`[seed] Registering ${unitSpecs.length} physical skincare units on Hardhat blockchain...`);
  const serialIdByCode: Record<string, string> = {};

  for (let i = 0; i < unitSpecs.length; i++) {
    const spec = unitSpecs[i];
    const batch = batches[spec.batchIdx];
    const prod = batch.prod;
    const mfg = mfgWalletMap[prod.mfgId];
    const serialId = crypto.randomUUID();
    serialIdByCode[spec.serial] = serialId;

    const productHash = computeProductHash({
      uniqueProductId: spec.pid,
      serialNumber: spec.serial,
      batchNumber: batch.batchNo,
      sku: prod.sku,
      brand: prod.brand,
      productName: prod.name,
      manufacturerId: prod.mfgId,
      manufacturingDate: batch.mfgDate,
      expiryDate: batch.expDate
    });

    await db.query(
      `INSERT INTO product_serials (
        id, unique_product_id, serial_number, product_id, batch_id, manufacturer_id,
        product_hash, hash_algorithm, registered_on_chain, status, status_reason
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,'KECCAK256',false,'PENDING_REGISTRATION','Pending chain tx')`,
      [serialId, spec.pid, spec.serial, prod.id, batch.id, prod.mfgId, productHash]
    );

    const regTx = await registerProductOnChainLocal({
      walletAddress: mfg.wallet,
      uniqueProductId: spec.pid,
      serialNumber: spec.serial,
      batchNumber: batch.batchNo,
      productHash,
      manufacturingDate: batch.mfgDate,
      expiryDate: batch.expDate,
      productSerialId: serialId,
      manufacturerId: prod.mfgId
    });

    await db.query(
      `UPDATE product_serials
       SET registered_on_chain = true,
           blockchain_registration_id = $1,
           blockchain_tx_hash = $2,
           blockchain_block_number = $3,
           registered_wallet = $4,
           registered_at = NOW(),
           status = 'ACTIVE',
           status_reason = 'Registered on ProductRegistry smart contract'
       WHERE id = $5`,
      [`BLK-${regTx.blockNumber}-${spec.serial}`, regTx.txHash, regTx.blockNumber, regTx.wallet, serialId]
    );

    await generateAndStoreQrCode({
      productSerialId: serialId,
      uniqueProductId: spec.pid,
      serialNumber: spec.serial,
      batchNumber: batch.batchNo,
      productHash
    });

    // Record supply chain journey (skip for SUSPICIOUS_NO_SC to demonstrate missing supply chain detection)
    if (spec.scenario !== "SUSPICIOUS_NO_SC") {
      const stages = [
        { type: "MANUFACTURED", org: mfg.name, role: "Manufacturer", loc: batch.facility, notes: `Batch ${batch.batchNo} passed ISO 22716 QC inspection`, daysAgo: 28 },
        { type: "TRANSFERRED_TO_DISTRIBUTOR", org: spec.distributor.name, role: "Distributor", loc: spec.distributor.loc, notes: "Temperature-controlled pallet handoff sealed", daysAgo: 20 },
        { type: "RECEIVED_BY_DISTRIBUTOR", org: spec.distributor.name, role: "Distributor", loc: spec.distributor.loc, notes: "Inbound serial verification completed at regional hub", daysAgo: 17 },
        { type: "TRANSFERRED_TO_RETAILER", org: spec.retailer.name, role: "Retailer", loc: spec.retailer.loc, notes: "Dispatched to authorized flagship retail partner", daysAgo: 10 },
        { type: "AVAILABLE_FOR_SALE", org: spec.retailer.name, role: "Retailer", loc: spec.retailer.loc, notes: "Received in retail inventory and cleared for consumer sale", daysAgo: 6 }
      ];

      // Put all 5 events on-chain for key showcase units (first 6 + scenario units), and 2 core events on-chain for remaining to keep seed fast
      const fullOnChain = i < 6 || spec.scenario !== "VERIFIED";
      const stagesToUse = fullOnChain ? stages : [stages[0], stages[1], stages[4]];

      for (const st of stagesToUse) {
        const metaHash = computeMetadataHash({ serial: spec.serial, type: st.type, loc: st.loc });
        const scTx = await recordSupplyChainEventOnChainLocal({
          walletAddress: mfg.wallet,
          serialNumber: spec.serial,
          eventType: st.type,
          actorOrganization: st.org,
          location: st.loc,
          metadataHash: metaHash,
          notes: st.notes,
          productSerialId: serialId,
          manufacturerId: prod.mfgId
        });

        const ts = new Date(Date.now() - st.daysAgo * 86400_000);
        await db.query(
          `INSERT INTO supply_chain_events (
            id, product_serial_id, event_type, actor_organization, actor_role,
            location, notes, metadata_hash, blockchain_tx_hash, blockchain_block_number,
            recorded_by, event_timestamp
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [
            crypto.randomUUID(),
            serialId,
            st.type,
            st.org,
            st.role,
            st.loc,
            st.notes,
            metaHash,
            scTx.txHash,
            scTx.blockNumber,
            mfg.userId,
            ts
          ]
        );
      }
    }

    // Scenario-specific records
    if (spec.scenario === "VERIFIED" && i < 10) {
      // Seed realistic past verified consumer scans across the last 7 days
      const vrId = crypto.randomUUID();
      const scannedAt = new Date(Date.now() - (i % 6 + 1) * 86400_000);
      await db.query(
        `INSERT INTO verification_records (
          id, product_serial_id, submitted_identifier, verification_method, result_status,
          explanation, hash_valid, blockchain_verified, supply_chain_consistent, risk_score,
          triggered_rules, client_ip, verified_at
        ) VALUES ($1,$2,$3,'QR_SCAN','VERIFIED',$4,true,true,true,0,'[]'::jsonb,'198.51.100.14',$5)`,
        [
          vrId,
          serialId,
          spec.serial,
          "Unique serial identity and Keccak-256 hash verified against ProductRegistry smart contract.",
          scannedAt
        ]
      );
      await db.query(
        `INSERT INTO scan_locations (
          id, verification_record_id, product_serial_id, city, country, country_code,
          latitude, longitude, location_source, accuracy_disclaimer, scanned_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'INDICATIVE_CLIENT',$9,$10)`,
        [
          crypto.randomUUID(),
          vrId,
          serialId,
          spec.retailer.loc.split(",")[0].trim(),
          spec.retailer.loc.split(",")[1]?.trim() || "France",
          "FR",
          48.8566,
          2.3522,
          LOCATION_ACCURACY_DISCLAIMER,
          scannedAt
        ]
      );
      await db.query(
        `UPDATE qr_codes SET scan_count = 1, first_scanned_at = $1, last_scanned_at = $1 WHERE product_serial_id = $2`,
        [scannedAt, serialId]
      );
    }

    if (spec.scenario === "SUSPICIOUS_GEO") {
      // Paris -> Ho Chi Minh City within 18 minutes (~10,100 km!)
      const vr1 = crypto.randomUUID();
      const vr2 = crypto.randomUUID();
      const t1 = new Date(Date.now() - 45 * 60_000);
      const t2 = new Date(Date.now() - 27 * 60_000);

      await db.query(
        `INSERT INTO verification_records (id, product_serial_id, submitted_identifier, verification_method, result_status, explanation, hash_valid, blockchain_verified, supply_chain_consistent, risk_score, triggered_rules, client_ip, verified_at)
         VALUES ($1,$2,$3,'QR_SCAN','VERIFIED','Initial scan in Paris verified.',true,true,true,0,'[]'::jsonb,'82.64.12.90',$4)`,
        [vr1, serialId, spec.serial, t1]
      );
      await db.query(
        `INSERT INTO scan_locations (id, verification_record_id, product_serial_id, city, country, country_code, latitude, longitude, accuracy_disclaimer, scanned_at)
         VALUES ($1,$2,$3,'Paris','France','FR',48.8566,2.3522,$4,$5)`,
        [crypto.randomUUID(), vr1, serialId, LOCATION_ACCURACY_DISCLAIMER, t1]
      );

      const geoReason = `Indicative geographic anomaly: QR code scanned from Paris, France and Ho Chi Minh City, Vietnam (~10128 km apart) within 18 minutes (~33760 km/h implied). ${LOCATION_ACCURACY_DISCLAIMER}`;
      await db.query(
        `INSERT INTO verification_records (id, product_serial_id, submitted_identifier, verification_method, result_status, explanation, hash_valid, blockchain_verified, supply_chain_consistent, risk_score, triggered_rules, client_ip, verified_at)
         VALUES ($1,$2,$3,'QR_SCAN','SUSPICIOUS',$4,true,true,true,100,'["IMPOSSIBLE_GEO_TRAVEL"]'::jsonb,'113.161.78.22',$5)`,
        [vr2, serialId, spec.serial, geoReason, t2]
      );
      await db.query(
        `INSERT INTO scan_locations (id, verification_record_id, product_serial_id, city, country, country_code, latitude, longitude, accuracy_disclaimer, scanned_at)
         VALUES ($1,$2,$3,'Ho Chi Minh City','Vietnam','VN',10.8231,106.6297,$4,$5)`,
        [crypto.randomUUID(), vr2, serialId, LOCATION_ACCURACY_DISCLAIMER, t2]
      );

      await db.query(
        `UPDATE product_serials SET status = 'SUSPICIOUS', status_reason = $1 WHERE id = $2`,
        [geoReason, serialId]
      );
      await db.query(
        `UPDATE qr_codes SET scan_count = 2, first_scanned_at = $1, last_scanned_at = $2 WHERE product_serial_id = $3`,
        [t1, t2, serialId]
      );
      await db.query(
        `INSERT INTO fraud_alerts (id, product_serial_id, serial_number, unique_product_id, rule_code, detection_reason, risk_level, investigation_status, related_verification_ids, evidence_metadata, detected_at)
         VALUES ($1,$2,$3,$4,'IMPOSSIBLE_GEO_TRAVEL',$5,'CRITICAL','OPEN',$6::jsonb,$7::jsonb,$8)`,
        [
          crypto.randomUUID(),
          serialId,
          spec.serial,
          spec.pid,
          geoReason,
          JSON.stringify([vr1, vr2]),
          JSON.stringify({ distanceKm: 10128, elapsedMinutes: 18, previousLocation: "Paris, France", currentLocation: "Ho Chi Minh City, Vietnam" }),
          t2
        ]
      );
    }

    if (spec.scenario === "SUSPICIOUS_BURST") {
      // 6 repeated scans in 20 minutes
      const vIds: string[] = [];
      for (let s = 0; s < 6; s++) {
        const vid = crypto.randomUUID();
        vIds.push(vid);
        const ts = new Date(Date.now() - (35 - s * 4) * 60_000);
        await db.query(
          `INSERT INTO verification_records (id, product_serial_id, submitted_identifier, verification_method, result_status, explanation, hash_valid, blockchain_verified, supply_chain_consistent, risk_score, triggered_rules, client_ip, verified_at)
           VALUES ($1,$2,$3,'QR_SCAN',$4,$5,true,true,true,$6,$7::jsonb,'178.197.224.11',$8)`,
          [
            vid,
            serialId,
            spec.serial,
            s >= 3 ? "SUSPICIOUS" : "VERIFIED",
            s >= 3 ? "Abnormal repeated scan burst detected within 60-minute window." : "Verified scan",
            s >= 3 ? 75 : 0,
            JSON.stringify(s >= 3 ? ["RAPID_REPEAT_SCANS"] : []),
            ts
          ]
        );
      }
      const burstReason = `Serial ${spec.serial} was scanned 6 times within 60 minutes (threshold: 4). Repeated scans may indicate a cloned QR label printed on multiple counterfeit units.`;
      await db.query(
        `UPDATE product_serials SET status = 'SUSPICIOUS', status_reason = $1 WHERE id = $2`,
        [burstReason, serialId]
      );
      await db.query(
        `UPDATE qr_codes SET scan_count = 6, first_scanned_at = NOW() - INTERVAL '35 minutes', last_scanned_at = NOW() - INTERVAL '15 minutes' WHERE product_serial_id = $1`,
        [serialId]
      );
      await db.query(
        `INSERT INTO fraud_alerts (id, product_serial_id, serial_number, unique_product_id, rule_code, detection_reason, risk_level, investigation_status, related_verification_ids, evidence_metadata)
         VALUES ($1,$2,$3,$4,'RAPID_REPEAT_SCANS',$5,'HIGH','INVESTIGATING',$6::jsonb,$7::jsonb)`,
        [
          crypto.randomUUID(),
          serialId,
          spec.serial,
          spec.pid,
          burstReason,
          JSON.stringify(vIds),
          JSON.stringify({ scanCountInWindow: 6, windowMinutes: 60, threshold: 4 })
        ]
      );
    }

    if (spec.scenario === "SUSPICIOUS_NO_SC") {
      const noScReason = `Product ${spec.serial} has no recorded supply chain custody events prior to consumer scan.`;
      const vid = crypto.randomUUID();
      await db.query(
        `INSERT INTO verification_records (id, product_serial_id, submitted_identifier, verification_method, result_status, explanation, hash_valid, blockchain_verified, supply_chain_consistent, risk_score, triggered_rules, verified_at)
         VALUES ($1,$2,$3,'QR_SCAN','SUSPICIOUS',$4,true,true,false,75,'["MISSING_SUPPLY_CHAIN_EVENTS"]'::jsonb,NOW() - INTERVAL '2 hours')`,
        [vid, serialId, spec.serial, noScReason]
      );
      await db.query(
        `UPDATE product_serials SET status = 'SUSPICIOUS', status_reason = $1 WHERE id = $2`,
        [noScReason, serialId]
      );
      await db.query(
        `INSERT INTO fraud_alerts (id, product_serial_id, serial_number, unique_product_id, rule_code, detection_reason, risk_level, investigation_status, related_verification_ids)
         VALUES ($1,$2,$3,$4,'MISSING_SUPPLY_CHAIN_EVENTS',$5,'HIGH','OPEN',$6::jsonb)`,
        [crypto.randomUUID(), serialId, spec.serial, spec.pid, noScReason, JSON.stringify([vid])]
      );
    }

    if (spec.scenario === "REVOKED_RECALL") {
      const reason = "Recall RCL-2026-A104: Secondary tamper-evident seal integrity deviation reported in transit";
      const revTx = await revokeAuthenticationOnChainLocal({
        walletAddress: mfg.wallet,
        serialNumber: spec.serial,
        reason,
        productSerialId: serialId,
        manufacturerId: prod.mfgId
      });
      await db.query(
        `UPDATE product_serials
         SET status = 'REVOKED', status_reason = $1, revoked_at = NOW(), revoked_by = $2, revocation_tx_hash = $3
         WHERE id = $4`,
        [reason, mfg.userId, revTx.txHash, serialId]
      );
      await db.query(
        `INSERT INTO product_recalls (
          id, recall_code, manufacturer_id, product_serial_id, batch_id, scope, reason, severity,
          status, requested_by, approved_by, revocation_tx_hash, affected_count, executed_at
        ) VALUES ($1,'RCL-2026-A104',$2,$3,$4,'SINGLE_SERIAL',$5,'HIGH','EXECUTED',$6,$7,$8,1,NOW())`,
        [crypto.randomUUID(), prod.mfgId, serialId, batch.id, reason, mfg.userId, adminId, revTx.txHash]
      );
    }

    if (spec.scenario === "REVOKED_FRAUD") {
      const reason = "Confirmed counterfeit QR cloning ring — authentication permanently revoked by TRUSTCHAIN Admin";
      const revTx = await revokeAuthenticationOnChainLocal({
        serialNumber: spec.serial,
        reason,
        productSerialId: serialId,
        manufacturerId: prod.mfgId
      });
      await db.query(
        `UPDATE product_serials
         SET status = 'REVOKED', status_reason = $1, revoked_at = NOW(), revoked_by = $2, revocation_tx_hash = $3
         WHERE id = $4`,
        [reason, adminId, revTx.txHash, serialId]
      );
      await db.query(
        `INSERT INTO fraud_alerts (id, product_serial_id, serial_number, unique_product_id, rule_code, detection_reason, risk_level, investigation_status, assigned_admin_id, resolution_notes, resolved_at)
         VALUES ($1,$2,$3,$4,'DUPLICATE_QR_CLONING',$5,'CRITICAL','CONFIRMED_COUNTERFEIT',$6,$7,NOW())`,
        [
          crypto.randomUUID(),
          serialId,
          spec.serial,
          spec.pid,
          "Cloned serial label found on unauthorized third-party marketplace listings across 3 countries.",
          adminId,
          "Permanently revoked on AuthenticationManager smart contract and escalated to brand legal counsel."
        ]
      );
    }
  }

  // 7. Seed a pending Recall Request for Manufacturer demonstration
  await db.query(
    `INSERT INTO product_recalls (
      id, recall_code, manufacturer_id, product_serial_id, batch_id, scope, reason, severity,
      status, requested_by, affected_count
    ) VALUES ($1,'RCL-2026-B209',$2,$3,$4,'SINGLE_SERIAL',$5,'MEDIUM','REQUESTED',$6,1)`,
    [
      crypto.randomUUID(),
      mfgAurId,
      serialIdByCode["TC-AUR-2026-S020"],
      batches[3].id,
      "Preventive recall requested pending investigation into abnormal scan frequency on unit TC-AUR-2026-S020",
      aurUserId
    ]
  );

  // 8. Seed Consumer Counterfeit Reports
  const reports = [
    {
      ref: "TCR-2026-8F21A9",
      serialId: serialIdByCode["TC-LUM-2026-S019"],
      serial: "TC-LUM-2026-S019",
      cat: "DUPLICATE_QR_CODE",
      desc: "Purchased from an unofficial online reseller; bottle texture felt lighter and TRUSTCHAIN flagged an impossible geographic scan alert.",
      loc: "Ho Chi Minh City, Vietnam",
      seller: "LuxuryBeautyDiscount VN",
      email: "minh.anh@consumer.example",
      status: "LINKED_TO_ALERT"
    },
    {
      ref: "TCR-2026-3C94D2",
      serialId: serialIdByCode["TC-AUR-2026-R023"],
      serial: "TC-AUR-2026-R023",
      cat: "SUSPECTED_FAKE_PACKAGING",
      desc: "Box print spelling error on the ingredient panel and missing foil embossing compared to my previous pharmacy purchase.",
      loc: "Berlin, Germany",
      seller: "FastDeals Marketplace",
      email: "l.schmidt@consumer.example",
      status: "RESOLVED"
    },
    {
      ref: "TCR-2026-5A71E0",
      serialId: null,
      serial: "TC-FAKE-999999",
      cat: "UNVERIFIED_SELLER",
      desc: "QR code did not resolve to any registered product on TRUSTCHAIN. Seller claimed it was authentic parallel import stock.",
      loc: "Bangkok, Thailand",
      seller: "SocialShop Cosmetics",
      email: "n.patel@consumer.example",
      status: "UNDER_REVIEW"
    }
  ];

  for (const r of reports) {
    await db.query(
      `INSERT INTO counterfeit_reports (
        id, reference_number, product_serial_id, submitted_serial, category, description,
        purchase_location, seller_name, reporter_email, status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [crypto.randomUUID(), r.ref, r.serialId, r.serial, r.cat, r.desc, r.loc, r.seller, r.email, r.status]
    );
  }

  // 9. Seed Audit Logs
  await logAudit({
    actorUserId: adminId,
    actorEmail: env.SEED_ADMIN_EMAIL,
    actorRole: "ADMIN",
    action: "PLATFORM_SEEDED",
    entityType: "SYSTEM",
    entityId: "trustchain-init",
    summary: `Initialized TRUSTCHAIN Cosmetics & Skincare ecosystem with ${unitSpecs.length} on-chain registered units across 3 approved manufacturers and 1 pending onboarding request`
  });

  console.log("[seed] Completed successfully!");
  console.log("[seed] Demo accounts ready (passwords configured via .env / SEED_* defaults):");
  console.log(`       ADMIN:        ${env.SEED_ADMIN_EMAIL}`);
  console.log(`       MANUFACTURER: manufacturer@lumierebotanics.example (Approved)`);
  console.log(`       MANUFACTURER: manufacturer@aureliaderma.example (Approved)`);
  console.log(`       MANUFACTURER: manufacturer@soraiakbeauty.example (Approved)`);
  console.log(`       PENDING MFG:  onboarding@veritasbotanical.example (Pending Admin Approval — E2E Step 1)`);
  console.log(`       CONSUMER:     ${env.SEED_CONSUMER_EMAIL}`);
}

if (require.main === module) {
  seedIfEmpty()
    .then(async () => {
      await db.close();
    })
    .catch(async (err) => {
      console.error("[seed] Failed:", err);
      await db.close();
      process.exit(1);
    });
}

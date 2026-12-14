# TRUSTCHAIN
### Blockchain-Powered Product Authentication & Anti-Counterfeiting Platform
**Academic Topic 11: Blockchain Technology for Identifying Fake Products (Cosmetics & Skincare Ecosystem)**

TRUSTCHAIN is a full-stack enterprise web application connecting **Platform Administrators**, **Cosmetics & Skincare Manufacturers**, and **Public Consumers** through Ethereum smart contracts, a normalized PostgreSQL database, a 12-step cryptographic Product Authentication Engine, and a rule-based Counterfeit Detection Engine.

---

## Architecture Overview

```text
blockchain11/
├── blockchain/                  # Hardhat + Solidity 0.8.24 smart contracts & tests
│   ├── contracts/
│   │   ├── ProductRegistry.sol        # Manufacturer RBAC, unit registration, duplicate prevention, Keccak-256 hashes
│   │   ├── SupplyChainTracker.sol     # Immutable chronological custody timeline
│   │   └── AuthenticationManager.sol  # On-chain verification, verification telemetry, authorized revocation
│   ├── scripts/deploy.js              # Deploys all 3 contracts & writes deployments/localhost.json
│   └── test/TrustChain.test.js        # Smart contract unit & access-control test suite
├── backend/                     # Node.js + Express + TypeScript REST API & Engines
│   ├── migrations/001_initial_schema.sql  # All 14 normalized PostgreSQL tables + system_settings
│   └── src/
│       ├── db/                        # Dual PostgreSQL driver (pg Pool OR zero-setup embedded PGlite) + seed.ts
│       ├── services/
│       │   ├── blockchainService.ts   # Ethers.js v6 RPC bridge, tx receipt verification, Keccak-256 hashing
│       │   ├── verificationEngine.ts  # 12-step Product Authentication Engine (5 distinct verification states)
│       │   ├── counterfeitEngine.ts   # 6-rule Counterfeit Detection Engine + configurable thresholds
│       │   ├── qrService.ts           # Unit-unique signed QR payload & PNG generator
│       │   ├── authService.ts         # JWT + bcrypt RBAC (ADMIN, MANUFACTURER)
│       │   └── auditService.ts        # Immutable audit logging
│       ├── routes/                    # auth, public, admin, manufacturer, uploads
│       └── tests/engine.test.ts       # Automated verification & counterfeit engine integration tests
├── frontend/                    # React 18 + Vite + TypeScript + Tailwind CSS + Ethers.js v6 + Recharts
│   └── src/
│       ├── pages/public/              # Home, Verify Product (camera + manual), How It Works, Traceability, Report, About, Login
│       ├── pages/admin/               # 9 Admin Console modules (incl. Detection Center, Explorer, CSV Reports, Settings)
│       └── pages/manufacturer/        # 10 Manufacturer Portal modules (incl. On-Chain Wizard, QR Seals, Supply Chain, Recalls)
├── docker-compose.yml           # Optional external PostgreSQL 16 service
└── .env.example                 # Environment variable template
```

---

## Security & Trust Principles

1. **No QR-Only Authenticity Claim**: TRUSTCHAIN explicitly communicates that a copied QR code alone never proves physical authenticity. Every verification combines on-chain `ProductRegistry` checks, recalculated Keccak-256 hash integrity, authorized manufacturer wallet status, chronological supply chain provenance, and behavioral scan anomaly screening.
2. **Honest Failure Handling**: If the Ethereum RPC node is unreachable, the verification engine returns `UNAVAILABLE` and **never** silently classifies the product as `VERIFIED`.
3. **Indicative Location Disclaimer**: Geographic anomaly detection clearly states that IP/browser location telemetry is indicative only and can be inaccurate, VPN-routed, or spoofed.
4. **Zero Secrets On-Chain or In Frontend**: Passwords, private keys, and sensitive consumer PII are never stored on-chain or hardcoded in frontend bundles.

---

## Quick Start & Setup Instructions

### Prerequisites
- Node.js 20+ and npm 10+
- Optional: MetaMask browser extension (configured for Hardhat Local: RPC `http://127.0.0.1:8545`, Chain ID `31337`)
- Optional: Docker Desktop if you prefer external PostgreSQL (`docker compose up -d`). By default, TRUSTCHAIN uses embedded persistent **PostgreSQL via PGlite** (`backend/data/pgdata`) running the exact same PostgreSQL 16 schema and SQL transactions with zero external setup!

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment (Optional)
```bash
cp .env.example backend/.env
```
To switch from embedded PostgreSQL (PGlite) to Docker PostgreSQL:
```bash
docker compose up -d
# Then set DB_DRIVER=postgres and DATABASE_URL in backend/.env
```

### 3. Start Local Hardhat Ethereum Network & Deploy Smart Contracts
In Terminal 1:
```bash
npm run chain:node
```
In Terminal 2:
```bash
npm run chain:deploy
```

### 4. Migrate Database & Seed Cosmetics Ecosystem (On-Chain + PostgreSQL)
```bash
npm run db:seed -- --force
```
This runs `001_initial_schema.sql`, deploys 25 individually identifiable cosmetics units onto the live Hardhat `ProductRegistry` & `SupplyChainTracker` contracts, generates unique QR codes, and seeds scenarios covering all 5 verification states.

### 5. Start Backend API & Frontend Web Application
In Terminal 2:
```bash
npm run dev:backend
```
In Terminal 3:
```bash
npm run dev:frontend
```
Open **http://localhost:5173** in your browser.

---

## Demo Accounts & Test Serials

Demo passwords are read from environment variables (`SEED_ADMIN_PASSWORD` / `SEED_MFG_PASSWORD`) during seeding (never embedded in frontend code). Default local development seed values:

| Role | Email | Default Seed Password | Organization & Status |
| :--- | :--- | :--- | :--- |
| **ADMIN** | `admin@trustchain.io` | `TrustAdmin!2026` | TRUSTCHAIN Platform Administration (`ACTIVE`) |
| **MANUFACTURER** | `manufacturer@lumierebotanics.example` | `TrustMfg!2026` | Lumiere Botanics Laboratories — France (`APPROVED`) |
| **MANUFACTURER** | `manufacturer@aureliaderma.example` | `TrustMfg!2026` | Aurelia Derma Sciences AG — Switzerland (`APPROVED`) |
| **MANUFACTURER** | `manufacturer@soraiakbeauty.example` | `TrustMfg!2026` | Soraia K-Beauty Co., Ltd. — South Korea (`APPROVED`) |
| **PENDING MFG** | `onboarding@veritasbotanical.example` | `TrustMfg!2026` | Veritas Botanical Skincare K.K. — Japan (`PENDING` — for E2E Step 1!) |
| **CONSUMER** | `consumer@trustchain.example` | `TrustConsumer!2026` | Verified Consumer Account (`ACTIVE` — or sign up directly via Consumer Sign Up) |

### Seeded Verification Scenarios (All 5 States)

| Verification State | Sample Serial Number | Scenario Description |
| :--- | :--- | :--- |
| **VERIFIED** | `TC-LUM-2026-0001` | Authentic Lumiere Vitamin C+ Serum with full on-chain hash & 5-stage supply chain |
| **SUSPICIOUS** | `TC-LUM-2026-S019` | Cloned QR scanned in Paris and Ho Chi Minh City 18 minutes apart (`IMPOSSIBLE_GEO_TRAVEL`) |
| **SUSPICIOUS** | `TC-AUR-2026-S020` | Rapid burst of 6 scans within 60 minutes (`RAPID_REPEAT_SCANS`) |
| **SUSPICIOUS** | `TC-SOR-2026-S021` | Unit scanned with missing supply chain events (`MISSING_SUPPLY_CHAIN_EVENTS`) |
| **REVOKED** | `TC-LUM-2026-R022` | Recalled unit revoked on `AuthenticationManager.sol` (`RCL-2026-A104`) |
| **EXPIRED** | `TC-SOR-2024-E024` | Valid on-chain registration, but expired `2026-03-15` |
| **NOT FOUND** | `TC-FAKE-999999` | Unregistered counterfeit identifier |

---

## Complete 15-Step End-to-End Demonstration Walkthrough

1. **Step 1 (Admin Approves Manufacturer)**: Sign in as `admin@trustchain.io` → **Organizations** → Review **Veritas Botanical Skincare K.K.** (`PENDING`) → Click **Approve & Authorize On-Chain** (calls `ProductRegistry.approveManufacturer`).
2. **Step 2 (Manufacturer Logs In & Creates Product)**: Sign out and sign in as `onboarding@veritasbotanical.example` → **Products** → Create a new Skincare SKU & Production Batch.
3. **Steps 3–6 (Serial, Hash, Blockchain Registration)**: Go to **Register Product** → Generate individual Serial Number & Keccak-256 hash → Connect MetaMask (or click **Register via Authorized Hardhat Node Wallet**) → Confirm real transaction hash & block number.
4. **Step 7 (Unique QR Code)**: Download/print the automatically generated unique QR seal from the confirmation card or **QR Management**.
5. **Step 8 (Supply Chain Events)**: Go to **Supply Chain** → Record `MANUFACTURED`, `TRANSFERRED_TO_DISTRIBUTOR`, `TRANSFERRED_TO_RETAILER`, and `AVAILABLE_FOR_SALE` on `SupplyChainTracker.sol`.
6. **Steps 9–11 (Consumer Verification)**: Open **Verify Product** (public portal) → Scan the QR code or enter the serial number → View the **VERIFIED** status, 9-point cryptographic checks, and complete product journey.
7. **Steps 12–13 (Simulate Cloned QR Remote Scan)**: On the Verification Result banner, click **Simulate Remote Cloned QR Scan** (or change Indicative Scan Location to Ho Chi Minh City / New York and re-verify) → The Counterfeit Detection Engine flags `IMPOSSIBLE_GEO_TRAVEL` and switches the result to **SUSPICIOUS**.
8. **Steps 14–15 (Admin Investigation & Revocation)**: Sign in as `admin@trustchain.io` → **Counterfeit Detection** → Open the newly generated alert → Click **Investigate** → Select `CONFIRMED COUNTERFEIT` and check **Revoke product authentication on-chain immediately** (or execute revocation from Manufacturer **Product Recalls**) → Re-verifying the serial as a consumer now shows **REVOKED** with on-chain proof.

---

## Automated Tests

```bash
# Smart contract unit & access control tests (Hardhat)
npm run chain:test

# Backend Verification Engine, QR, Hashing & Counterfeit Engine tests
npm run test:backend
```

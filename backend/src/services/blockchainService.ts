import crypto from "crypto";
import fs from "fs";
import path from "path";
import { ethers } from "ethers";
import { env } from "../config/env";
import { db, DbExecutor } from "../db/client";

export function isSimulatedMode(): boolean {
  return env.BLOCKCHAIN_MODE === "simulated";
}

let simTablesReady = false;
async function ensureSimTables(): Promise<void> {
  if (simTablesReady) return;
  await db.exec(`
    CREATE TABLE IF NOT EXISTS _sim_blocks (
      id SERIAL PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS _sim_manufacturers (
      wallet_address TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      authorized BOOLEAN NOT NULL DEFAULT TRUE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS _sim_products (
      serial_number TEXT PRIMARY KEY,
      unique_product_id TEXT UNIQUE NOT NULL,
      batch_number TEXT NOT NULL,
      product_hash TEXT NOT NULL,
      manufacturer_wallet TEXT NOT NULL,
      manufacturing_date BIGINT NOT NULL,
      expiry_date BIGINT NOT NULL,
      registered_at BIGINT NOT NULL,
      status INT NOT NULL DEFAULT 1,
      status_reason TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS _sim_events (
      id SERIAL PRIMARY KEY,
      serial_number TEXT NOT NULL,
      event_type INT NOT NULL,
      actor_org TEXT NOT NULL,
      location TEXT NOT NULL,
      metadata_hash TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      recorded_by TEXT NOT NULL,
      timestamp BIGINT NOT NULL
    );
  `);
  simTablesReady = true;
}

async function nextSimBlock(seedMaterial: string): Promise<{ blockNumber: number; txHash: string; gasUsed: string }> {
  await ensureSimTables();
  const res = await db.query<{ id: number }>("INSERT INTO _sim_blocks DEFAULT VALUES RETURNING id");
  const blockNumber = 1000 + Number(res.rows[0].id);
  const txHash = ethers.keccak256(
    ethers.toUtf8Bytes(`${blockNumber}:${seedMaterial}:${crypto.randomBytes(8).toString("hex")}`)
  );
  const gasUsed = String(75000 + (blockNumber % 45000));
  return { blockNumber, txHash, gasUsed };
}

export interface ContractArtifact {
  address: string;
  abi: any[];
}

export interface DeploymentManifest {
  network: string;
  chainId: number;
  deployedAt: string;
  adminAddress: string;
  demoManufacturerWallets: Record<string, string>;
  contracts: {
    ProductRegistry: ContractArtifact;
    SupplyChainTracker: ContractArtifact;
    AuthenticationManager: ContractArtifact;
  };
}

export const SUPPLY_CHAIN_EVENT_ENUM: Record<string, number> = {
  MANUFACTURED: 0,
  PACKAGED: 1,
  TRANSFERRED_TO_DISTRIBUTOR: 2,
  RECEIVED_BY_DISTRIBUTOR: 3,
  TRANSFERRED_TO_RETAILER: 4,
  RECEIVED_BY_RETAILER: 5,
  AVAILABLE_FOR_SALE: 6,
  RECALL_INITIATED: 7
};

export const VERIFICATION_OUTCOME_ENUM: Record<string, number> = {
  NOT_FOUND: 0,
  VERIFIED: 1,
  SUSPICIOUS: 2,
  REVOKED: 3,
  EXPIRED: 4
};

export interface ProductHashInput {
  uniqueProductId: string;
  serialNumber: string;
  batchNumber: string;
  sku: string;
  brand: string;
  productName: string;
  manufacturerId: string;
  manufacturingDate: string;
  expiryDate: string;
}

export function normalizeDateStr(d: string | Date): string {
  if (d instanceof Date) {
    return d.toISOString().slice(0, 10);
  }
  return String(d).slice(0, 10);
}

/**
 * Computes a deterministic Keccak-256 cryptographic hash representing a physical unit's
 * immutable identity attributes. Used both at registration and during consumer verification.
 */
export function computeProductHash(input: ProductHashInput): string {
  const canonical = JSON.stringify({
    batchNumber: input.batchNumber.trim(),
    brand: input.brand.trim(),
    expiryDate: normalizeDateStr(input.expiryDate),
    manufacturerId: input.manufacturerId.trim(),
    manufacturingDate: normalizeDateStr(input.manufacturingDate),
    productName: input.productName.trim(),
    serialNumber: input.serialNumber.trim(),
    sku: input.sku.trim(),
    uniqueProductId: input.uniqueProductId.trim()
  });
  return ethers.keccak256(ethers.toUtf8Bytes(canonical));
}

export function computeMetadataHash(payload: Record<string, unknown>): string {
  return ethers.keccak256(ethers.toUtf8Bytes(JSON.stringify(payload)));
}

let cachedManifest: DeploymentManifest | null = null;
let cachedProvider: ethers.JsonRpcProvider | null = null;

export function getDeploymentManifest(forceReload = false): DeploymentManifest {
  if (cachedManifest && !forceReload) return cachedManifest;
  const candidates = [
    env.CONTRACTS_DEPLOYMENT_FILE,
    path.resolve(__dirname, "../../deployments/localhost.json"),
    path.resolve(process.cwd(), "blockchain/deployments/localhost.json"),
    path.resolve(process.cwd(), "backend/deployments/localhost.json")
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) {
    throw new Error(
      `Smart contract deployment manifest not found at ${env.CONTRACTS_DEPLOYMENT_FILE}. Run Hardhat deploy first.`
    );
  }
  const raw = fs.readFileSync(found, "utf-8");
  cachedManifest = JSON.parse(raw) as DeploymentManifest;
  return cachedManifest;
}

export function getProvider(): ethers.JsonRpcProvider {
  if (!cachedProvider) {
    cachedProvider = new ethers.JsonRpcProvider(env.BLOCKCHAIN_RPC_URL);
  }
  return cachedProvider;
}

export async function getChainHealth(): Promise<{
  connected: boolean;
  chainId?: number;
  blockNumber?: number;
  network?: string;
  contracts?: Record<string, string>;
  error?: string;
}> {
  if (isSimulatedMode()) {
    await ensureSimTables();
    const manifest = getDeploymentManifest();
    const blk = await db.query<{ cnt: number }>("SELECT COALESCE(MAX(id), 0)::int AS cnt FROM _sim_blocks");
    return {
      connected: true,
      chainId: manifest.chainId || 31337,
      blockNumber: 1000 + Number(blk.rows[0]?.cnt || 0),
      network: "trustchain-simulated-ledger",
      contracts: {
        ProductRegistry: manifest.contracts.ProductRegistry.address,
        SupplyChainTracker: manifest.contracts.SupplyChainTracker.address,
        AuthenticationManager: manifest.contracts.AuthenticationManager.address
      }
    };
  }
  try {
    const provider = getProvider();
    const [network, blockNumber] = await Promise.all([
      provider.getNetwork(),
      provider.getBlockNumber()
    ]);
    const manifest = getDeploymentManifest();
    // Confirm ProductRegistry actually has bytecode at deployed address
    const code = await provider.getCode(manifest.contracts.ProductRegistry.address);
    if (!code || code === "0x") {
      return {
        connected: false,
        error: "Hardhat RPC is reachable, but TRUSTCHAIN contracts are not deployed at the manifest addresses."
      };
    }
    return {
      connected: true,
      chainId: Number(network.chainId),
      blockNumber,
      network: manifest.network,
      contracts: {
        ProductRegistry: manifest.contracts.ProductRegistry.address,
        SupplyChainTracker: manifest.contracts.SupplyChainTracker.address,
        AuthenticationManager: manifest.contracts.AuthenticationManager.address
      }
    };
  } catch (err: any) {
    return {
      connected: false,
      error: err?.message || "Unable to connect to Ethereum RPC node"
    };
  }
}

/**
 * Resolves an unlocked local Hardhat RPC signer by wallet address (no private keys in source code).
 */
async function getLocalSigner(walletAddress?: string): Promise<ethers.JsonRpcSigner> {
  const provider = getProvider();
  const accounts = await provider.listAccounts();
  if (accounts.length === 0) {
    throw new Error("No unlocked signers available on the connected RPC node");
  }
  if (walletAddress) {
    const target = walletAddress.toLowerCase();
    const matched = accounts.find((a) => a.address.toLowerCase() === target);
    if (matched) return matched;
  }
  return accounts[0];
}

export function getReadContracts() {
  const manifest = getDeploymentManifest();
  const provider = getProvider();
  return {
    manifest,
    registry: new ethers.Contract(
      manifest.contracts.ProductRegistry.address,
      manifest.contracts.ProductRegistry.abi,
      provider
    ),
    tracker: new ethers.Contract(
      manifest.contracts.SupplyChainTracker.address,
      manifest.contracts.SupplyChainTracker.abi,
      provider
    ),
    authManager: new ethers.Contract(
      manifest.contracts.AuthenticationManager.address,
      manifest.contracts.AuthenticationManager.abi,
      provider
    )
  };
}

export async function recordBlockchainTx(
  params: {
    txHash: string;
    blockNumber: number;
    fromWallet: string;
    contractName: "ProductRegistry" | "SupplyChainTracker" | "AuthenticationManager";
    contractAddress: string;
    eventType: string;
    status?: "CONFIRMED" | "FAILED" | "PENDING";
    gasUsed?: string;
    productSerialId?: string | null;
    manufacturerId?: string | null;
    payloadSummary?: Record<string, unknown>;
    txTimestamp?: Date;
  },
  executor: DbExecutor = db
) {
  await executor.query(
    `INSERT INTO blockchain_transactions (
      id, tx_hash, block_number, from_wallet, contract_name, contract_address,
      event_type, status, gas_used, product_serial_id, manufacturer_id,
      payload_summary, tx_timestamp
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13)
    ON CONFLICT (tx_hash) DO NOTHING`,
    [
      crypto.randomUUID(),
      params.txHash,
      params.blockNumber,
      params.fromWallet,
      params.contractName,
      params.contractAddress,
      params.eventType,
      params.status ?? "CONFIRMED",
      params.gasUsed ?? "0",
      params.productSerialId ?? null,
      params.manufacturerId ?? null,
      JSON.stringify(params.payloadSummary ?? {}),
      params.txTimestamp ?? new Date()
    ]
  );
}

export async function approveManufacturerOnChain(
  walletAddress: string,
  orgId: string,
  manufacturerId: string
): Promise<{ txHash: string; blockNumber: number; gasUsed: string }> {
  const manifest = getDeploymentManifest();
  if (isSimulatedMode()) {
    await ensureSimTables();
    await db.query(
      `INSERT INTO _sim_manufacturers (wallet_address, org_id, authorized, updated_at)
       VALUES ($1, $2, TRUE, NOW())
       ON CONFLICT (wallet_address) DO UPDATE SET org_id = EXCLUDED.org_id, authorized = TRUE, updated_at = NOW()`,
      [walletAddress.toLowerCase(), orgId]
    );
    const { txHash, blockNumber, gasUsed } = await nextSimBlock(`approve:${walletAddress}:${orgId}`);
    await recordBlockchainTx({
      txHash,
      blockNumber,
      fromWallet: manifest.adminAddress,
      contractName: "ProductRegistry",
      contractAddress: manifest.contracts.ProductRegistry.address,
      eventType: "ManufacturerApproved",
      gasUsed,
      manufacturerId,
      payloadSummary: { approvedWallet: walletAddress, orgId }
    });
    return { txHash, blockNumber, gasUsed };
  }
  const adminSigner = await getLocalSigner(manifest.adminAddress);
  const registry = new ethers.Contract(
    manifest.contracts.ProductRegistry.address,
    manifest.contracts.ProductRegistry.abi,
    adminSigner
  );

  const tx = await registry.approveManufacturer(walletAddress, orgId);
  const receipt = await tx.wait();

  await recordBlockchainTx({
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    fromWallet: adminSigner.address,
    contractName: "ProductRegistry",
    contractAddress: manifest.contracts.ProductRegistry.address,
    eventType: "ManufacturerApproved",
    gasUsed: receipt.gasUsed.toString(),
    manufacturerId,
    payloadSummary: { approvedWallet: walletAddress, orgId }
  });

  return {
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed.toString()
  };
}

export async function revokeManufacturerOnChain(
  walletAddress: string,
  reason: string,
  manufacturerId: string
): Promise<{ txHash: string; blockNumber: number } | null> {
  const manifest = getDeploymentManifest();
  if (isSimulatedMode()) {
    await ensureSimTables();
    const cur = await db.query<{ authorized: boolean }>(
      "SELECT authorized FROM _sim_manufacturers WHERE wallet_address = $1",
      [walletAddress.toLowerCase()]
    );
    if (!cur.rows[0]?.authorized) return null;
    await db.query(
      "UPDATE _sim_manufacturers SET authorized = FALSE, updated_at = NOW() WHERE wallet_address = $1",
      [walletAddress.toLowerCase()]
    );
    const { txHash, blockNumber, gasUsed } = await nextSimBlock(`revokeMfg:${walletAddress}`);
    await recordBlockchainTx({
      txHash,
      blockNumber,
      fromWallet: manifest.adminAddress,
      contractName: "ProductRegistry",
      contractAddress: manifest.contracts.ProductRegistry.address,
      eventType: "ManufacturerRevoked",
      gasUsed,
      manufacturerId,
      payloadSummary: { revokedWallet: walletAddress, reason }
    });
    return { txHash, blockNumber };
  }
  const adminSigner = await getLocalSigner(manifest.adminAddress);
  const registry = new ethers.Contract(
    manifest.contracts.ProductRegistry.address,
    manifest.contracts.ProductRegistry.abi,
    adminSigner
  );

  const isApproved: boolean = await registry.authorizedManufacturers(walletAddress);
  if (!isApproved) return null;

  const tx = await registry.revokeManufacturer(walletAddress, reason);
  const receipt = await tx.wait();

  await recordBlockchainTx({
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    fromWallet: adminSigner.address,
    contractName: "ProductRegistry",
    contractAddress: manifest.contracts.ProductRegistry.address,
    eventType: "ManufacturerRevoked",
    gasUsed: receipt.gasUsed.toString(),
    manufacturerId,
    payloadSummary: { revokedWallet: walletAddress, reason }
  });

  return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
}

/**
 * Registers a product unit on-chain using the manufacturer's local Hardhat signer
 * (used by seed script and explicit local-node signing fallback when MetaMask is absent).
 */
export async function registerProductOnChainLocal(params: {
  walletAddress: string;
  uniqueProductId: string;
  serialNumber: string;
  batchNumber: string;
  productHash: string;
  manufacturingDate: string;
  expiryDate: string;
  productSerialId: string;
  manufacturerId: string;
}) {
  const manifest = getDeploymentManifest();
  if (isSimulatedMode()) {
    await ensureSimTables();
    const mfgTs = Math.floor(new Date(params.manufacturingDate).getTime() / 1000);
    const expTs = Math.floor(new Date(params.expiryDate).getTime() / 1000);
    const nowTs = Math.floor(Date.now() / 1000);
    const dup = await db.query(
      "SELECT 1 FROM _sim_products WHERE serial_number = $1 OR unique_product_id = $2",
      [params.serialNumber, params.uniqueProductId]
    );
    if (dup.rows.length > 0) {
      throw new Error("Product serial or uniqueProductId is already registered on-chain.");
    }
    await db.query(
      `INSERT INTO _sim_products (
        serial_number, unique_product_id, batch_number, product_hash, manufacturer_wallet,
        manufacturing_date, expiry_date, registered_at, status, status_reason
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1,'')`,
      [
        params.serialNumber,
        params.uniqueProductId,
        params.batchNumber,
        params.productHash,
        params.walletAddress,
        mfgTs,
        expTs,
        nowTs
      ]
    );
    const { txHash, blockNumber, gasUsed } = await nextSimBlock(`reg:${params.serialNumber}:${params.productHash}`);
    await recordBlockchainTx({
      txHash,
      blockNumber,
      fromWallet: params.walletAddress,
      contractName: "ProductRegistry",
      contractAddress: manifest.contracts.ProductRegistry.address,
      eventType: "ProductRegistered",
      gasUsed,
      productSerialId: params.productSerialId,
      manufacturerId: params.manufacturerId,
      payloadSummary: {
        uniqueProductId: params.uniqueProductId,
        serialNumber: params.serialNumber,
        batchNumber: params.batchNumber,
        productHash: params.productHash
      }
    });
    return { txHash, blockNumber, gasUsed, wallet: params.walletAddress };
  }
  const signer = await getLocalSigner(params.walletAddress);
  const registry = new ethers.Contract(
    manifest.contracts.ProductRegistry.address,
    manifest.contracts.ProductRegistry.abi,
    signer
  );

  const mfgTs = Math.floor(new Date(params.manufacturingDate).getTime() / 1000);
  const expTs = Math.floor(new Date(params.expiryDate).getTime() / 1000);

  const tx = await registry.registerProduct(
    params.uniqueProductId,
    params.serialNumber,
    params.batchNumber,
    params.productHash,
    mfgTs,
    expTs
  );
  const receipt = await tx.wait();

  await recordBlockchainTx({
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    fromWallet: signer.address,
    contractName: "ProductRegistry",
    contractAddress: manifest.contracts.ProductRegistry.address,
    eventType: "ProductRegistered",
    gasUsed: receipt.gasUsed.toString(),
    productSerialId: params.productSerialId,
    manufacturerId: params.manufacturerId,
    payloadSummary: {
      uniqueProductId: params.uniqueProductId,
      serialNumber: params.serialNumber,
      batchNumber: params.batchNumber,
      productHash: params.productHash
    }
  });

  return {
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed.toString(),
    wallet: signer.address
  };
}

/**
 * Verifies a MetaMask-broadcasted ProductRegistered transaction directly against the blockchain.
 */
export async function verifySubmittedRegistrationTx(params: {
  txHash: string;
  expectedSerialNumber: string;
  expectedProductHash: string;
}) {
  const manifest = getDeploymentManifest();
  const provider = getProvider();
  const receipt = await provider.getTransactionReceipt(params.txHash);
  if (!receipt || receipt.status !== 1) {
    throw new Error("Blockchain transaction was not found or reverted on-chain.");
  }

  const iface = new ethers.Interface(manifest.contracts.ProductRegistry.abi);
  let matchedEvent: ethers.LogDescription | null = null;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== manifest.contracts.ProductRegistry.address.toLowerCase()) {
      continue;
    }
    try {
      const parsed = iface.parseLog(log);
      if (parsed && parsed.name === "ProductRegistered") {
        matchedEvent = parsed;
        break;
      }
    } catch {
      // ignore unrelated logs
    }
  }

  if (!matchedEvent) {
    throw new Error("Transaction receipt does not contain a ProductRegistered event.");
  }

  const eventSerial = String(matchedEvent.args.serialNumber);
  const eventHash = String(matchedEvent.args.productHash);
  if (eventSerial !== params.expectedSerialNumber) {
    throw new Error(
      `On-chain serial mismatch: expected ${params.expectedSerialNumber}, got ${eventSerial}`
    );
  }
  if (eventHash.toLowerCase() !== params.expectedProductHash.toLowerCase()) {
    throw new Error("On-chain productHash does not match computed cryptographic hash.");
  }

  return {
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    fromWallet: receipt.from,
    gasUsed: receipt.gasUsed.toString(),
    contractAddress: manifest.contracts.ProductRegistry.address
  };
}

export async function recordSupplyChainEventOnChainLocal(params: {
  walletAddress?: string;
  serialNumber: string;
  eventType: string;
  actorOrganization: string;
  location: string;
  metadataHash: string;
  notes: string;
  productSerialId: string;
  manufacturerId: string;
}) {
  const manifest = getDeploymentManifest();
  if (isSimulatedMode()) {
    await ensureSimTables();
    const enumVal = SUPPLY_CHAIN_EVENT_ENUM[params.eventType];
    if (enumVal === undefined) {
      throw new Error(`Unsupported supply chain event type: ${params.eventType}`);
    }
    const fromWallet = params.walletAddress || manifest.adminAddress;
    const nowTs = Math.floor(Date.now() / 1000);
    await db.query(
      `INSERT INTO _sim_events (
        serial_number, event_type, actor_org, location, metadata_hash, notes, recorded_by, timestamp
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        params.serialNumber,
        enumVal,
        params.actorOrganization,
        params.location,
        params.metadataHash,
        params.notes || "",
        fromWallet,
        nowTs
      ]
    );
    const { txHash, blockNumber, gasUsed } = await nextSimBlock(`sc:${params.serialNumber}:${params.eventType}`);
    await recordBlockchainTx({
      txHash,
      blockNumber,
      fromWallet,
      contractName: "SupplyChainTracker",
      contractAddress: manifest.contracts.SupplyChainTracker.address,
      eventType: `SupplyChain:${params.eventType}`,
      gasUsed,
      productSerialId: params.productSerialId,
      manufacturerId: params.manufacturerId,
      payloadSummary: {
        serialNumber: params.serialNumber,
        eventType: params.eventType,
        actorOrganization: params.actorOrganization,
        location: params.location
      }
    });
    return { txHash, blockNumber, gasUsed, fromWallet };
  }
  const signer = await getLocalSigner(params.walletAddress || manifest.adminAddress);
  const tracker = new ethers.Contract(
    manifest.contracts.SupplyChainTracker.address,
    manifest.contracts.SupplyChainTracker.abi,
    signer
  );

  const enumVal = SUPPLY_CHAIN_EVENT_ENUM[params.eventType];
  if (enumVal === undefined) {
    throw new Error(`Unsupported supply chain event type: ${params.eventType}`);
  }

  const tx = await tracker.recordEvent(
    params.serialNumber,
    enumVal,
    params.actorOrganization,
    params.location,
    params.metadataHash,
    params.notes || ""
  );
  const receipt = await tx.wait();

  await recordBlockchainTx({
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    fromWallet: signer.address,
    contractName: "SupplyChainTracker",
    contractAddress: manifest.contracts.SupplyChainTracker.address,
    eventType: `SupplyChain:${params.eventType}`,
    gasUsed: receipt.gasUsed.toString(),
    productSerialId: params.productSerialId,
    manufacturerId: params.manufacturerId,
    payloadSummary: {
      serialNumber: params.serialNumber,
      eventType: params.eventType,
      actorOrganization: params.actorOrganization,
      location: params.location
    }
  });

  return {
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed.toString(),
    fromWallet: signer.address
  };
}

export async function verifySubmittedSupplyChainTx(params: {
  txHash: string;
  expectedSerialNumber: string;
}) {
  const manifest = getDeploymentManifest();
  const provider = getProvider();
  const receipt = await provider.getTransactionReceipt(params.txHash);
  if (!receipt || receipt.status !== 1) {
    throw new Error("Supply chain transaction not found or reverted on-chain.");
  }

  const iface = new ethers.Interface(manifest.contracts.SupplyChainTracker.abi);
  let matched = false;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== manifest.contracts.SupplyChainTracker.address.toLowerCase()) {
      continue;
    }
    try {
      const parsed = iface.parseLog(log);
      if (
        parsed &&
        parsed.name === "SupplyChainEventRecorded" &&
        String(parsed.args.serialNumber) === params.expectedSerialNumber
      ) {
        matched = true;
        break;
      }
    } catch {
      // ignore
    }
  }

  if (!matched) {
    throw new Error("Transaction does not contain a matching SupplyChainEventRecorded event.");
  }

  return {
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    fromWallet: receipt.from,
    gasUsed: receipt.gasUsed.toString(),
    contractAddress: manifest.contracts.SupplyChainTracker.address
  };
}

export async function revokeAuthenticationOnChainLocal(params: {
  walletAddress?: string;
  serialNumber: string;
  reason: string;
  productSerialId: string;
  manufacturerId: string;
}) {
  const manifest = getDeploymentManifest();
  if (isSimulatedMode()) {
    await ensureSimTables();
    const fromWallet = params.walletAddress || manifest.adminAddress;
    await db.query(
      "UPDATE _sim_products SET status = 2, status_reason = $2 WHERE serial_number = $1",
      [params.serialNumber, params.reason]
    );
    const { txHash, blockNumber, gasUsed } = await nextSimBlock(`revoke:${params.serialNumber}`);
    await recordBlockchainTx({
      txHash,
      blockNumber,
      fromWallet,
      contractName: "AuthenticationManager",
      contractAddress: manifest.contracts.AuthenticationManager.address,
      eventType: "AuthenticationRevoked",
      gasUsed,
      productSerialId: params.productSerialId,
      manufacturerId: params.manufacturerId,
      payloadSummary: {
        serialNumber: params.serialNumber,
        reason: params.reason
      }
    });
    return { txHash, blockNumber, gasUsed, fromWallet };
  }
  const signer = await getLocalSigner(params.walletAddress || manifest.adminAddress);
  const authManager = new ethers.Contract(
    manifest.contracts.AuthenticationManager.address,
    manifest.contracts.AuthenticationManager.abi,
    signer
  );

  const tx = await authManager.revokeAuthentication(params.serialNumber, params.reason);
  const receipt = await tx.wait();

  await recordBlockchainTx({
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    fromWallet: signer.address,
    contractName: "AuthenticationManager",
    contractAddress: manifest.contracts.AuthenticationManager.address,
    eventType: "AuthenticationRevoked",
    gasUsed: receipt.gasUsed.toString(),
    productSerialId: params.productSerialId,
    manufacturerId: params.manufacturerId,
    payloadSummary: {
      serialNumber: params.serialNumber,
      reason: params.reason
    }
  });

  return {
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed.toString(),
    fromWallet: signer.address
  };
}

export async function verifySubmittedRevocationTx(params: {
  txHash: string;
  expectedSerialNumber: string;
}) {
  const manifest = getDeploymentManifest();
  const provider = getProvider();
  const receipt = await provider.getTransactionReceipt(params.txHash);
  if (!receipt || receipt.status !== 1) {
    throw new Error("Revocation transaction not found or reverted on-chain.");
  }

  const iface = new ethers.Interface(manifest.contracts.AuthenticationManager.abi);
  let matched = false;
  for (const log of receipt.logs) {
    if (
      log.address.toLowerCase() !== manifest.contracts.AuthenticationManager.address.toLowerCase()
    ) {
      continue;
    }
    try {
      const parsed = iface.parseLog(log);
      if (
        parsed &&
        parsed.name === "AuthenticationRevoked" &&
        String(parsed.args.serialNumber) === params.expectedSerialNumber
      ) {
        matched = true;
        break;
      }
    } catch {
      // ignore
    }
  }

  if (!matched) {
    throw new Error("Transaction does not contain a matching AuthenticationRevoked event.");
  }

  return {
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    fromWallet: receipt.from,
    gasUsed: receipt.gasUsed.toString(),
    contractAddress: manifest.contracts.AuthenticationManager.address
  };
}

export async function verifyProductOnChain(serialNumber: string, computedHash: string) {
  if (isSimulatedMode()) {
    await ensureSimTables();
    const prodRes = await db.query<{
      product_hash: string;
      manufacturer_wallet: string;
      expiry_date: string;
      status: number;
    }>(
      "SELECT product_hash, manufacturer_wallet, expiry_date, status FROM _sim_products WHERE serial_number = $1",
      [serialNumber]
    );
    if (prodRes.rows.length === 0) {
      return {
        exists: false,
        hashMatches: false,
        isRevoked: false,
        isExpired: false,
        manufacturerAuthorized: false,
        registryStatus: 0,
        supplyChainEventCount: 0,
        manufacturerWallet: ethers.ZeroAddress,
        storedHash: ethers.ZeroHash,
        onChainHistoryCount: 0
      };
    }
    const row = prodRes.rows[0];
    const [mfgRes, evRes] = await Promise.all([
      db.query<{ authorized: boolean }>(
        "SELECT authorized FROM _sim_manufacturers WHERE wallet_address = $1",
        [row.manufacturer_wallet.toLowerCase()]
      ),
      db.query<{ cnt: number }>(
        "SELECT COUNT(*)::int AS cnt FROM _sim_events WHERE serial_number = $1",
        [serialNumber]
      )
    ]);
    const nowTs = Math.floor(Date.now() / 1000);
    const expTs = Number(row.expiry_date || 0);
    const evCount = Number(evRes.rows[0]?.cnt || 0);
    return {
      exists: true,
      hashMatches: row.product_hash.toLowerCase() === computedHash.toLowerCase(),
      isRevoked: Number(row.status) === 2,
      isExpired: expTs > 0 && nowTs > expTs,
      manufacturerAuthorized: Boolean(mfgRes.rows[0]?.authorized),
      registryStatus: Number(row.status),
      supplyChainEventCount: evCount,
      manufacturerWallet: row.manufacturer_wallet,
      storedHash: row.product_hash,
      onChainHistoryCount: evCount
    };
  }
  const { authManager, tracker } = getReadContracts();
  const result = await authManager.verifyProduct(serialNumber, computedHash);
  const history = await tracker.getProductHistory(serialNumber);

  return {
    exists: Boolean(result.exists),
    hashMatches: Boolean(result.hashMatches),
    isRevoked: Boolean(result.isRevoked),
    isExpired: Boolean(result.isExpired),
    manufacturerAuthorized: Boolean(result.manufacturerAuthorized),
    registryStatus: Number(result.registryStatus),
    supplyChainEventCount: Number(result.supplyChainEventCount),
    manufacturerWallet: String(result.manufacturer),
    storedHash: String(result.storedHash),
    onChainHistoryCount: history.length
  };
}

export async function recordVerificationOnChain(params: {
  serialNumber: string;
  computedHash: string;
  outcome: "NOT_FOUND" | "VERIFIED" | "SUSPICIOUS" | "REVOKED" | "EXPIRED";
  locationHint: string;
  productSerialId?: string | null;
  manufacturerId?: string | null;
}) {
  const manifest = getDeploymentManifest();
  if (isSimulatedMode()) {
    const { txHash, blockNumber, gasUsed } = await nextSimBlock(`verify:${params.serialNumber}:${params.outcome}`);
    await recordBlockchainTx({
      txHash,
      blockNumber,
      fromWallet: manifest.adminAddress,
      contractName: "AuthenticationManager",
      contractAddress: manifest.contracts.AuthenticationManager.address,
      eventType: "ProductVerified",
      gasUsed,
      productSerialId: params.productSerialId ?? null,
      manufacturerId: params.manufacturerId ?? null,
      payloadSummary: {
        serialNumber: params.serialNumber,
        outcome: params.outcome,
        locationHint: params.locationHint
      }
    });
    return { txHash, blockNumber };
  }
  const signer = await getLocalSigner(manifest.adminAddress);
  const authManager = new ethers.Contract(
    manifest.contracts.AuthenticationManager.address,
    manifest.contracts.AuthenticationManager.abi,
    signer
  );

  const outcomeCode = VERIFICATION_OUTCOME_ENUM[params.outcome] ?? 0;
  const hashBytes32 =
    params.computedHash && params.computedHash.startsWith("0x") && params.computedHash.length === 66
      ? params.computedHash
      : ethers.ZeroHash;

  const tx = await authManager.recordVerification(
    params.serialNumber,
    hashBytes32,
    outcomeCode,
    params.locationHint || "Unknown"
  );
  const receipt = await tx.wait();

  await recordBlockchainTx({
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    fromWallet: signer.address,
    contractName: "AuthenticationManager",
    contractAddress: manifest.contracts.AuthenticationManager.address,
    eventType: "ProductVerified",
    gasUsed: receipt.gasUsed.toString(),
    productSerialId: params.productSerialId ?? null,
    manufacturerId: params.manufacturerId ?? null,
    payloadSummary: {
      serialNumber: params.serialNumber,
      outcome: params.outcome,
      locationHint: params.locationHint
    }
  });

  return {
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber
  };
}

import { ethers } from "ethers";
import { apiRequest } from "./api";

export interface ContractsBundle {
  network: string;
  chainId: number;
  contracts: {
    ProductRegistry: { address: string; abi: any[] };
    SupplyChainTracker: { address: string; abi: any[] };
    AuthenticationManager: { address: string; abi: any[] };
  };
}

let cachedBundle: ContractsBundle | null = null;

export async function fetchContractsBundle(): Promise<ContractsBundle> {
  if (cachedBundle) return cachedBundle;
  cachedBundle = await apiRequest<ContractsBundle>("/public/contracts");
  return cachedBundle;
}

export async function getMetaMaskSigner(): Promise<{
  signer: ethers.JsonRpcSigner;
  address: string;
  chainId: number;
}> {
  const ethereum = (window as any).ethereum;
  if (!ethereum) {
    throw new Error(
      "MetaMask was not detected in this browser. Install MetaMask or use the Authorized Local Hardhat Node Wallet option below."
    );
  }
  const provider = new ethers.BrowserProvider(ethereum);
  await provider.send("eth_requestAccounts", []);
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== 31337) {
    try {
      await ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x7a69" }]
      });
    } catch (switchErr: any) {
      const code = switchErr?.code ?? switchErr?.data?.originalError?.code;
      const msg = String(switchErr?.message || "");
      // User rejected explicitly -> surface cancellation
      if (code === 4001) {
        throw new Error(
          "You cancelled the MetaMask network switch. Switch MetaMask to Hardhat Local (Chain ID 31337) or click 'Register via Authorized Hardhat Node Wallet' below."
        );
      }
      // Chain not added yet (4902 or nested/unrecognized) -> prompt MetaMask to add Hardhat Local automatically
      if (code === 4902 || msg.toLowerCase().includes("unrecognized") || code === -32603) {
        try {
          await ethereum.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: "0x7a69",
                chainName: "Hardhat Local (TRUSTCHAIN)",
                rpcUrls: ["http://127.0.0.1:8545"],
                nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }
              }
            ]
          });
        } catch {
          throw new Error(
            "Could not add Hardhat Local network to MetaMask automatically. Add RPC http://127.0.0.1:8545 (Chain ID 31337) in MetaMask, or click 'Register via Authorized Hardhat Node Wallet' below."
          );
        }
      } else {
        throw new Error(
          "Please switch MetaMask to the Hardhat Local network (RPC http://127.0.0.1:8545, Chain ID 31337), or use 'Register via Authorized Hardhat Node Wallet' below."
        );
      }
    }
  }
  const refreshedProvider = new ethers.BrowserProvider(ethereum);
  const signer = await refreshedProvider.getSigner();
  return {
    signer,
    address: await signer.getAddress(),
    chainId: 31337
  };
}

export async function registerProductViaMetaMask(params: {
  uniqueProductId: string;
  serialNumber: string;
  batchNumber: string;
  productHash: string;
  manufacturingDate: string;
  expiryDate: string;
}): Promise<{ txHash: string; blockNumber: number }> {
  const bundle = await fetchContractsBundle();
  const { signer } = await getMetaMaskSigner();

  const registry = new ethers.Contract(
    bundle.contracts.ProductRegistry.address,
    bundle.contracts.ProductRegistry.abi,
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
  return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
}

export const EVENT_ENUM_MAP: Record<string, number> = {
  MANUFACTURED: 0,
  PACKAGED: 1,
  TRANSFERRED_TO_DISTRIBUTOR: 2,
  RECEIVED_BY_DISTRIBUTOR: 3,
  TRANSFERRED_TO_RETAILER: 4,
  RECEIVED_BY_RETAILER: 5,
  AVAILABLE_FOR_SALE: 6,
  RECALL_INITIATED: 7
};

export async function recordSupplyChainViaMetaMask(params: {
  serialNumber: string;
  eventType: string;
  actorOrganization: string;
  location: string;
  notes: string;
}): Promise<{ txHash: string; blockNumber: number }> {
  const bundle = await fetchContractsBundle();
  const { signer } = await getMetaMaskSigner();

  const tracker = new ethers.Contract(
    bundle.contracts.SupplyChainTracker.address,
    bundle.contracts.SupplyChainTracker.abi,
    signer
  );

  const metaHash = ethers.keccak256(
    ethers.toUtf8Bytes(
      JSON.stringify({
        serialNumber: params.serialNumber,
        eventType: params.eventType,
        actorOrganization: params.actorOrganization,
        location: params.location,
        ts: Date.now()
      })
    )
  );

  const tx = await tracker.recordEvent(
    params.serialNumber,
    EVENT_ENUM_MAP[params.eventType] ?? 0,
    params.actorOrganization,
    params.location,
    metaHash,
    params.notes || ""
  );
  const receipt = await tx.wait();
  return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
}

export async function revokeAuthenticationViaMetaMask(params: {
  serialNumber: string;
  reason: string;
}): Promise<{ txHash: string; blockNumber: number }> {
  const bundle = await fetchContractsBundle();
  const { signer } = await getMetaMaskSigner();

  const authManager = new ethers.Contract(
    bundle.contracts.AuthenticationManager.address,
    bundle.contracts.AuthenticationManager.abi,
    signer
  );

  const tx = await authManager.revokeAuthentication(params.serialNumber, params.reason);
  const receipt = await tx.wait();
  return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
}

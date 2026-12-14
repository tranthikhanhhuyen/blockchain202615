import React, { createContext, useContext, useEffect, useState } from "react";
import { getMetaMaskSigner } from "../lib/contracts";

interface WalletContextValue {
  hasMetaMask: boolean;
  connectedAddress: string | null;
  chainId: number | null;
  connecting: boolean;
  error: string | null;
  connect: () => Promise<string | null>;
  disconnect: () => void;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [hasMetaMask, setHasMetaMask] = useState(false);
  const [connectedAddress, setConnectedAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const eth = (window as any).ethereum;
    setHasMetaMask(Boolean(eth));
    if (!eth) return;

    const handleAccounts = (accounts: string[]) => {
      setConnectedAddress(accounts[0] || null);
    };
    const handleChain = (hexId: string) => {
      setChainId(parseInt(hexId, 16));
    };

    eth.request?.({ method: "eth_accounts" })
      .then((accs: string[]) => {
        if (accs?.[0]) setConnectedAddress(accs[0]);
      })
      .catch(() => {});

    eth.on?.("accountsChanged", handleAccounts);
    eth.on?.("chainChanged", handleChain);
    return () => {
      eth.removeListener?.("accountsChanged", handleAccounts);
      eth.removeListener?.("chainChanged", handleChain);
    };
  }, []);

  const connect = async (): Promise<string | null> => {
    setError(null);
    setConnecting(true);
    try {
      const { address, chainId: cid } = await getMetaMaskSigner();
      setConnectedAddress(address);
      setChainId(cid);
      return address;
    } catch (err: any) {
      setError(err?.message || "Failed to connect MetaMask");
      return null;
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = () => {
    setConnectedAddress(null);
    setChainId(null);
    setError(null);
  };

  return (
    <WalletContext.Provider
      value={{ hasMetaMask, connectedAddress, chainId, connecting, error, connect, disconnect }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside WalletProvider");
  return ctx;
}

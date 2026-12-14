import React, { useState } from "react";
import { Wallet, Key, CheckCircle2 } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useWallet } from "../../context/WalletContext";
import { CopyText } from "../../components/ui/Primitives";

export function MfgSettingsPage() {
  const { user } = useAuth();
  const { connectedAddress, connect, hasMetaMask, error: walletErr } = useWallet();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handlePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      const res = await apiRequest("/auth/password", {
        method: "PUT",
        body: JSON.stringify({ currentPassword, newPassword })
      });
      setMsg(res.message);
      setCurrentPassword("");
      setNewPassword("");
    } catch (e: any) {
      setErr(e?.message || "Failed to update password");
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-navy-900">Account &amp; Wallet Settings</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Manage your MetaMask signing wallet connection and account credentials.
        </p>
      </div>

      <div className="tc-card p-6 space-y-4 text-xs">
        <h2 className="text-sm font-semibold text-navy-900 border-b border-slate-200 pb-2.5 flex items-center gap-2">
          <Wallet className="w-4 h-4" />
          MetaMask &amp; Ethereum Signing Configuration
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="text-slate-500 mb-1">Organization Authorized Wallet</div>
            <CopyText value={user?.walletAddress} truncate={false} />
          </div>
          <div>
            <div className="text-slate-500 mb-1">Connected Browser Wallet (MetaMask)</div>
            {connectedAddress ? (
              <CopyText value={connectedAddress} truncate={false} />
            ) : (
              <span className="text-slate-400">Not connected</span>
            )}
          </div>
        </div>
        {walletErr && <p className="text-red-700">{walletErr}</p>}
        <button type="button" onClick={connect} className="tc-btn-primary text-xs">
          <Wallet className="w-4 h-4" />
          {connectedAddress
            ? "Reconnect / Switch to Hardhat 31337"
            : hasMetaMask
            ? "Connect MetaMask Wallet"
            : "MetaMask Not Detected"}
        </button>
        <p className="text-[11px] text-slate-500">
          Hardhat Local RPC: <span className="font-mono">http://127.0.0.1:8545</span> · Chain ID:{" "}
          <span className="font-mono">31337</span>
        </p>
      </div>

      <form onSubmit={handlePassword} className="tc-card p-6 space-y-4 text-xs">
        <h2 className="text-sm font-semibold text-navy-900 border-b border-slate-200 pb-2.5 flex items-center gap-2">
          <Key className="w-4 h-4" />
          Change Account Password
        </h2>
        {msg && (
          <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> {msg}
          </div>
        )}
        {err && <div className="p-3 rounded bg-red-50 border border-red-200 text-red-900">{err}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="tc-label">Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="tc-input"
            />
          </div>
          <div>
            <label className="tc-label">New Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="tc-input"
            />
          </div>
        </div>
        <button type="submit" className="tc-btn-secondary">
          Update Password
        </button>
      </form>
    </div>
  );
}

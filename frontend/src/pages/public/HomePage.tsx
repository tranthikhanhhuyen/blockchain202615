import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search,
  QrCode,
  ArrowRight,
  Blocks,
  Truck,
  ShieldAlert,
  CheckCircle2
} from "lucide-react";
import { apiRequest } from "../../lib/api";
import { QRScannerModal } from "../../components/qr/QRScannerModal";

export function HomePage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [overview, setOverview] = useState<any>(null);

  useEffect(() => {
    apiRequest("/public/overview")
      .then(setOverview)
      .catch(() => {});
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    navigate(`/verify?serial=${encodeURIComponent(query.trim())}`);
  };

  return (
    <div>
      {/* Hero — Crisp Light Enterprise Theme */}
      <section className="bg-gradient-to-b from-white to-[#F2F6FC] border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-18">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200/80 text-xs font-medium text-trust-blue">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Ethereum Smart Contracts · Cosmetics &amp; Skincare Authentication
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-navy-900 leading-tight">
                Verify Product Authenticity Through Cryptographic Blockchain Proof
              </h1>
              <p className="text-slate-600 text-base leading-relaxed max-w-2xl">
                TRUSTCHAIN binds every individual skincare unit to a unique serial identity,
                Keccak-256 integrity hash, verified supply chain custody timeline, and real-time
                counterfeit anomaly detection.
              </p>

              <form onSubmit={handleSubmit} className="w-full max-w-2xl pt-1">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Serial Number or Product ID (e.g. TC-LUM-2026-0001)"
                      className="w-full pl-10 pr-4 py-2.5 rounded-md bg-white border border-slate-300 shadow-sm text-slate-900 text-sm placeholder:text-slate-400 focus:outline-none focus:border-trust-blue focus:ring-2 focus:ring-trust-blue/20"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium whitespace-nowrap shrink-0 shadow-sm transition-colors"
                  >
                    Verify Now
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-white hover:bg-slate-50 text-navy-900 border border-slate-300 text-sm font-medium whitespace-nowrap shrink-0 shadow-sm transition-colors"
                  >
                    <QrCode className="w-4 h-4 shrink-0 text-trust-blue" />
                    Scan QR
                  </button>
                </div>
              </form>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600 pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Public Consumer Verification — No Account Needed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Live On-Chain Hash &amp; Revocation Validation
                </span>
              </div>
            </div>

            {/* Live Network Telemetry Card (Light Enterprise Surface) */}
            <div className="lg:col-span-5">
              <div className="bg-white border border-slate-200/90 rounded-lg shadow-sm p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-navy-900">
                    Live Registry Telemetry
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-mono px-2 py-0.5 rounded-full border ${
                      overview?.blockchain?.connected
                        ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                        : "bg-amber-50 border-amber-200 text-amber-700"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        overview?.blockchain?.connected ? "bg-emerald-500" : "bg-amber-500"
                      }`}
                    />
                    {overview?.blockchain?.connected
                      ? `Block #${overview.blockchain.blockNumber}`
                      : "Connecting..."}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div className="bg-slate-50/90 border border-slate-200/80 rounded-md p-3.5">
                    <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                      Registered Units
                    </div>
                    <div className="text-2xl font-bold text-navy-900 mt-1 tabular-nums">
                      {overview?.metrics?.totalRegisteredProducts ?? "—"}
                    </div>
                  </div>
                  <div className="bg-slate-50/90 border border-slate-200/80 rounded-md p-3.5">
                    <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                      Verified Brands
                    </div>
                    <div className="text-2xl font-bold text-navy-900 mt-1 tabular-nums">
                      {overview?.metrics?.approvedManufacturers ?? "—"}
                    </div>
                  </div>
                  <div className="bg-slate-50/90 border border-slate-200/80 rounded-md p-3.5">
                    <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                      On-Chain Transactions
                    </div>
                    <div className="text-2xl font-bold text-navy-900 mt-1 tabular-nums">
                      {overview?.metrics?.totalBlockchainTransactions ?? "—"}
                    </div>
                  </div>
                  <div className="bg-slate-50/90 border border-slate-200/80 rounded-md p-3.5">
                    <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                      Custody Events
                    </div>
                    <div className="text-2xl font-bold text-navy-900 mt-1 tabular-nums">
                      {overview?.metrics?.totalSupplyChainEvents ?? "—"}
                    </div>
                  </div>
                </div>

                {overview?.blockchain?.contracts && (
                  <div className="text-[11px] font-mono text-slate-600 space-y-1.5 pt-3 border-t border-slate-100">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">ProductRegistry</span>
                      <span className="truncate text-navy-900">
                        {overview.blockchain.contracts.ProductRegistry}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">SupplyChainTracker</span>
                      <span className="truncate text-navy-900">
                        {overview.blockchain.contracts.SupplyChainTracker}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">AuthenticationManager</span>
                      <span className="truncate text-navy-900">
                        {overview.blockchain.contracts.AuthenticationManager}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="max-w-2xl">
          <h2 className="text-xl font-bold text-navy-900">
            Multi-Layer Anti-Counterfeiting Architecture
          </h2>
          <p className="text-sm text-slate-600 mt-1.5">
            A printed QR code can be copied. TRUSTCHAIN defends against cloned labels by combining
            on-chain cryptography, authorized manufacturer registries, supply chain proof, and
            behavioral scan telemetry.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-8">
          <div className="tc-card p-6 space-y-3">
            <div className="w-10 h-10 rounded-md bg-navy-900/5 text-navy-900 flex items-center justify-center">
              <Blocks className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-navy-900">
              Unit-Level Cryptographic Identity
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every individual bottle or jar receives a unique Serial Number, Product ID, and
              Keccak-256 hash anchored on the <span className="font-mono text-xs">ProductRegistry</span>{" "}
              smart contract by an administrator-approved manufacturer wallet.
            </p>
          </div>

          <div className="tc-card p-6 space-y-3">
            <div className="w-10 h-10 rounded-md bg-navy-900/5 text-navy-900 flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-navy-900">
              Chronological Supply Chain Proof
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Manufacturing completion, distributor transfers, retail delivery, and availability
              for sale are logged chronologically via{" "}
              <span className="font-mono text-xs">SupplyChainTracker</span> for transparent consumer inspection.
            </p>
          </div>

          <div className="tc-card p-6 space-y-3">
            <div className="w-10 h-10 rounded-md bg-navy-900/5 text-navy-900 flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-navy-900">
              Rule-Based Counterfeit Detection
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Detects repeated scan bursts, implausible geographic scan intervals, missing custody
              events, pre-manufacturing scans, hash tampering, and revoked unit scans in real time.
            </p>
          </div>
        </div>
      </section>

      <QRScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(decoded) => navigate(`/verify?qr=${encodeURIComponent(decoded)}`)}
      />
    </div>
  );
}

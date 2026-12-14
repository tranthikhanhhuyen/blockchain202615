import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Blocks,
  Wallet,
  CheckCircle2,
  Loader2,
  KeyRound,
  ExternalLink,
  Cpu
} from "lucide-react";
import { apiRequest } from "../../lib/api";
import { registerProductViaMetaMask } from "../../lib/contracts";
import { useWallet } from "../../context/WalletContext";
import { CopyText, LoadingState } from "../../components/ui/Primitives";
import { QRLabelPreview } from "../../components/qr/QRLabelPreview";

export function MfgRegisterProductPage() {
  const { connectedAddress, connect, hasMetaMask } = useWallet();
  const [products, setProducts] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [pendingSerials, setPendingSerials] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedProductId, setSelectedProductId] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [customSerial, setCustomSerial] = useState("");

  const [activeSerial, setActiveSerial] = useState<any>(null);
  const [confirmedTx, setConfirmedTx] = useState<any>(null);
  const [generatedQr, setGeneratedQr] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [pRes, bRes, sRes] = await Promise.all([
        apiRequest("/manufacturer/products"),
        apiRequest("/manufacturer/batches"),
        apiRequest("/manufacturer/serials?status=PENDING_REGISTRATION")
      ]);
      setProducts(pRes.products);
      setBatches(bRes.batches);
      setPendingSerials(sRes.serials);
      if (pRes.products.length > 0 && !selectedProductId) {
        const pid = pRes.products[0].id;
        setSelectedProductId(pid);
        const firstBatch = bRes.batches.find((b: any) => b.product_id === pid);
        if (firstBatch) setSelectedBatchId(firstBatch.id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const productBatches = batches.filter((b) => b.product_id === selectedProductId);

  const handleIssueSerial = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setConfirmedTx(null);
    setGeneratedQr(null);
    try {
      const created = await apiRequest("/manufacturer/serials", {
        method: "POST",
        body: JSON.stringify({
          productId: selectedProductId,
          batchId: selectedBatchId,
          serialNumber: customSerial.trim() || undefined
        })
      });
      setActiveSerial(created);
      setCustomSerial("");
      await load();
    } catch (err: any) {
      setError(err?.message || "Failed to generate product identity");
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterMetaMask = async () => {
    if (!activeSerial) return;
    setBusy(true);
    setError(null);
    try {
      const addr = connectedAddress || (await connect());
      if (!addr) throw new Error("MetaMask wallet connection cancelled.");

      const txReceipt = await registerProductViaMetaMask({
        uniqueProductId: activeSerial.unique_product_id,
        serialNumber: activeSerial.serial_number,
        batchNumber: activeSerial.batch_number,
        productHash: activeSerial.product_hash,
        manufacturingDate: String(activeSerial.manufacturing_date).slice(0, 10),
        expiryDate: String(activeSerial.expiry_date).slice(0, 10)
      });

      const confirmed = await apiRequest(
        `/manufacturer/serials/${activeSerial.id}/register-blockchain`,
        {
          method: "POST",
          body: JSON.stringify({
            mode: "metamask",
            txHash: txReceipt.txHash
          })
        }
      );

      setConfirmedTx(confirmed.transaction);
      setGeneratedQr({
        ...confirmed.qrCode,
        serial_number: activeSerial.serial_number,
        unique_product_id: activeSerial.unique_product_id,
        brand: activeSerial.brand,
        product_name: activeSerial.product_name,
        batch_number: activeSerial.batch_number,
        manufacturing_date: activeSerial.manufacturing_date,
        expiry_date: activeSerial.expiry_date,
        product_hash: activeSerial.product_hash
      });
      await load();
    } catch (err: any) {
      setError(err?.shortMessage || err?.message || "MetaMask registration transaction failed");
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterLocalHardhat = async () => {
    if (!activeSerial) return;
    setBusy(true);
    setError(null);
    try {
      const confirmed = await apiRequest(
        `/manufacturer/serials/${activeSerial.id}/register-blockchain`,
        {
          method: "POST",
          body: JSON.stringify({ mode: "local_signer" })
        }
      );
      setConfirmedTx(confirmed.transaction);
      setGeneratedQr({
        ...confirmed.qrCode,
        serial_number: activeSerial.serial_number,
        unique_product_id: activeSerial.unique_product_id,
        brand: activeSerial.brand,
        product_name: activeSerial.product_name,
        batch_number: activeSerial.batch_number,
        manufacturing_date: activeSerial.manufacturing_date,
        expiry_date: activeSerial.expiry_date,
        product_hash: activeSerial.product_hash
      });
      await load();
    } catch (err: any) {
      setError(err?.message || "On-chain registration via local node signer failed");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-navy-900">
          Register Individual Product On Blockchain
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Issue a unique serial number, generate its Keccak-256 cryptographic hash, anchor it on{" "}
          <span className="font-mono">ProductRegistry.sol</span>, and generate a unit-specific QR
          authentication seal.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-900">
          {error}
        </div>
      )}

      {products.length === 0 || batches.length === 0 ? (
        <div className="tc-card p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-navy-900">
            Create a Product SKU and Production Batch First
          </p>
          <p className="text-xs text-slate-600">
            Before issuing serialized blockchain units, define at least one cosmetics SKU and batch
            in your Product Catalog.
          </p>
          <Link to="/manufacturer/products" className="tc-btn-primary text-xs">
            Go to Product Catalog
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Step 1: Issue Unique Identity & Hash */}
          <div className="lg:col-span-6 tc-card p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <span className="w-6 h-6 rounded bg-navy-900 text-white text-xs font-bold flex items-center justify-center">
                1
              </span>
              <h2 className="text-sm font-semibold text-navy-900">
                Issue Individual Serial &amp; Compute Hash
              </h2>
            </div>

            <form onSubmit={handleIssueSerial} className="space-y-3.5 text-xs">
              <div>
                <label className="tc-label">Product SKU *</label>
                <select
                  required
                  value={selectedProductId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setSelectedProductId(pid);
                    const b = batches.find((x) => x.product_id === pid);
                    setSelectedBatchId(b?.id || "");
                  }}
                  className="tc-input"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.brand} — {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="tc-label">Production Batch *</label>
                <select
                  required
                  value={selectedBatchId}
                  onChange={(e) => setSelectedBatchId(e.target.value)}
                  className="tc-input"
                >
                  <option value="">Select Batch...</option>
                  {productBatches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.batch_number} (MFG {String(b.manufacturing_date).slice(0, 10)} / EXP{" "}
                      {String(b.expiry_date).slice(0, 10)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="tc-label">
                  Custom Serial Number (Optional — auto-generated if blank)
                </label>
                <input
                  type="text"
                  value={customSerial}
                  onChange={(e) => setCustomSerial(e.target.value)}
                  placeholder="e.g. TC-LUM-2026-DEMO1"
                  className="tc-input font-mono"
                />
              </div>

              <button
                type="submit"
                disabled={busy || !selectedBatchId}
                className="tc-btn-primary w-full"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                Generate Serial Identity &amp; Keccak-256 Hash
              </button>
            </form>

            {pendingSerials.length > 0 && (
              <div className="pt-4 border-t border-slate-200 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Or Resume Pending Registration ({pendingSerials.length})
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {pendingSerials.map((ps) => (
                    <button
                      key={ps.id}
                      type="button"
                      onClick={() => {
                        setActiveSerial(ps);
                        setConfirmedTx(null);
                        setGeneratedQr(null);
                      }}
                      className={`w-full text-left px-3 py-2 rounded border text-xs flex items-center justify-between ${
                        activeSerial?.id === ps.id
                          ? "border-navy-900 bg-navy-900/5"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <span className="font-mono font-semibold text-navy-900">
                        {ps.serial_number}
                      </span>
                      <span className="text-slate-500 truncate ml-2">{ps.product_name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Anchor On-Chain via MetaMask or Hardhat Signer */}
          <div className="lg:col-span-6 tc-card p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <span className="w-6 h-6 rounded bg-navy-900 text-white text-xs font-bold flex items-center justify-center">
                2
              </span>
              <h2 className="text-sm font-semibold text-navy-900">
                Anchor Identity on ProductRegistry.sol
              </h2>
            </div>

            {!activeSerial ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Generate or select a pending unit identity on the left to inspect its cryptographic
                hash and register it on Ethereum.
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Serial Number</span>
                    <span className="font-mono font-bold text-navy-900">
                      {activeSerial.serial_number}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Unique Product ID</span>
                    <span className="font-mono text-slate-800">{activeSerial.unique_product_id}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Batch</span>
                    <span className="font-mono text-slate-800">{activeSerial.batch_number}</span>
                  </div>
                  <div className="pt-2 border-t border-slate-200">
                    <div className="text-slate-500 mb-1">Computed Keccak-256 Product Hash</div>
                    <CopyText value={activeSerial.product_hash} truncate={false} />
                  </div>
                </div>

                {!confirmedTx ? (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRegisterMetaMask}
                      className="tc-btn-primary w-full py-2.5"
                    >
                      {busy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Wallet className="w-4 h-4" />
                      )}
                      {hasMetaMask
                        ? connectedAddress
                          ? "Sign & Register via MetaMask"
                          : "Connect MetaMask & Register On-Chain"
                        : "Connect MetaMask (Extension Not Detected)"}
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRegisterLocalHardhat}
                      className="tc-btn-secondary w-full py-2.5"
                    >
                      {busy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Cpu className="w-4 h-4" />
                      )}
                      Register via Authorized Hardhat Node Wallet (Real On-Chain Tx)
                    </button>
                    <p className="text-[11px] text-slate-500">
                      Both methods execute a genuine Ethereum transaction on{" "}
                      <span className="font-mono">ProductRegistry.registerProduct()</span> and wait
                      for block confirmation before generating the unique QR code.
                    </p>
                  </div>
                ) : (
                  <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 space-y-2">
                    <div className="flex items-center gap-2 text-emerald-900 font-semibold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      Confirmed On-Chain (Block #{confirmedTx.blockNumber})
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] text-emerald-800">Transaction Hash:</div>
                      <CopyText value={confirmedTx.txHash} truncate={false} />
                    </div>
                    <div className="pt-2 flex flex-wrap gap-2">
                      <Link
                        to="/manufacturer/supply-chain"
                        className="tc-btn-primary text-xs py-1.5"
                      >
                        <Blocks className="w-3.5 h-3.5" />
                        Record Supply Chain Events Next
                      </Link>
                      <Link
                        to={`/verify?serial=${encodeURIComponent(activeSerial.serial_number)}`}
                        className="tc-btn-secondary text-xs py-1.5 bg-white"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Test Consumer Verification
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Step 3: Generated Unique QR Label */}
      {generatedQr && (
        <div className="tc-card p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <span className="w-6 h-6 rounded bg-emerald-700 text-white text-xs font-bold flex items-center justify-center">
              3
            </span>
            <h2 className="text-sm font-semibold text-navy-900">
              Unique Product QR Code Seal Ready
            </h2>
          </div>
          <QRLabelPreview item={generatedQr} />
        </div>
      )}
    </div>
  );
}

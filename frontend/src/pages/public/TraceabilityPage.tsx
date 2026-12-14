import React, { useEffect, useState } from "react";
import { Search, Truck, Blocks, Loader2 } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { CopyText, StatusBadge, formatDateOnly, formatDateTime } from "../../components/ui/Primitives";

export function TraceabilityPage() {
  const [identifier, setIdentifier] = useState("TC-LUM-2026-0001");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  const loadTrace = async (id: string) => {
    if (!id.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest(`/public/trace/${encodeURIComponent(id.trim())}`);
      setData(res);
    } catch (err: any) {
      setData(null);
      setError(err?.message || "Traceability record not found");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTrace("TC-LUM-2026-0001");
  }, []);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Product Supply Chain Traceability</h1>
        <p className="text-sm text-slate-600 mt-1">
          Inspect the immutable custody trail from manufacturing laboratory to authorized retail
          counter with corresponding Ethereum transaction proofs.
        </p>
      </div>

      <div className="tc-card p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadTrace(identifier);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="Enter Serial Number or Product ID (e.g. TC-LUM-2026-0001)"
              className="tc-input pl-9"
            />
          </div>
          <button type="submit" disabled={loading} className="tc-btn-primary">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Truck className="w-4 h-4" />}
            Trace Journey
          </button>
        </form>
        <div className="flex flex-wrap gap-2 mt-3 text-xs">
          <span className="text-slate-500">Sample Serials:</span>
          {["TC-LUM-2026-0001", "TC-AUR-2026-0007", "TC-SOR-2026-0013", "TC-LUM-2026-R022"].map(
            (s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setIdentifier(s);
                  loadTrace(s);
                }}
                className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-700"
              >
                {s}
              </button>
            )
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-5">
            <div className="tc-card p-5 space-y-4">
              <div className="flex items-start gap-4">
                <img
                  src={data.product.imageUrl || "/uploads/default-serum.svg"}
                  alt={data.product.name}
                  className="w-24 h-24 rounded-md border border-slate-200 object-cover bg-slate-50"
                />
                <div className="space-y-1">
                  <StatusBadge status={data.product.status} />
                  <h2 className="text-base font-bold text-navy-900">{data.product.name}</h2>
                  <p className="text-xs text-slate-500">{data.product.manufacturer.companyName}</p>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200 text-xs">
                <div>
                  <dt className="text-slate-500">Serial Number</dt>
                  <dd className="font-mono font-semibold text-navy-900 mt-0.5">
                    {data.product.serialNumber}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Batch Number</dt>
                  <dd className="font-mono text-slate-800 mt-0.5">{data.product.batchNumber}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Origin</dt>
                  <dd className="text-slate-800 mt-0.5">{data.product.countryOfOrigin}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">MFG / EXP</dt>
                  <dd className="text-slate-800 mt-0.5">
                    {formatDateOnly(data.product.manufacturingDate)} /{" "}
                    {formatDateOnly(data.product.expiryDate)}
                  </dd>
                </div>
              </dl>

              <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
                <div>
                  <span className="text-slate-500 block mb-1">Product Hash (Keccak-256)</span>
                  <CopyText value={data.product.productHash} />
                </div>
                <div>
                  <span className="text-slate-500 block mb-1">Registration Tx</span>
                  <CopyText value={data.product.blockchainTxHash} />
                </div>
              </div>
            </div>

            <div className="tc-card p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-navy-900">
                <Blocks className="w-4 h-4" />
                Anchored Blockchain Transactions ({data.blockchainTransactions.length})
              </div>
              <div className="space-y-2">
                {data.blockchainTransactions.map((tx: any) => (
                  <div
                    key={tx.tx_hash}
                    className="p-2.5 rounded border border-slate-200 bg-slate-50/60 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-navy-900 truncate">{tx.event_type}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        Block #{tx.block_number} · {tx.contract_name}
                      </div>
                    </div>
                    <CopyText value={tx.tx_hash} />
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 tc-card p-6 space-y-5">
            <div className="border-b border-slate-200 pb-3">
              <h3 className="text-base font-semibold text-navy-900">
                Chronological Custody Timeline
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Manufacturer → Distributor → Retailer → Consumer
              </p>
            </div>

            {data.journey.length === 0 ? (
              <div className="p-4 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900">
                No supply chain custody milestones recorded for this product unit.
              </div>
            ) : (
              <ol className="relative border-l-2 border-slate-200 ml-3 space-y-6">
                {data.journey.map((ev: any) => (
                  <li key={ev.id} className="ml-6 relative">
                    <span className="w-3 h-3 rounded-full bg-navy-900 ring-4 ring-white absolute -left-[31px] top-1" />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-navy-900">
                        {ev.eventType.replace(/_/g, " ")}
                      </span>
                      <span className="text-xs text-slate-500">
                        {formatDateTime(ev.eventTimestamp)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 mt-1">
                      <strong>{ev.actorOrganization}</strong> · {ev.actorRole} · {ev.location}
                    </div>
                    {ev.notes && <p className="text-xs text-slate-500 mt-1">{ev.notes}</p>}
                    {ev.blockchainTxHash && (
                      <div className="mt-2 flex items-center gap-2 text-[11px]">
                        <CopyText value={ev.blockchainTxHash} />
                        <span className="font-mono text-slate-500">
                          Block #{ev.blockchainBlockNumber}
                        </span>
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

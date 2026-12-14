import React, { useEffect, useState } from "react";
import { Search, Flag, ShieldX, Loader2 } from "lucide-react";
import { apiRequest } from "../../lib/api";
import {
  StatusBadge,
  CopyText,
  Modal,
  LoadingState,
  formatDateOnly
} from "../../components/ui/Primitives";

export function AdminProductsPage() {
  const [products, setProducts] = useState<any[]>([]);
  const [orgs, setOrgs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [manufacturerId, setManufacturerId] = useState("");

  const [selected, setSelected] = useState<any>(null);
  const [actionMode, setActionMode] = useState<"inspect" | "flag" | "revoke">("inspect");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (status) qs.set("status", status);
      if (manufacturerId) qs.set("manufacturerId", manufacturerId);
      const [pRes, oRes] = await Promise.all([
        apiRequest(`/admin/products?${qs.toString()}`),
        apiRequest("/admin/organizations")
      ]);
      setProducts(pRes.products);
      setOrgs(oRes.organizations);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [status, manufacturerId]);

  const executeFlagOrRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (actionMode === "flag") {
        await apiRequest(`/admin/products/${selected.id}/flag`, {
          method: "POST",
          body: JSON.stringify({ reason })
        });
        setFeedback(`Flagged ${selected.serial_number} as SUSPICIOUS.`);
      } else if (actionMode === "revoke") {
        const res = await apiRequest(`/admin/products/${selected.id}/revoke`, {
          method: "POST",
          body: JSON.stringify({ reason })
        });
        setFeedback(
          `Revoked ${selected.serial_number} on-chain! Tx: ${res.transaction?.txHash || "Recorded"}`
        );
      }
      setSelected(null);
      setReason("");
      await load();
    } catch (err: any) {
      setFeedback(`Error: ${err?.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900">Global Product Registry</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Search, inspect, flag, or revoke any individual product unit registered across all
          manufacturers.
        </p>
      </div>

      {feedback && (
        <div className="p-3 rounded-md bg-navy-900/5 border border-navy-700/20 text-xs text-navy-900">
          {feedback}
        </div>
      )}

      {/* Search & Filters */}
      <div className="tc-card p-4 flex flex-col md:flex-row gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load();
          }}
          className="flex-1 flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search serial, product ID, product name, brand, or batch..."
              className="tc-input pl-9"
            />
          </div>
          <button type="submit" className="tc-btn-primary text-xs">
            Search
          </button>
        </form>

        <select
          value={manufacturerId}
          onChange={(e) => setManufacturerId(e.target.value)}
          className="tc-input md:w-52"
        >
          <option value="">All Manufacturers</option>
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.company_name}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="tc-input md:w-44"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPICIOUS">Suspicious</option>
          <option value="REVOKED">Revoked</option>
          <option value="PENDING_REGISTRATION">Pending Registration</option>
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : (
        <div className="tc-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="tc-table-head">
                <tr>
                  <th className="px-4 py-3">Serial / Product ID</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Manufacturer</th>
                  <th className="px-4 py-3">Batch / Expiry</th>
                  <th className="px-4 py-3">On-Chain Tx</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-navy-900">{p.serial_number}</div>
                      <div className="font-mono text-[11px] text-slate-500">{p.unique_product_id}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{p.product_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {p.brand} · {p.category}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{p.company_name}</td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-slate-700">{p.batch_number}</div>
                      <div className="text-[11px] text-slate-500">
                        EXP {formatDateOnly(p.expiry_date)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <CopyText value={p.blockchain_tx_hash} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelected(p);
                          setActionMode("inspect");
                        }}
                        className="tc-btn-secondary py-1 px-2 text-[11px]"
                      >
                        Inspect
                      </button>
                      {p.status !== "REVOKED" && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setSelected(p);
                              setActionMode("flag");
                              setReason("");
                            }}
                            className="tc-btn-secondary py-1 px-2 text-[11px] text-amber-800 border-amber-200 hover:bg-amber-50"
                          >
                            <Flag className="w-3 h-3" />
                            Flag
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelected(p);
                              setActionMode("revoke");
                              setReason("");
                            }}
                            className="tc-btn-secondary py-1 px-2 text-[11px] text-red-700 border-red-200 hover:bg-red-50"
                          >
                            <ShieldX className="w-3 h-3" />
                            Revoke
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={
          actionMode === "flag"
            ? `Flag Suspicious Unit: ${selected?.serial_number}`
            : actionMode === "revoke"
            ? `Revoke Authentication On-Chain: ${selected?.serial_number}`
            : `Product Unit Details: ${selected?.serial_number}`
        }
      >
        {selected && actionMode === "inspect" && (
          <div className="space-y-4 text-xs">
            <div className="flex items-start gap-4">
              <img
                src={selected.image_url || "/uploads/default-serum.svg"}
                alt={selected.product_name}
                className="w-20 h-20 rounded border border-slate-200 object-cover"
              />
              <div className="space-y-1">
                <StatusBadge status={selected.status} />
                <div className="text-sm font-bold text-navy-900">{selected.product_name}</div>
                <div className="text-slate-500">
                  {selected.company_name} ({selected.mfg_country})
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded border border-slate-200">
              <div><span className="text-slate-500">Serial:</span> <span className="font-mono font-semibold">{selected.serial_number}</span></div>
              <div><span className="text-slate-500">Product ID:</span> <span className="font-mono">{selected.unique_product_id}</span></div>
              <div><span className="text-slate-500">Batch:</span> <span className="font-mono">{selected.batch_number}</span></div>
              <div><span className="text-slate-500">MFG / EXP:</span> {formatDateOnly(selected.manufacturing_date)} / {formatDateOnly(selected.expiry_date)}</div>
              <div><span className="text-slate-500">Supply Chain Events:</span> {selected.supply_chain_count}</div>
              <div><span className="text-slate-500">Total QR Scans:</span> {selected.scan_count || 0}</div>
              <div className="col-span-2">
                <span className="text-slate-500 block mb-1">Keccak-256 Product Hash</span>
                <CopyText value={selected.product_hash} truncate={false} />
              </div>
              <div className="col-span-2">
                <span className="text-slate-500 block mb-1">Registration Tx Hash</span>
                <CopyText value={selected.blockchain_tx_hash} truncate={false} />
              </div>
              {selected.status_reason && (
                <div className="col-span-2">
                  <span className="text-slate-500 block">Status Reason</span>
                  <span className="text-slate-800">{selected.status_reason}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {selected && (actionMode === "flag" || actionMode === "revoke") && (
          <form onSubmit={executeFlagOrRevoke} className="space-y-4">
            <p className="text-xs text-slate-600">
              {actionMode === "revoke"
                ? "This executes AuthenticationManager.revokeAuthentication() on the blockchain and permanently marks this unit REVOKED for all consumers."
                : "Flagging marks this unit SUSPICIOUS and opens a fraud investigation alert."}
            </p>
            <div>
              <label className="tc-label">Recorded Reason *</label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Document specific audit/counterfeit evidence or recall authorization..."
                className="tc-input"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSelected(null)} className="tc-btn-secondary">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className={actionMode === "revoke" ? "tc-btn-danger" : "tc-btn-primary"}
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {actionMode === "revoke" ? "Revoke On-Chain Now" : "Flag as Suspicious"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

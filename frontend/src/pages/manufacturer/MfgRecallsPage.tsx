import React, { useEffect, useState } from "react";
import { RotateCcw, ShieldX, Loader2, CheckCircle2 } from "lucide-react";
import { apiRequest } from "../../lib/api";
import {
  StatusBadge,
  RiskBadge,
  CopyText,
  Modal,
  LoadingState,
  formatDateTime
} from "../../components/ui/Primitives";

export function MfgRecallsPage() {
  const [recalls, setRecalls] = useState<any[]>([]);
  const [serials, setSerials] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    scope: "SINGLE_SERIAL" as "SINGLE_SERIAL" | "BATCH",
    productSerialId: "",
    batchId: "",
    severity: "HIGH" as "LOW" | "MEDIUM" | "HIGH" | "CRITICAL",
    reason: ""
  });

  const load = async () => {
    setLoading(true);
    try {
      const [rRes, sRes, bRes] = await Promise.all([
        apiRequest("/manufacturer/recalls"),
        apiRequest("/manufacturer/serials"),
        apiRequest("/manufacturer/batches")
      ]);
      setRecalls(rRes.recalls);
      setSerials(sRes.serials);
      setBatches(bRes.batches);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreateRecall = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId("create");
    setError(null);
    try {
      await apiRequest("/manufacturer/recalls", {
        method: "POST",
        body: JSON.stringify({
          scope: form.scope,
          productSerialId: form.scope === "SINGLE_SERIAL" ? form.productSerialId : undefined,
          batchId: form.scope === "BATCH" ? form.batchId : undefined,
          severity: form.severity,
          reason: form.reason
        })
      });
      setCreateOpen(false);
      setForm({
        scope: "SINGLE_SERIAL",
        productSerialId: "",
        batchId: "",
        severity: "HIGH",
        reason: ""
      });
      setFeedback("Recall request logged. Click 'Execute On-Chain Revocation' when ready to revoke authentication.");
      await load();
    } catch (err: any) {
      setError(err?.message || "Failed to create recall request");
    } finally {
      setBusyId(null);
    }
  };

  const handleExecuteRecall = async (recallId: string) => {
    setBusyId(recallId);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest(`/manufacturer/recalls/${recallId}/execute`, {
        method: "POST",
        body: JSON.stringify({})
      });
      setFeedback(
        `Recall executed! Revoked ${res.revokedCount} unit(s) on AuthenticationManager.sol (Tx: ${res.txHash || "Confirmed"}).`
      );
      await load();
    } catch (err: any) {
      setError(err?.message || "Failed to execute recall revocation");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-navy-900">Product Recall &amp; Revocation</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Initiate single-unit or batch recalls and execute authorized on-chain authentication
            revocations via <span className="font-mono">AuthenticationManager.sol</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm({
              scope: "SINGLE_SERIAL",
              productSerialId: serials.find((s) => s.status !== "REVOKED")?.id || "",
              batchId: batches[0]?.id || "",
              severity: "HIGH",
              reason: ""
            });
            setCreateOpen(true);
          }}
          className="tc-btn-primary text-xs"
        >
          <RotateCcw className="w-4 h-4" />
          Request Product Recall
        </button>
      </div>

      {feedback && (
        <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="break-all">{feedback}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-900">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <div className="tc-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="tc-table-head">
                <tr>
                  <th className="px-4 py-3">Recall Code</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Revocation Tx</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recalls.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No recalls recorded for your organization.
                    </td>
                  </tr>
                ) : (
                  recalls.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-navy-900">{r.recall_code}</div>
                        <div className="text-[11px] text-slate-500">
                          {formatDateTime(r.requested_at)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono font-medium text-slate-900">
                          {r.serial_number || r.batch_number}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {r.scope.replace(/_/g, " ")} ({r.affected_count} unit)
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-sm text-slate-700">{r.reason}</td>
                      <td className="px-4 py-3"><RiskBadge level={r.severity} /></td>
                      <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                      <td className="px-4 py-3"><CopyText value={r.revocation_tx_hash} /></td>
                      <td className="px-4 py-3 text-right">
                        {r.status !== "EXECUTED" && (
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => handleExecuteRecall(r.id)}
                            className="tc-btn-danger py-1 px-2.5 text-[11px]"
                          >
                            {busyId === r.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ShieldX className="w-3.5 h-3.5" />
                            )}
                            Execute On-Chain Revocation
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Request Product Recall">
        <form onSubmit={handleCreateRecall} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="tc-label">Recall Scope *</label>
              <select
                value={form.scope}
                onChange={(e) => setForm({ ...form, scope: e.target.value as any })}
                className="tc-input"
              >
                <option value="SINGLE_SERIAL">Single Serial Unit</option>
                <option value="BATCH">Entire Production Batch</option>
              </select>
            </div>
            <div>
              <label className="tc-label">Severity *</label>
              <select
                value={form.severity}
                onChange={(e) => setForm({ ...form, severity: e.target.value as any })}
                className="tc-input"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
          </div>

          {form.scope === "SINGLE_SERIAL" ? (
            <div>
              <label className="tc-label">Select Product Serial *</label>
              <select
                required
                value={form.productSerialId}
                onChange={(e) => setForm({ ...form, productSerialId: e.target.value })}
                className="tc-input font-mono"
              >
                <option value="">Choose Serial...</option>
                {serials
                  .filter((s) => s.status !== "REVOKED")
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.serial_number} — {s.product_name}
                    </option>
                  ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="tc-label">Select Batch *</label>
              <select
                required
                value={form.batchId}
                onChange={(e) => setForm({ ...form, batchId: e.target.value })}
                className="tc-input font-mono"
              >
                <option value="">Choose Batch...</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batch_number} — {b.product_name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="tc-label">Recall Reason &amp; Quality Notice *</label>
            <textarea
              rows={3}
              required
              minLength={8}
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Document formulation deviation, packaging defect, or counterfeit compromise..."
              className="tc-input"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="tc-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={busyId === "create"} className="tc-btn-primary">
              Submit Recall Request
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

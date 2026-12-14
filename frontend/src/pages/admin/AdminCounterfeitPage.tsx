import React, { useEffect, useState } from "react";
import { ShieldAlert, Loader2, Info } from "lucide-react";
import { apiRequest } from "../../lib/api";
import {
  StatusBadge,
  RiskBadge,
  Modal,
  LoadingState,
  formatDateTime
} from "../../components/ui/Primitives";

export function AdminCounterfeitPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [riskFilter, setRiskFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [selectedAlert, setSelectedAlert] = useState<any>(null);
  const [nextStatus, setNextStatus] = useState("INVESTIGATING");
  const [notes, setNotes] = useState("");
  const [revokeAlso, setRevokeAlso] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (riskFilter) qs.set("riskLevel", riskFilter);
      if (statusFilter) qs.set("status", statusFilter);
      const res = await apiRequest(`/admin/fraud-alerts?${qs.toString()}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [riskFilter, statusFilter]);

  const handleInvestigate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAlert) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiRequest(`/admin/fraud-alerts/${selectedAlert.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          investigationStatus: nextStatus,
          resolutionNotes: notes,
          revokeProduct: revokeAlso
        })
      });
      setFeedback(
        `Updated alert on ${selectedAlert.serial_number} to ${nextStatus}.${
          res.revocationTx ? ` Product revoked on-chain (Tx: ${res.revocationTx.txHash}).` : ""
        }`
      );
      setSelectedAlert(null);
      setRevokeAlso(false);
      await load();
    } catch (err: any) {
      setFeedback(`Error: ${err?.message}`);
    } finally {
      setSaving(false);
    }
  };

  const updateReportStatus = async (id: string, status: string) => {
    await apiRequest(`/admin/counterfeit-reports/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-navy-900">Counterfeit Detection Center</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Investigate abnormal QR scan bursts, impossible geographic travel anomalies, missing
            supply chain custody, and consumer counterfeit reports.
          </p>
        </div>
        <div className="flex gap-2">
          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            className="tc-input w-36"
          >
            <option value="">All Risks</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="tc-input w-44"
          >
            <option value="">All Investigation States</option>
            <option value="OPEN">Open</option>
            <option value="INVESTIGATING">Investigating</option>
            <option value="CONFIRMED_COUNTERFEIT">Confirmed Counterfeit</option>
            <option value="FALSE_POSITIVE">False Positive</option>
            <option value="RESOLVED">Resolved</option>
          </select>
        </div>
      </div>

      {data?.locationDisclaimer && (
        <div className="p-3.5 rounded-md bg-blue-50/70 border border-blue-200 text-xs text-slate-700 flex items-start gap-2">
          <Info className="w-4 h-4 text-trust-blue shrink-0 mt-0.5" />
          <span>{data.locationDisclaimer}</span>
        </div>
      )}

      {feedback && (
        <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
          {feedback}
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <div className="space-y-6">
          {/* Fraud Alerts Table */}
          <div className="tc-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-navy-900 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-red-700" />
                Automated Fraud Detection Alerts ({data.alerts.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="tc-table-head">
                  <tr>
                    <th className="px-4 py-2.5">Serial / Product</th>
                    <th className="px-4 py-2.5">Rule &amp; Detection Reason</th>
                    <th className="px-4 py-2.5">Risk</th>
                    <th className="px-4 py-2.5">Investigation</th>
                    <th className="px-4 py-2.5">Detected</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.alerts.map((a: any) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-navy-900">{a.serial_number}</div>
                        <div className="text-[11px] text-slate-500">{a.product_name || "Unit"}</div>
                      </td>
                      <td className="px-4 py-3 max-w-md">
                        <div className="font-mono text-[11px] font-semibold text-slate-800">
                          {a.rule_code}
                        </div>
                        <p className="text-slate-600 line-clamp-2 mt-0.5">{a.detection_reason}</p>
                      </td>
                      <td className="px-4 py-3"><RiskBadge level={a.risk_level} /></td>
                      <td className="px-4 py-3"><StatusBadge status={a.investigation_status} /></td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                        {formatDateTime(a.detected_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAlert(a);
                            setNextStatus(
                              a.investigation_status === "OPEN"
                                ? "INVESTIGATING"
                                : a.investigation_status
                            );
                            setNotes(a.resolution_notes || "");
                            setRevokeAlso(false);
                          }}
                          className="tc-btn-primary py-1 px-2.5 text-xs"
                        >
                          Investigate
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* High Frequency / Multi-Country Serials + Consumer Counterfeit Reports */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 tc-card overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-navy-900">
                  Abnormal Verification Frequency Monitor
                </h2>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {data.highFrequencySerials.length === 0 ? (
                  <div className="p-5 text-slate-500">No high-frequency serials detected.</div>
                ) : (
                  data.highFrequencySerials.map((s: any) => (
                    <div key={s.id} className="px-5 py-3 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-mono font-semibold text-navy-900">{s.serial_number}</div>
                        <div className="text-[11px] text-slate-500">{s.product_name}</div>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="font-semibold text-amber-800">{s.scan_count} scans</div>
                        <div className="text-[11px] text-slate-500">
                          {s.distinct_countries} country(s)
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="lg:col-span-7 tc-card overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-navy-900">
                  Consumer Counterfeit Reports ({data.counterfeitReports.length})
                </h2>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {data.counterfeitReports.map((r: any) => (
                  <div key={r.id} className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-navy-900">
                          {r.reference_number}
                        </span>
                        <span className="text-slate-500">{r.category.replace(/_/g, " ")}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={r.status} />
                        <select
                          value={r.status}
                          onChange={(e) => updateReportStatus(r.id, e.target.value)}
                          className="border border-slate-300 rounded px-1.5 py-0.5 text-[11px] bg-white"
                        >
                          <option value="SUBMITTED">Submitted</option>
                          <option value="UNDER_REVIEW">Under Review</option>
                          <option value="LINKED_TO_ALERT">Linked to Alert</option>
                          <option value="RESOLVED">Resolved</option>
                          <option value="DISMISSED">Dismissed</option>
                        </select>
                      </div>
                    </div>
                    <p className="text-slate-700">{r.description}</p>
                    <div className="text-[11px] text-slate-500">
                      Serial: <span className="font-mono">{r.submitted_serial || "None"}</span> ·
                      Seller: {r.seller_name || "Unspecified"} · Location:{" "}
                      {r.purchase_location || "Unspecified"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Investigate Alert Modal */}
      <Modal
        open={Boolean(selectedAlert)}
        onClose={() => setSelectedAlert(null)}
        title={`Investigate Fraud Alert — ${selectedAlert?.serial_number || ""}`}
        subtitle={`Rule: ${selectedAlert?.rule_code || ""} · Risk: ${selectedAlert?.risk_level || ""}`}
      >
        {selectedAlert && (
          <form onSubmit={handleInvestigate} className="space-y-4 text-xs">
            <div className="p-3.5 rounded bg-amber-50 border border-amber-200 text-amber-900">
              {selectedAlert.detection_reason}
            </div>

            <div>
              <label className="tc-label">Investigation Status</label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value)}
                className="tc-input"
              >
                <option value="OPEN">OPEN</option>
                <option value="INVESTIGATING">INVESTIGATING</option>
                <option value="CONFIRMED_COUNTERFEIT">CONFIRMED COUNTERFEIT</option>
                <option value="FALSE_POSITIVE">FALSE POSITIVE (Restore Active Status)</option>
                <option value="RESOLVED">RESOLVED</option>
              </select>
            </div>

            <div>
              <label className="tc-label">Investigation &amp; Resolution Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Record findings, distributor contact, or enforcement action taken..."
                className="tc-input"
              />
            </div>

            {selectedAlert.serial_status !== "REVOKED" && (
              <label className="flex items-start gap-2.5 p-3 rounded border border-red-200 bg-red-50/50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={revokeAlso}
                  onChange={(e) => setRevokeAlso(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-red-900">
                  <strong>Revoke product authentication on-chain immediately</strong> (calls{" "}
                  <span className="font-mono">AuthenticationManager.revokeAuthentication</span> and
                  displays REVOKED to all consumers)
                </span>
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedAlert(null)}
                className="tc-btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className="tc-btn-primary">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Investigation Decision
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

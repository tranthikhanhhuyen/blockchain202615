import React, { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Building2, Loader2 } from "lucide-react";
import { apiRequest } from "../../lib/api";
import {
  StatusBadge,
  CopyText,
  Modal,
  LoadingState,
  formatDateTime
} from "../../components/ui/Primitives";

export function AdminOrganizationsPage() {
  const [orgs, setOrgs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [selectedOrg, setSelectedOrg] = useState<any>(null);
  const [walletOverride, setWalletOverride] = useState("");
  const [notes, setNotes] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest(`/admin/organizations${filter ? `?status=${filter}` : ""}`);
      setOrgs(res.organizations);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filter]);

  const handleApprove = async (org: any) => {
    setBusyId(org.id);
    setFeedback(null);
    try {
      const res = await apiRequest(`/admin/organizations/${org.id}/approve`, {
        method: "POST",
        body: JSON.stringify({
          walletAddress: walletOverride.trim() || org.wallet_address || undefined,
          notes: notes.trim() || "Approved via TRUSTCHAIN KYB & authorized on ProductRegistry smart contract"
        })
      });
      setFeedback({
        type: "success",
        text: `Approved ${org.company_name} on-chain! Tx: ${res.transaction.txHash} (Block #${res.transaction.blockNumber})`
      });
      setSelectedOrg(null);
      setWalletOverride("");
      setNotes("");
      await load();
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Failed to approve manufacturer" });
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (org: any, status: "REJECTED" | "SUSPENDED") => {
    setBusyId(org.id);
    setFeedback(null);
    try {
      await apiRequest(`/admin/organizations/${org.id}/reject`, {
        method: "POST",
        body: JSON.stringify({
          status,
          reason: notes.trim() || `Marked ${status} by platform administrator`
        })
      });
      setFeedback({ type: "success", text: `${org.company_name} marked as ${status}.` });
      setSelectedOrg(null);
      await load();
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Action failed" });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-navy-900">Manufacturer Organizations</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Approve or reject manufacturer onboarding requests and authorize Ethereum signing
            wallets on <span className="font-mono">ProductRegistry.sol</span>.
          </p>
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="tc-input w-48"
        >
          <option value="">All Statuses</option>
          <option value="PENDING">Pending Approval</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-md border text-xs ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          {feedback.text}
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
                  <th className="px-4 py-3">Organization</th>
                  <th className="px-4 py-3">Registration No.</th>
                  <th className="px-4 py-3">Origin</th>
                  <th className="px-4 py-3">Authorized Wallet</th>
                  <th className="px-4 py-3">Units</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orgs.map((org) => (
                  <tr key={org.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {org.logo_url ? (
                          <img
                            src={org.logo_url}
                            alt={org.company_name}
                            className="w-8 h-8 rounded border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded bg-navy-900/5 flex items-center justify-center">
                            <Building2 className="w-4 h-4 text-navy-900" />
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-navy-900">{org.company_name}</div>
                          <div className="text-[11px] text-slate-500">{org.contact_email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">
                      {org.business_registration_number}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{org.country_of_origin}</td>
                    <td className="px-4 py-3">
                      <CopyText value={org.wallet_address} />
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">
                      {org.serial_count} units ({org.product_line_count} SKUs)
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={org.verification_status} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOrg(org);
                          setWalletOverride(org.wallet_address || "");
                          setNotes(org.approval_notes || "");
                        }}
                        className="tc-btn-secondary py-1 px-2.5 text-xs"
                      >
                        Review / Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(selectedOrg)}
        onClose={() => setSelectedOrg(null)}
        title={selectedOrg?.company_name || "Organization Profile"}
        subtitle={`Business Registration: ${selectedOrg?.business_registration_number || ""}`}
      >
        {selectedOrg && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-md border border-slate-200">
              <div>
                <div className="text-slate-500">Country of Origin</div>
                <div className="font-medium text-navy-900 mt-0.5">{selectedOrg.country_of_origin}</div>
              </div>
              <div>
                <div className="text-slate-500">Status</div>
                <div className="mt-0.5"><StatusBadge status={selectedOrg.verification_status} /></div>
              </div>
              <div className="col-span-2">
                <div className="text-slate-500">Address</div>
                <div className="font-medium text-slate-800 mt-0.5">{selectedOrg.address}</div>
              </div>
              <div>
                <div className="text-slate-500">Contact Email</div>
                <div className="text-slate-800 mt-0.5">{selectedOrg.contact_email}</div>
              </div>
              <div>
                <div className="text-slate-500">Contact Phone</div>
                <div className="text-slate-800 mt-0.5">{selectedOrg.contact_phone}</div>
              </div>
              {selectedOrg.on_chain_approval_tx && (
                <div className="col-span-2">
                  <div className="text-slate-500 mb-1">On-Chain Approval Tx</div>
                  <CopyText value={selectedOrg.on_chain_approval_tx} />
                </div>
              )}
              {selectedOrg.approved_at && (
                <div className="col-span-2 text-slate-500">
                  Approved at: {formatDateTime(selectedOrg.approved_at)}
                </div>
              )}
            </div>

            <div>
              <label className="tc-label">Authorized Ethereum Wallet Address</label>
              <input
                type="text"
                value={walletOverride}
                onChange={(e) => setWalletOverride(e.target.value)}
                placeholder="0x... (leave empty to auto-assign local Hardhat account)"
                className="tc-input font-mono text-xs"
              />
            </div>

            <div>
              <label className="tc-label">Compliance Review Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Record KYB verification notes or rejection reason..."
                className="tc-input"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
              {selectedOrg.verification_status !== "APPROVED" && (
                <button
                  type="button"
                  disabled={busyId === selectedOrg.id}
                  onClick={() => handleApprove(selectedOrg)}
                  className="tc-btn-primary"
                >
                  {busyId === selectedOrg.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  Approve &amp; Authorize On-Chain
                </button>
              )}
              {selectedOrg.verification_status === "PENDING" && (
                <button
                  type="button"
                  disabled={busyId === selectedOrg.id}
                  onClick={() => handleReject(selectedOrg, "REJECTED")}
                  className="tc-btn-danger"
                >
                  <XCircle className="w-4 h-4" />
                  Reject Application
                </button>
              )}
              {selectedOrg.verification_status === "APPROVED" && (
                <button
                  type="button"
                  disabled={busyId === selectedOrg.id}
                  onClick={() => handleReject(selectedOrg, "SUSPENDED")}
                  className="tc-btn-danger"
                >
                  Suspend &amp; Revoke On-Chain Role
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

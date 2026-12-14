import React, { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Flag, Upload, CheckCircle2, Search, Loader2 } from "lucide-react";
import { apiRequest, uploadImage } from "../../lib/api";
import { StatusBadge, formatDateTime } from "../../components/ui/Primitives";

export function ReportCounterfeitPage() {
  const [searchParams] = useSearchParams();
  const [submittedSerial, setSubmittedSerial] = useState(searchParams.get("serial") || "");
  const [category, setCategory] = useState("SUSPECTED_FAKE_PACKAGING");
  const [description, setDescription] = useState("");
  const [purchaseLocation, setPurchaseLocation] = useState("");
  const [sellerName, setSellerName] = useState("");
  const [reporterEmail, setReporterEmail] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<any>(null);

  // Status Lookup
  const [lookupRef, setLookupRef] = useState("");
  const [lookupResult, setLookupResult] = useState<any>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const handleEvidenceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const res = await uploadImage(file);
      setEvidenceUrl(res.url);
    } catch (err: any) {
      setError(err?.message || "Failed to upload evidence image");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest("/public/reports", {
        method: "POST",
        body: JSON.stringify({
          submittedSerial: submittedSerial || undefined,
          category,
          description,
          purchaseLocation: purchaseLocation || undefined,
          sellerName: sellerName || undefined,
          reporterEmail: reporterEmail || undefined,
          evidenceUrl: evidenceUrl || undefined
        })
      });
      setConfirmation(res);
      setLookupRef(res.referenceNumber);
    } catch (err: any) {
      setError(err?.message || "Failed to submit counterfeit report");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupRef.trim()) return;
    setLookupError(null);
    try {
      const res = await apiRequest(`/public/reports/${encodeURIComponent(lookupRef.trim())}`);
      setLookupResult(res);
    } catch (err: any) {
      setLookupResult(null);
      setLookupError(err?.message || "Report reference not found");
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Report Suspected Counterfeit Product</h1>
        <p className="text-sm text-slate-600 mt-1">
          Submit suspected counterfeit skincare products, tampered seals, or cloned QR labels for
          brand protection investigation. No account is required.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 tc-card p-6">
          {confirmation ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-4 rounded-md bg-emerald-50 border border-emerald-200">
                <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-bold text-emerald-900">
                    Counterfeit Report Submitted
                  </h2>
                  <p className="text-xs text-emerald-800 mt-1">{confirmation.message}</p>
                </div>
              </div>

              <div className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Reference Number</span>
                  <span className="font-mono font-bold text-navy-900 text-sm">
                    {confirmation.referenceNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status</span>
                  <StatusBadge status={confirmation.status} />
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Linked to Registry Serial</span>
                  <span className="font-medium text-slate-800">
                    {confirmation.linkedToRegistry ? "Yes (Alert Raised)" : "Unregistered Identifier"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Submitted At</span>
                  <span className="text-slate-700">{formatDateTime(confirmation.submittedAt)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setConfirmation(null);
                  setDescription("");
                  setEvidenceUrl("");
                }}
                className="tc-btn-secondary"
              >
                Submit Another Report
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="tc-label">Serial Number / Product ID (if printed)</label>
                  <input
                    type="text"
                    value={submittedSerial}
                    onChange={(e) => setSubmittedSerial(e.target.value)}
                    placeholder="e.g. TC-LUM-2026-0001"
                    className="tc-input font-mono"
                  />
                </div>
                <div>
                  <label className="tc-label">Report Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="tc-input"
                  >
                    <option value="SUSPECTED_FAKE_PACKAGING">Suspected Fake Packaging</option>
                    <option value="DUPLICATE_QR_CODE">Duplicate / Cloned QR Code</option>
                    <option value="TAMPERED_SEAL">Tampered Security Seal</option>
                    <option value="ADVERSE_SKIN_REACTION">Adverse Skin Reaction / Formula Doubt</option>
                    <option value="UNVERIFIED_SELLER">Unverified Reseller / Marketplace</option>
                    <option value="EXPIRED_SOLD_AS_NEW">Expired Product Sold as New</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="tc-label">Seller / Store Name</label>
                  <input
                    type="text"
                    value={sellerName}
                    onChange={(e) => setSellerName(e.target.value)}
                    placeholder="Marketplace seller or boutique name"
                    className="tc-input"
                  />
                </div>
                <div>
                  <label className="tc-label">Purchase City / Country</label>
                  <input
                    type="text"
                    value={purchaseLocation}
                    onChange={(e) => setPurchaseLocation(e.target.value)}
                    placeholder="e.g. Ho Chi Minh City, Vietnam"
                    className="tc-input"
                  />
                </div>
              </div>

              <div>
                <label className="tc-label">Detailed Issue Description *</label>
                <textarea
                  rows={4}
                  required
                  minLength={10}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe packaging discrepancies, scent/texture differences, QR scan warnings, or seller details..."
                  className="tc-input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="tc-label">Contact Email (Optional, never stored on-chain)</label>
                  <input
                    type="email"
                    value={reporterEmail}
                    onChange={(e) => setReporterEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="tc-input"
                  />
                </div>
                <div>
                  <label className="tc-label">Optional Photo Evidence</label>
                  <label className="tc-btn-secondary w-full cursor-pointer">
                    <Upload className="w-4 h-4" />
                    {uploading ? "Uploading..." : evidenceUrl ? "Evidence Attached ✓" : "Upload Photo"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleEvidenceUpload}
                    />
                  </label>
                </div>
              </div>

              <button type="submit" disabled={submitting} className="tc-btn-primary">
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Flag className="w-4 h-4" />}
                {submitting ? "Submitting Report..." : "Submit Counterfeit Report"}
              </button>
            </form>
          )}
        </div>

        {/* Lookup Existing Report */}
        <div className="lg:col-span-5 space-y-4">
          <div className="tc-card p-6 space-y-4">
            <h2 className="text-base font-semibold text-navy-900">Track Submitted Report</h2>
            <p className="text-xs text-slate-600">
              Enter your reference number (e.g. <span className="font-mono">TCR-2026-8F21A9</span>)
              to check investigation progress.
            </p>
            <form onSubmit={handleLookup} className="flex gap-2">
              <input
                type="text"
                value={lookupRef}
                onChange={(e) => setLookupRef(e.target.value)}
                placeholder="TCR-2026-XXXXXX"
                className="tc-input font-mono"
              />
              <button type="submit" className="tc-btn-secondary shrink-0">
                <Search className="w-4 h-4" />
                Check
              </button>
            </form>

            {lookupError && <p className="text-xs text-red-700">{lookupError}</p>}

            {lookupResult && (
              <div className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-navy-900">
                    {lookupResult.reference_number}
                  </span>
                  <StatusBadge status={lookupResult.status} />
                </div>
                <div className="text-slate-600">
                  <strong>Category:</strong> {lookupResult.category.replace(/_/g, " ")}
                </div>
                {lookupResult.submitted_serial && (
                  <div className="text-slate-600">
                    <strong>Serial:</strong>{" "}
                    <span className="font-mono">{lookupResult.submitted_serial}</span>
                  </div>
                )}
                <p className="text-slate-700 pt-1">{lookupResult.description}</p>
                {lookupResult.admin_notes && (
                  <div className="pt-2 border-t border-slate-200 text-slate-700">
                    <strong>Investigator Notes:</strong> {lookupResult.admin_notes}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

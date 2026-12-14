import React, { useEffect, useState } from "react";
import { Save, Upload, Loader2, CheckCircle2 } from "lucide-react";
import { apiRequest, uploadImage } from "../../lib/api";
import { StatusBadge, CopyText, LoadingState } from "../../components/ui/Primitives";
import { useAuth } from "../../context/AuthContext";

export function MfgCompanyProfilePage() {
  const { refreshProfile } = useAuth();
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest("/manufacturer/profile")
      .then((res) =>
        setProfile({
          ...res,
          companyName: res.company_name,
          countryOfOrigin: res.country_of_origin,
          contactEmail: res.contact_email,
          contactPhone: res.contact_phone,
          logoUrl: res.logo_url || "",
          walletAddress: res.wallet_address || ""
        })
      )
      .finally(() => setLoading(false));
  }, []);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadImage(file);
      setProfile((p: any) => ({ ...p, logoUrl: res.url }));
    } catch (err: any) {
      setError(err?.message || "Logo upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(null);
    try {
      await apiRequest("/manufacturer/profile", {
        method: "PUT",
        body: JSON.stringify({
          companyName: profile.companyName,
          countryOfOrigin: profile.countryOfOrigin,
          address: profile.address,
          contactEmail: profile.contactEmail,
          contactPhone: profile.contactPhone,
          website: profile.website,
          logoUrl: profile.logoUrl,
          walletAddress: profile.walletAddress
        })
      });
      await refreshProfile();
      setSaved("Company profile updated successfully.");
    } catch (err: any) {
      setError(err?.message || "Failed to update profile");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !profile) return <LoadingState />;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-navy-900">Company Profile &amp; Verification</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Official manufacturer credentials shown to consumers during product authentication.
          </p>
        </div>
        <StatusBadge status={profile.verification_status} />
      </div>

      {saved && (
        <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {saved}
        </div>
      )}
      {error && (
        <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-900">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="tc-card p-6 space-y-5">
        <div className="flex items-center gap-4 pb-4 border-b border-slate-200">
          <img
            src={profile.logoUrl || "/uploads/default-serum.svg"}
            alt="Company logo"
            className="w-16 h-16 rounded-md border border-slate-200 object-cover bg-slate-50"
          />
          <div className="space-y-1.5">
            <div className="text-sm font-semibold text-navy-900">{profile.companyName}</div>
            <label className="tc-btn-secondary text-xs py-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {uploading ? "Uploading..." : "Upload Company Logo"}
              <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="tc-label">Company Name *</label>
            <input
              type="text"
              required
              value={profile.companyName}
              onChange={(e) => setProfile({ ...profile, companyName: e.target.value })}
              className="tc-input"
            />
          </div>
          <div>
            <label className="tc-label">Business Registration Number (Verified)</label>
            <input
              type="text"
              disabled
              value={profile.business_registration_number}
              className="tc-input font-mono"
            />
          </div>
          <div>
            <label className="tc-label">Country of Origin *</label>
            <input
              type="text"
              required
              value={profile.countryOfOrigin}
              onChange={(e) => setProfile({ ...profile, countryOfOrigin: e.target.value })}
              className="tc-input"
            />
          </div>
          <div>
            <label className="tc-label">Website</label>
            <input
              type="text"
              value={profile.website || ""}
              onChange={(e) => setProfile({ ...profile, website: e.target.value })}
              className="tc-input"
            />
          </div>
          <div>
            <label className="tc-label">Contact Email *</label>
            <input
              type="email"
              required
              value={profile.contactEmail}
              onChange={(e) => setProfile({ ...profile, contactEmail: e.target.value })}
              className="tc-input"
            />
          </div>
          <div>
            <label className="tc-label">Contact Phone *</label>
            <input
              type="text"
              required
              value={profile.contactPhone}
              onChange={(e) => setProfile({ ...profile, contactPhone: e.target.value })}
              className="tc-input"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="tc-label">Registered Address *</label>
            <input
              type="text"
              required
              value={profile.address}
              onChange={(e) => setProfile({ ...profile, address: e.target.value })}
              className="tc-input"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="tc-label">Authorized Ethereum Signing Wallet</label>
            <div className="flex items-center gap-3">
              <CopyText value={profile.walletAddress} truncate={false} />
            </div>
            {profile.on_chain_approval_tx && (
              <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-2">
                <span>On-chain approval tx:</span>
                <CopyText value={profile.on_chain_approval_tx} />
              </div>
            )}
          </div>
        </div>

        <button type="submit" disabled={saving} className="tc-btn-primary">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save Profile Changes
        </button>
      </form>
    </div>
  );
}

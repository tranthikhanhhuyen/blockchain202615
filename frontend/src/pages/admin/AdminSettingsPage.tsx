import React, { useEffect, useState } from "react";
import { Save, Loader2, CheckCircle2 } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { CopyText, LoadingState } from "../../components/ui/Primitives";

export function AdminSettingsPage() {
  const [data, setData] = useState<any>(null);
  const [thresholds, setThresholds] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    apiRequest("/admin/settings")
      .then((res) => {
        setData(res);
        setThresholds(res.thresholds);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await apiRequest("/admin/settings", {
        method: "PUT",
        body: JSON.stringify({
          rapidScanWindowMinutes: Number(thresholds.rapidScanWindowMinutes),
          rapidScanCountThreshold: Number(thresholds.rapidScanCountThreshold),
          maxPlausibleTravelKmh: Number(thresholds.maxPlausibleTravelKmh),
          minGeoAnomalyDistanceKm: Number(thresholds.minGeoAnomalyDistanceKm),
          geoAnomalyWindowMinutes: Number(thresholds.geoAnomalyWindowMinutes),
          requireSupplyChainBeforeSale: Boolean(thresholds.requireSupplyChainBeforeSale)
        })
      });
      setThresholds(res.thresholds);
      setSavedMsg("Counterfeit detection thresholds updated and logged to Audit Logs.");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !thresholds) return <LoadingState />;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-navy-900">Platform &amp; Detection Settings</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Configure rule-based counterfeit detection thresholds and inspect deployed Ethereum smart
          contract endpoints.
        </p>
      </div>

      {savedMsg && (
        <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {savedMsg}
        </div>
      )}

      <form onSubmit={handleSave} className="tc-card p-6 space-y-5">
        <h2 className="text-sm font-semibold text-navy-900 border-b border-slate-200 pb-3">
          Counterfeit Detection Engine Thresholds
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="tc-label">Rapid Scan Window (Minutes)</label>
            <input
              type="number"
              min={1}
              max={1440}
              value={thresholds.rapidScanWindowMinutes}
              onChange={(e) =>
                setThresholds({ ...thresholds, rapidScanWindowMinutes: e.target.value })
              }
              className="tc-input"
            />
          </div>
          <div>
            <label className="tc-label">Rapid Scan Count Alert Threshold</label>
            <input
              type="number"
              min={2}
              max={100}
              value={thresholds.rapidScanCountThreshold}
              onChange={(e) =>
                setThresholds({ ...thresholds, rapidScanCountThreshold: e.target.value })
              }
              className="tc-input"
            />
          </div>
          <div>
            <label className="tc-label">Max Plausible Travel Speed (km/h)</label>
            <input
              type="number"
              min={100}
              max={5000}
              value={thresholds.maxPlausibleTravelKmh}
              onChange={(e) =>
                setThresholds({ ...thresholds, maxPlausibleTravelKmh: e.target.value })
              }
              className="tc-input"
            />
          </div>
          <div>
            <label className="tc-label">Minimum Geographic Anomaly Distance (km)</label>
            <input
              type="number"
              min={20}
              max={10000}
              value={thresholds.minGeoAnomalyDistanceKm}
              onChange={(e) =>
                setThresholds({ ...thresholds, minGeoAnomalyDistanceKm: e.target.value })
              }
              className="tc-input"
            />
          </div>
          <div>
            <label className="tc-label">Geographic Anomaly Lookback (Minutes)</label>
            <input
              type="number"
              min={5}
              max={2880}
              value={thresholds.geoAnomalyWindowMinutes}
              onChange={(e) =>
                setThresholds({ ...thresholds, geoAnomalyWindowMinutes: e.target.value })
              }
              className="tc-input"
            />
          </div>
          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={thresholds.requireSupplyChainBeforeSale}
                onChange={(e) =>
                  setThresholds({
                    ...thresholds,
                    requireSupplyChainBeforeSale: e.target.checked
                  })
                }
              />
              Flag products scanned with missing supply chain events
            </label>
          </div>
        </div>

        <p className="text-[11px] text-slate-500">{data.locationDisclaimer}</p>

        <button type="submit" disabled={saving} className="tc-btn-primary">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save Detection Thresholds
        </button>
      </form>

      <div className="tc-card p-6 space-y-4 text-xs">
        <h2 className="text-sm font-semibold text-navy-900 border-b border-slate-200 pb-3">
          Blockchain &amp; Database Infrastructure
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="text-slate-500">Relational Database Engine</div>
            <div className="font-medium text-navy-900 mt-0.5">{data.databaseDriver}</div>
          </div>
          <div>
            <div className="text-slate-500">Blockchain Network</div>
            <div className="font-mono text-navy-900 mt-0.5">
              {data.blockchain?.connected
                ? `Connected · Chain ID ${data.blockchain.chainId} · Block #${data.blockchain.blockNumber}`
                : `Disconnected (${data.blockchain?.error || "Check Hardhat node"})`}
            </div>
          </div>
          {data.deployment?.contracts && (
            <>
              <div>
                <div className="text-slate-500 mb-1">ProductRegistry.sol</div>
                <CopyText value={data.deployment.contracts.ProductRegistry} truncate={false} />
              </div>
              <div>
                <div className="text-slate-500 mb-1">SupplyChainTracker.sol</div>
                <CopyText value={data.deployment.contracts.SupplyChainTracker} truncate={false} />
              </div>
              <div className="sm:col-span-2">
                <div className="text-slate-500 mb-1">AuthenticationManager.sol</div>
                <CopyText value={data.deployment.contracts.AuthenticationManager} truncate={false} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

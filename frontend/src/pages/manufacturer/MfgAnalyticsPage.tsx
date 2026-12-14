import React, { useEffect, useState } from "react";
import { Info } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { StatusBadge, LoadingState, formatDateTime } from "../../components/ui/Primitives";

export function MfgAnalyticsPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest("/manufacturer/analytics")
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900">Product Verification Analytics</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Track consumer scans, first and latest verification timestamps, and suspicious scan
          activity per product line.
        </p>
      </div>

      <div className="tc-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-navy-900">
            Product-Level Authenticity Statistics
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="tc-table-head">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3 text-right">Units</th>
                <th className="px-4 py-3 text-right">Total Scans</th>
                <th className="px-4 py-3 text-right">Verified</th>
                <th className="px-4 py-3 text-right">Suspicious</th>
                <th className="px-4 py-3">First Scan</th>
                <th className="px-4 py-3">Latest Scan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.productAnalytics.map((p: any) => (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-navy-900">{p.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">{p.sku}</div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{p.total_units}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold">
                    {p.total_scans}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-medium">
                    {p.verified_scans}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-amber-800 font-semibold">
                    {p.suspicious_scans}
                  </td>
                  <td className="px-4 py-3 text-slate-500">{formatDateTime(p.first_scan_at)}</td>
                  <td className="px-4 py-3 text-slate-500">{formatDateTime(p.latest_scan_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="tc-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-navy-900">Recent Consumer Scans</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="tc-table-head">
              <tr>
                <th className="px-4 py-2.5">Serial</th>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5">Indicative Location</th>
                <th className="px-4 py-2.5">Result</th>
                <th className="px-4 py-2.5">Risk Score</th>
                <th className="px-4 py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.recentScans.map((s: any) => (
                <tr key={s.id}>
                  <td className="px-4 py-2.5 font-mono font-semibold text-navy-900">
                    {s.serial_number}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">{s.product_name}</td>
                  <td className="px-4 py-2.5 text-slate-600">
                    {s.city ? `${s.city}, ${s.country}` : "Unspecified"}
                  </td>
                  <td className="px-4 py-2.5"><StatusBadge status={s.result_status} /></td>
                  <td className="px-4 py-2.5 font-mono tabular-nums">{s.risk_score}/100</td>
                  <td className="px-4 py-2.5 text-slate-500">{formatDateTime(s.verified_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="p-3.5 rounded-md bg-white border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
        <Info className="w-4 h-4 text-navy-700 shrink-0 mt-0.5" />
        <span>{data.locationDisclaimer}</span>
      </div>
    </div>
  );
}

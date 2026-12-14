import React, { useEffect, useState } from "react";
import { Download } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend
} from "recharts";
import { apiRequest, downloadCsvReport } from "../../lib/api";
import { StatCard, StatusBadge, LoadingState } from "../../components/ui/Primitives";

export function AdminReportsPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<string | null>(null);

  useEffect(() => {
    apiRequest("/admin/reports")
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  const handleExport = async (type: string) => {
    setExporting(type);
    try {
      await downloadCsvReport(type);
    } finally {
      setExporting(null);
    }
  };

  if (loading) return <LoadingState message="Building analytics reports..." />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-navy-900">Reports &amp; Analytics</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Authenticity distribution, verification success rate, manufacturer telemetry, and CSV
            audit exports.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: "products", label: "Products CSV" },
            { id: "verifications", label: "Verifications CSV" },
            { id: "fraud_alerts", label: "Fraud Alerts CSV" },
            { id: "transactions", label: "Transactions CSV" }
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              disabled={exporting === btn.id}
              onClick={() => handleExport(btn.id)}
              className="tc-btn-secondary text-xs py-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {exporting === btn.id ? "Exporting..." : btn.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Verification Success Rate"
          value={`${data.verificationSuccessRate}%`}
          accent="success"
        />
        <StatCard label="Total Verification Events" value={data.totalVerifications} />
        <StatCard
          label="Active Manufacturers"
          value={data.manufacturerActivity.filter((m: any) => m.verification_status === "APPROVED").length}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="tc-card p-5">
          <h2 className="text-sm font-semibold text-navy-900 mb-4">
            Daily Verification &amp; Suspicious Scan Trends
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.dailyVerifications}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="verified" name="Verified" fill="#0F766E" radius={[3, 3, 0, 0]} />
                <Bar dataKey="suspicious" name="Suspicious" fill="#D97706" radius={[3, 3, 0, 0]} />
                <Bar dataKey="other" name="Revoked / Expired / NF" fill="#64748B" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="tc-card p-5">
          <h2 className="text-sm font-semibold text-navy-900 mb-4">
            Verification Outcome Breakdown
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.authenticityBreakdown} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="status" width={100} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Events" fill="#0F1E3A" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="tc-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-navy-900">Manufacturer Activity Summary</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="tc-table-head">
              <tr>
                <th className="px-4 py-2.5">Manufacturer</th>
                <th className="px-4 py-2.5">Origin</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Registered Units</th>
                <th className="px-4 py-2.5 text-right">Consumer Scans</th>
                <th className="px-4 py-2.5 text-right">Open Fraud Alerts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.manufacturerActivity.map((m: any) => (
                <tr key={m.company_name}>
                  <td className="px-4 py-3 font-semibold text-navy-900">{m.company_name}</td>
                  <td className="px-4 py-3 text-slate-600">{m.country_of_origin}</td>
                  <td className="px-4 py-3"><StatusBadge status={m.verification_status} /></td>
                  <td className="px-4 py-3 text-right tabular-nums font-medium">{m.registered_units}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{m.total_scans}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold text-amber-800">
                    {m.open_alerts}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

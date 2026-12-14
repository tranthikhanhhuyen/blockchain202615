import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ShieldAlert, Blocks } from "lucide-react";
import { apiRequest } from "../../lib/api";
import {
  StatCard,
  StatusBadge,
  RiskBadge,
  LoadingState,
  formatDateTime
} from "../../components/ui/Primitives";

export function AdminOverviewPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest("/admin/overview")
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState message="Loading ecosystem metrics..." />;
  if (!data) return null;

  const s = data.stats;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-navy-900">Ecosystem Administration Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time blockchain registry telemetry, manufacturer governance, and counterfeit risk
            monitoring.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {s.pendingManufacturers > 0 && (
            <Link to="/admin/organizations" className="tc-btn-primary text-xs">
              Review Pending Manufacturers ({s.pendingManufacturers})
            </Link>
          )}
          <Link to="/admin/counterfeit" className="tc-btn-secondary text-xs">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
            Detection Center ({s.openFraudAlerts})
          </Link>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <StatCard label="Registered Units" value={s.totalRegisteredProducts} />
        <StatCard label="Verified Units" value={s.verifiedProducts} accent="success" />
        <StatCard label="Suspicious Units" value={s.suspiciousProducts} accent="warning" />
        <StatCard label="Revoked Units" value={s.revokedProducts} accent="danger" />
        <StatCard
          label="Manufacturers"
          value={s.registeredManufacturers}
          sublabel={s.pendingManufacturers > 0 ? `${s.pendingManufacturers} pending approval` : "All reviewed"}
        />
        <StatCard
          label="Blockchain Txs"
          value={s.totalBlockchainTransactions}
          sublabel={data.blockchain?.connected ? `Block #${data.blockchain.blockNumber}` : "RPC Offline"}
        />
      </div>

      {/* Counterfeit Risk Breakdown & Blockchain Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 tc-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-navy-900">Active Fraud Detection Alerts</h2>
            <Link
              to="/admin/counterfeit"
              className="text-xs font-medium text-trust-blue hover:underline inline-flex items-center gap-1"
            >
              Investigate All <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="tc-table-head">
                <tr>
                  <th className="px-4 py-2.5">Serial / Product</th>
                  <th className="px-4 py-2.5">Rule</th>
                  <th className="px-4 py-2.5">Risk</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Detected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.fraudAlerts.map((a: any) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5">
                      <div className="font-mono font-semibold text-navy-900">{a.serial_number}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                        {a.product_name || a.company_name || "Registry Unit"}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700">
                      {a.rule_code}
                    </td>
                    <td className="px-4 py-2.5">
                      <RiskBadge level={a.risk_level} />
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={a.investigation_status} />
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                      {formatDateTime(a.detected_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="tc-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-navy-900">Counterfeit Risk Distribution</h2>
              <span className="text-xs text-slate-500">{s.criticalAlerts} Critical Open</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((lvl) => {
                const count =
                  data.riskBreakdown.find((r: any) => r.risk_level === lvl)?.count || 0;
                return (
                  <div key={lvl} className="p-3 rounded border border-slate-200 bg-slate-50/60 text-center">
                    <RiskBadge level={lvl} />
                    <div className="mt-2 text-lg font-bold text-navy-900 tabular-nums">{count}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="tc-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-navy-900">Recent Verification Activity</h2>
              <Link
                to="/admin/explorer"
                className="text-xs font-medium text-trust-blue hover:underline inline-flex items-center gap-1"
              >
                <Blocks className="w-3.5 h-3.5" /> Explorer
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {data.recentVerifications.slice(0, 6).map((v: any) => (
                <div key={v.id} className="px-5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono font-medium text-navy-900 truncate">
                      {v.submitted_identifier}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {v.city ? `${v.city}, ${v.country}` : v.verification_method} ·{" "}
                      {formatDateTime(v.verified_at)}
                    </div>
                  </div>
                  <StatusBadge status={v.result_status} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

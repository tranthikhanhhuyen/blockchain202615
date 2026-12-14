import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PlusCircle, Truck, QrCode, ArrowRight } from "lucide-react";
import { apiRequest } from "../../lib/api";
import {
  StatCard,
  StatusBadge,
  RiskBadge,
  CopyText,
  LoadingState,
  formatDateTime
} from "../../components/ui/Primitives";

export function MfgOverviewPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest("/manufacturer/overview")
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState message="Loading manufacturer workspace..." />;
  if (!data) return null;

  const s = data.stats;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          {data.manufacturer?.logo_url && (
            <img
              src={data.manufacturer.logo_url}
              alt={data.manufacturer.company_name}
              className="w-11 h-11 rounded-md border border-slate-200 object-cover"
            />
          )}
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-navy-900">
                {data.manufacturer?.company_name}
              </h1>
              <StatusBadge status={data.manufacturer?.verification_status} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Reg. {data.manufacturer?.business_registration_number} ·{" "}
              {data.manufacturer?.country_of_origin}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link to="/manufacturer/register" className="tc-btn-primary text-xs">
            <PlusCircle className="w-4 h-4" />
            Register Product On-Chain
          </Link>
          <Link to="/manufacturer/supply-chain" className="tc-btn-secondary text-xs">
            <Truck className="w-4 h-4" />
            Record Supply Chain Event
          </Link>
          <Link to="/manufacturer/qr" className="tc-btn-secondary text-xs">
            <QrCode className="w-4 h-4" />
            QR Labels
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <StatCard label="Total Units" value={s.totalRegisteredProducts} />
        <StatCard label="Active On-Chain" value={s.activeProducts} accent="success" />
        <StatCard label="Consumer Verified" value={s.verifiedProducts} accent="success" />
        <StatCard label="Suspicious Units" value={s.suspiciousProducts} accent="warning" />
        <StatCard label="Pending On-Chain" value={s.pendingRegistrations} />
        <StatCard label="Revoked / Recalled" value={s.revokedProducts} accent="danger" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 tc-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-navy-900">Recent Blockchain Transactions</h2>
            <Link
              to="/manufacturer/transactions"
              className="text-xs text-trust-blue font-medium hover:underline inline-flex items-center gap-1"
            >
              View All <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="tc-table-head">
                <tr>
                  <th className="px-4 py-2.5">Event</th>
                  <th className="px-4 py-2.5">Serial</th>
                  <th className="px-4 py-2.5">Block</th>
                  <th className="px-4 py-2.5">Tx Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                      No blockchain transactions yet. Register your first product unit on-chain.
                    </td>
                  </tr>
                ) : (
                  data.recentTransactions.map((tx: any) => (
                    <tr key={tx.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-navy-900">{tx.event_type}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {tx.contract_name}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">
                        {tx.serial_number || "—"}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">#{tx.block_number}</td>
                      <td className="px-4 py-2.5"><CopyText value={tx.tx_hash} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 tc-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-navy-900">Suspicious Scan Alerts</h2>
            <Link
              to="/manufacturer/analytics"
              className="text-xs text-trust-blue font-medium hover:underline"
            >
              Analytics
            </Link>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {data.recentAlerts.length === 0 ? (
              <div className="p-6 text-center text-slate-500">
                No suspicious scan alerts detected for your products.
              </div>
            ) : (
              data.recentAlerts.map((a: any) => (
                <div key={a.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-navy-900">{a.serial_number}</span>
                    <RiskBadge level={a.risk_level} />
                  </div>
                  <p className="text-slate-600 line-clamp-2">{a.detection_reason}</p>
                  <div className="text-[11px] text-slate-400">{formatDateTime(a.detected_at)}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

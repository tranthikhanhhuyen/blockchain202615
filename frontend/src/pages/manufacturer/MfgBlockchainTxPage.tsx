import React, { useEffect, useState } from "react";
import { apiRequest } from "../../lib/api";
import { StatusBadge, CopyText, LoadingState, formatDateTime } from "../../components/ui/Primitives";

export function MfgBlockchainTxPage() {
  const [txs, setTxs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest("/manufacturer/transactions")
      .then((res) => setTxs(res.transactions))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900">Organization Blockchain Transactions</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Immutable log of product registrations, supply chain events, verifications, and
          revocations associated with your organization.
        </p>
      </div>

      {loading ? (
        <LoadingState />
      ) : (
        <div className="tc-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="tc-table-head">
                <tr>
                  <th className="px-4 py-3">Transaction Hash</th>
                  <th className="px-4 py-3">Block</th>
                  <th className="px-4 py-3">Contract</th>
                  <th className="px-4 py-3">Event Type</th>
                  <th className="px-4 py-3">Product Serial</th>
                  <th className="px-4 py-3">Gas Used</th>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {txs.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3"><CopyText value={tx.tx_hash} /></td>
                    <td className="px-4 py-3 font-mono text-navy-900">#{tx.block_number}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                      {tx.contract_name}
                    </td>
                    <td className="px-4 py-3 font-medium text-navy-900">{tx.event_type}</td>
                    <td className="px-4 py-3 font-mono text-slate-700">
                      {tx.serial_number || "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500">{tx.gas_used}</td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {formatDateTime(tx.tx_timestamp)}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={tx.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

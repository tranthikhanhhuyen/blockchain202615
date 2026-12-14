import React, { useEffect, useState } from "react";
import { Blocks, Search } from "lucide-react";
import { apiRequest } from "../../lib/api";
import {
  StatusBadge,
  CopyText,
  Modal,
  LoadingState,
  formatDateTime
} from "../../components/ui/Primitives";

export function AdminExplorerPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [contract, setContract] = useState("");
  const [txDetail, setTxDetail] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (contract) qs.set("contract", contract);
      const res = await apiRequest(`/admin/explorer?${qs.toString()}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [contract]);

  const inspectTx = async (txHash: string) => {
    const res = await apiRequest(`/admin/explorer/${encodeURIComponent(txHash)}`);
    setTxDetail(res);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-navy-900">Blockchain Transaction Explorer</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Inspect every confirmed Ethereum smart contract transaction across ProductRegistry,
            SupplyChainTracker, and AuthenticationManager.
          </p>
        </div>
        {data?.blockchain && (
          <div className="text-xs font-mono bg-white border border-slate-200 px-3 py-1.5 rounded-md text-slate-700">
            Chain ID: {data.blockchain.chainId || "31337"} · Latest Block: #
            {data.blockchain.blockNumber ?? "—"}
          </div>
        )}
      </div>

      <div className="tc-card p-4 flex flex-col sm:flex-row gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load();
          }}
          className="flex-1 flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search tx hash, wallet address, serial number, or event type..."
              className="tc-input pl-9"
            />
          </div>
          <button type="submit" className="tc-btn-primary text-xs">
            Search
          </button>
        </form>

        <select
          value={contract}
          onChange={(e) => setContract(e.target.value)}
          className="tc-input sm:w-56"
        >
          <option value="">All Smart Contracts</option>
          <option value="ProductRegistry">ProductRegistry</option>
          <option value="SupplyChainTracker">SupplyChainTracker</option>
          <option value="AuthenticationManager">AuthenticationManager</option>
        </select>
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
                  <th className="px-4 py-3">Sender Wallet</th>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.transactions?.map((tx: any) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3"><CopyText value={tx.tx_hash} /></td>
                    <td className="px-4 py-3 font-mono tabular-nums text-navy-900">
                      #{tx.block_number}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                      {tx.contract_name}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-navy-900">{tx.event_type}</div>
                      {tx.serial_number && (
                        <div className="font-mono text-[11px] text-slate-500">
                          {tx.serial_number}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3"><CopyText value={tx.from_wallet} /></td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {formatDateTime(tx.tx_timestamp)}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={tx.status} /></td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => inspectTx(tx.tx_hash)}
                        className="tc-btn-secondary py-1 px-2.5 text-[11px]"
                      >
                        Inspect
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
        open={Boolean(txDetail)}
        onClose={() => setTxDetail(null)}
        title="Blockchain Transaction Record"
        subtitle={txDetail?.transaction?.event_type}
      >
        {txDetail && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded bg-slate-50 border border-slate-200">
              <div className="sm:col-span-2">
                <div className="text-slate-500 mb-1">Transaction Hash</div>
                <CopyText value={txDetail.transaction.tx_hash} truncate={false} />
              </div>
              <div>
                <div className="text-slate-500">Block Number</div>
                <div className="font-mono font-semibold text-navy-900 mt-0.5">
                  #{txDetail.transaction.block_number}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Status</div>
                <div className="mt-0.5"><StatusBadge status={txDetail.transaction.status} /></div>
              </div>
              <div>
                <div className="text-slate-500">Contract</div>
                <div className="font-mono text-slate-800 mt-0.5">
                  {txDetail.transaction.contract_name}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Gas Used</div>
                <div className="font-mono text-slate-800 mt-0.5">
                  {txDetail.transaction.gas_used}
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-slate-500 mb-1">Contract Address</div>
                <CopyText value={txDetail.transaction.contract_address} truncate={false} />
              </div>
              <div className="sm:col-span-2">
                <div className="text-slate-500 mb-1">Sender Wallet</div>
                <CopyText value={txDetail.transaction.from_wallet} truncate={false} />
              </div>
            </div>

            {txDetail.onChainReceipt && (
              <div className="p-3.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <Blocks className="w-3.5 h-3.5" />
                  Live RPC Receipt Confirmed ({txDetail.onChainReceipt.status})
                </div>
                <div className="font-mono text-[11px] break-all">
                  Block Hash: {txDetail.onChainReceipt.blockHash} · Logs:{" "}
                  {txDetail.onChainReceipt.logsCount}
                </div>
              </div>
            )}

            <div>
              <div className="tc-label">Event Payload Summary</div>
              <pre className="p-3 rounded bg-navy-950 text-slate-200 font-mono text-[11px] overflow-x-auto">
                {JSON.stringify(txDetail.transaction.payload_summary, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

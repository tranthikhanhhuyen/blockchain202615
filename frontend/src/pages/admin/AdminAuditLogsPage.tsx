import React, { useEffect, useState } from "react";
import { Download, Search } from "lucide-react";
import { apiRequest, downloadCsvReport } from "../../lib/api";
import { LoadingState, formatDateTime } from "../../components/ui/Primitives";

export function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (role) qs.set("role", role);
      const res = await apiRequest(`/admin/audit-logs?${qs.toString()}`);
      setLogs(res.logs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [role]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-navy-900">Immutable Audit Logs</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Complete system record of administrator decisions, manufacturer registrations,
            revocations, and consumer counterfeit reports.
          </p>
        </div>
        <button
          type="button"
          onClick={() => downloadCsvReport("audit_logs")}
          className="tc-btn-secondary text-xs"
        >
          <Download className="w-3.5 h-3.5" />
          Export Audit Logs CSV
        </button>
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
              placeholder="Search action, actor email, entity, or summary..."
              className="tc-input pl-9"
            />
          </div>
          <button type="submit" className="tc-btn-primary text-xs">
            Filter
          </button>
        </form>
        <select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="tc-input sm:w-44"
        >
          <option value="">All Roles</option>
          <option value="ADMIN">ADMIN</option>
          <option value="MANUFACTURER">MANUFACTURER</option>
          <option value="CONSUMER">CONSUMER</option>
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
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {formatDateTime(l.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-navy-900">{l.actor_email || "Public"}</div>
                      <div className="font-mono text-[10px] text-slate-500">{l.actor_role}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] font-semibold text-navy-800">
                      {l.action}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                      {l.entity_type}
                    </td>
                    <td className="px-4 py-3 text-slate-700 max-w-lg">{l.summary}</td>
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

import React, { useEffect, useState } from "react";
import { QrCode, AlertTriangle } from "lucide-react";
import { apiRequest } from "../../lib/api";
import {
  StatusBadge,
  Modal,
  LoadingState,
  formatDateTime
} from "../../components/ui/Primitives";
import { QRLabelPreview } from "../../components/qr/QRLabelPreview";

export function MfgQRManagementPage() {
  const [qrCodes, setQrCodes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any>(null);

  useEffect(() => {
    apiRequest("/manufacturer/qr-codes")
      .then((res) => setQrCodes(res.qrCodes))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900">QR Code &amp; Seal Management</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Every physical product has its own unique cryptographic QR code. Preview, download PNG
          seals, print labels, and monitor duplicate scan alerts.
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
                  <th className="px-4 py-3">QR Seal</th>
                  <th className="px-4 py-3">Serial / Product</th>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Scan History</th>
                  <th className="px-4 py-3">Duplicate Alerts</th>
                  <th className="px-4 py-3 text-right">Label</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {qrCodes.map((q) => (
                  <tr key={q.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5">
                      <img
                        src={q.qr_image_data_url}
                        alt={q.serial_number}
                        className="w-11 h-11 rounded border border-slate-200 p-0.5 bg-white"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-mono font-semibold text-navy-900">{q.serial_number}</div>
                      <div className="text-[11px] text-slate-500">{q.product_name}</div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">{q.batch_number}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={q.serial_status} /></td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-navy-900 tabular-nums">
                        {q.scan_count} scan(s)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Last: {formatDateTime(q.last_scanned_at)}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {q.duplicate_alert_count > 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {q.duplicate_alert_count} Open Alert(s)
                        </span>
                      ) : (
                        <span className="text-slate-400">None</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelected(q)}
                        className="tc-btn-secondary py-1 px-2.5 text-[11px]"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        Preview / Print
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
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Printable QR Label — ${selected?.serial_number || ""}`}
      >
        {selected && <QRLabelPreview item={selected} />}
      </Modal>
    </div>
  );
}

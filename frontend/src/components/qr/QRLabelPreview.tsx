import React from "react";
import { Download, Printer } from "lucide-react";
import { formatDateOnly } from "../ui/Primitives";

export interface QrLabelData {
  serial_number: string;
  unique_product_id: string;
  brand: string;
  product_name: string;
  batch_number: string;
  manufacturing_date: string;
  expiry_date: string;
  company_name?: string;
  qr_image_data_url: string;
  verification_url: string;
  product_hash?: string;
}

export function QRLabelPreview({ item }: { item: QrLabelData }) {
  const handleDownload = () => {
    const a = document.createElement("a");
    a.href = item.qr_image_data_url;
    a.download = `TRUSTCHAIN-QR-${item.serial_number}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      <div className="border-2 border-navy-900 rounded-md p-5 bg-white max-w-md mx-auto">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 mb-3">
          <div className="flex items-center gap-2">
            <img
              src="/bclogo-mark.png"
              alt="TRUSTCHAIN Logo"
              className="w-5 h-5 object-contain"
            />
            <span className="text-xs font-bold tracking-widest uppercase text-navy-900">
              TRUSTCHAIN AUTHENTICITY SEAL
            </span>
          </div>
          <span className="text-[10px] font-mono text-slate-500">{item.unique_product_id}</span>
        </div>

        <div className="flex items-center gap-4">
          <img
            src={item.qr_image_data_url}
            alt={`QR Code for ${item.serial_number}`}
            className="w-32 h-32 border border-slate-200 rounded p-1 shrink-0"
          />
          <div className="text-xs space-y-1.5 min-w-0">
            <div className="font-semibold text-navy-900 text-sm leading-tight">
              {item.brand} — {item.product_name}
            </div>
            <div className="text-slate-600">
              <span className="font-medium text-slate-500">Serial:</span>{" "}
              <span className="font-mono font-semibold text-navy-900">{item.serial_number}</span>
            </div>
            <div className="text-slate-600">
              <span className="font-medium text-slate-500">Batch:</span>{" "}
              <span className="font-mono">{item.batch_number}</span>
            </div>
            <div className="text-slate-600">
              <span className="font-medium text-slate-500">MFG / EXP:</span>{" "}
              {formatDateOnly(item.manufacturing_date)} / {formatDateOnly(item.expiry_date)}
            </div>
            {item.company_name && (
              <div className="text-[11px] text-slate-500 truncate">{item.company_name}</div>
            )}
          </div>
        </div>

        {item.product_hash && (
          <div className="mt-3 pt-2 border-t border-slate-100 text-[10px] font-mono text-slate-500 truncate">
            KECCAK-256: {item.product_hash}
          </div>
        )}
      </div>

      <div className="flex items-center justify-center gap-3 no-print">
        <button type="button" onClick={handleDownload} className="tc-btn-primary">
          <Download className="w-4 h-4" />
          Download QR PNG
        </button>
        <button type="button" onClick={handlePrint} className="tc-btn-secondary">
          <Printer className="w-4 h-4" />
          Print Label
        </button>
      </div>
    </div>
  );
}

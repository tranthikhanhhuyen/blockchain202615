import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, Loader2, X } from "lucide-react";

export function StatusBadge({ status }: { status?: string | null }) {
  const s = (status || "UNKNOWN").toUpperCase();
  const styles: Record<string, string> = {
    VERIFIED: "bg-emerald-50 text-emerald-800 border-emerald-200",
    ACTIVE: "bg-emerald-50 text-emerald-800 border-emerald-200",
    APPROVED: "bg-emerald-50 text-emerald-800 border-emerald-200",
    CONFIRMED: "bg-emerald-50 text-emerald-800 border-emerald-200",
    RESOLVED: "bg-emerald-50 text-emerald-800 border-emerald-200",
    EXECUTED: "bg-emerald-50 text-emerald-800 border-emerald-200",

    SUSPICIOUS: "bg-amber-50 text-amber-800 border-amber-200",
    PENDING: "bg-amber-50 text-amber-800 border-amber-200",
    PENDING_REGISTRATION: "bg-amber-50 text-amber-800 border-amber-200",
    INVESTIGATING: "bg-amber-50 text-amber-800 border-amber-200",
    REQUESTED: "bg-amber-50 text-amber-800 border-amber-200",
    UNDER_REVIEW: "bg-amber-50 text-amber-800 border-amber-200",

    REVOKED: "bg-red-50 text-red-800 border-red-200",
    RECALLED: "bg-red-50 text-red-800 border-red-200",
    REJECTED: "bg-red-50 text-red-800 border-red-200",
    SUSPENDED: "bg-red-50 text-red-800 border-red-200",
    CONFIRMED_COUNTERFEIT: "bg-red-50 text-red-800 border-red-200",
    FAILED: "bg-red-50 text-red-800 border-red-200",
    OPEN: "bg-red-50 text-red-800 border-red-200",

    EXPIRED: "bg-slate-100 text-slate-700 border-slate-300",
    NOT_FOUND: "bg-slate-100 text-slate-700 border-slate-300",
    UNAVAILABLE: "bg-slate-100 text-slate-700 border-slate-300",
    FALSE_POSITIVE: "bg-slate-100 text-slate-600 border-slate-200",
    DISMISSED: "bg-slate-100 text-slate-600 border-slate-200",
    SUBMITTED: "bg-blue-50 text-blue-800 border-blue-200",
    LINKED_TO_ALERT: "bg-blue-50 text-blue-800 border-blue-200"
  };

  const cls = styles[s] || "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase border rounded ${cls}`}
    >
      {s.replace(/_/g, " ")}
    </span>
  );
}

export function RiskBadge({ level }: { level?: string | null }) {
  const l = (level || "LOW").toUpperCase();
  const styles: Record<string, string> = {
    LOW: "bg-slate-100 text-slate-700 border-slate-200",
    MEDIUM: "bg-amber-50 text-amber-800 border-amber-200",
    HIGH: "bg-orange-50 text-orange-800 border-orange-200",
    CRITICAL: "bg-red-50 text-red-800 border-red-300"
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase border rounded ${
        styles[l] || styles.LOW
      }`}
    >
      {l}
    </span>
  );
}

export function StatCard({
  label,
  value,
  sublabel,
  accent = "default"
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: "default" | "success" | "warning" | "danger";
}) {
  const accentColors = {
    default: "text-navy-900",
    success: "text-emerald-700",
    warning: "text-amber-700",
    danger: "text-red-700"
  };
  return (
    <div className="tc-card p-4">
      <div className="text-xs font-medium text-slate-500 uppercase tracking-wider">{label}</div>
      <div className={`mt-1.5 text-2xl font-semibold tabular-nums ${accentColors[accent]}`}>
        {value}
      </div>
      {sublabel && <div className="mt-1 text-xs text-slate-500">{sublabel}</div>}
    </div>
  );
}

export function CopyText({
  value,
  truncate = true
}: {
  value?: string | null;
  truncate?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  if (!value) return <span className="text-slate-400 text-xs">—</span>;

  const display =
    truncate && value.length > 18 ? `${value.slice(0, 10)}…${value.slice(-6)}` : value;

  const copy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <button
      type="button"
      onClick={copy}
      title={value}
      className={`inline-flex items-center gap-1.5 font-mono text-xs text-slate-700 hover:text-navy-900 bg-slate-50 border border-slate-200 px-2 py-1 rounded max-w-full text-left ${
        truncate ? "" : "w-full justify-between"
      }`}
    >
      <span className={truncate ? "truncate" : "break-all min-w-0"}>{display}</span>
      {copied ? (
        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
      ) : (
        <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      )}
    </button>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = "max-w-2xl"
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className={`p-0 bg-transparent backdrop:bg-navy-950/50 w-full ${maxWidth} rounded-lg overflow-visible`}
    >
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
        <div className="flex items-start justify-between px-5 py-4 border-b border-slate-200 bg-slate-50/70">
          <div>
            <h3 className="text-base font-semibold text-navy-900">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 rounded"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 max-h-[80vh] overflow-y-auto">{children}</div>
      </div>
    </dialog>
  );
}

export function LoadingState({ message = "Loading records..." }: { message?: string }) {
  return (
    <div className="flex items-center justify-center py-12 text-slate-500 text-sm gap-2">
      <Loader2 className="w-4 h-4 animate-spin text-navy-700" />
      <span>{message}</span>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="text-center py-12 px-4 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function formatDateTime(val?: string | null) {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString("en-GB", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function formatDateOnly(val?: string | null) {
  if (!val) return "—";
  return String(val).slice(0, 10);
}

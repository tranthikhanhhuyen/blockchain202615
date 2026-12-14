import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  QrCode,
  Search,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Clock,
  HelpCircle,
  CheckCircle2,
  XCircle,
  MapPin,
  Flag,
  Info,
  AlertTriangle,
  Loader2,
  Blocks
} from "lucide-react";
import { apiRequest } from "../../lib/api";
import { CopyText, StatusBadge, RiskBadge, formatDateOnly, formatDateTime } from "../../components/ui/Primitives";
import { QRScannerModal } from "../../components/qr/QRScannerModal";

const LOCATION_PRESETS = [
  { label: "Default (Local Consumer Browser)", city: "Paris", country: "France", countryCode: "FR", latitude: 48.8566, longitude: 2.3522 },
  { label: "Simulate Remote Scan: Ho Chi Minh City, Vietnam", city: "Ho Chi Minh City", country: "Vietnam", countryCode: "VN", latitude: 10.8231, longitude: 106.6297 },
  { label: "Simulate Remote Scan: New York, USA", city: "New York", country: "USA", countryCode: "US", latitude: 40.7128, longitude: -74.006 },
  { label: "Simulate Remote Scan: Tokyo, Japan", city: "Tokyo", country: "Japan", countryCode: "JP", latitude: 35.6762, longitude: 139.6503 },
  { label: "Simulate Remote Scan: London, UK", city: "London", country: "United Kingdom", countryCode: "GB", latitude: 51.5072, longitude: -0.1276 }
];

export function VerifyProductPage() {
  const [searchParams] = useSearchParams();
  const [input, setInput] = useState("");
  const [method, setMethod] = useState<"QR_SCAN" | "MANUAL_SERIAL" | "PRODUCT_ID">("MANUAL_SERIAL");
  const [selectedLocIdx, setSelectedLocIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const runVerification = async (
    value: string,
    verifyMethod: "QR_SCAN" | "MANUAL_SERIAL" | "PRODUCT_ID",
    locIdx = selectedLocIdx
  ) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const loc = LOCATION_PRESETS[locIdx] || LOCATION_PRESETS[0];
      const data = await apiRequest("/public/verify", {
        method: "POST",
        body: JSON.stringify({
          input: trimmed,
          method: verifyMethod,
          location: {
            city: loc.city,
            country: loc.country,
            countryCode: loc.countryCode,
            latitude: loc.latitude,
            longitude: loc.longitude,
            source: locIdx === 0 ? "INDICATIVE_CLIENT" : "SIMULATED_REMOTE_SCAN"
          }
        })
      });
      setResult(data);
    } catch (err: any) {
      setError(err?.message || "Verification service error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const qrParam = searchParams.get("qr");
    const serialParam = searchParams.get("serial");
    const pidParam = searchParams.get("pid");
    const sigParam = searchParams.get("sig");

    if (qrParam) {
      setInput(qrParam);
      setMethod("QR_SCAN");
      runVerification(qrParam, "QR_SCAN");
    } else if (serialParam && sigParam) {
      const fullUrl = window.location.href;
      setInput(serialParam);
      setMethod("QR_SCAN");
      runVerification(fullUrl, "QR_SCAN");
    } else if (serialParam) {
      setInput(serialParam);
      setMethod("MANUAL_SERIAL");
      runVerification(serialParam, "MANUAL_SERIAL");
    } else if (pidParam) {
      setInput(pidParam);
      setMethod("PRODUCT_ID");
      runVerification(pidParam, "PRODUCT_ID");
    }
  }, [searchParams]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runVerification(input, method);
  };

  const bannerConfig: Record<
    string,
    { bg: string; border: string; text: string; icon: React.ReactNode }
  > = {
    VERIFIED: {
      bg: "bg-emerald-50",
      border: "border-emerald-300",
      text: "text-emerald-900",
      icon: <ShieldCheck className="w-8 h-8 text-emerald-700 shrink-0" />
    },
    SUSPICIOUS: {
      bg: "bg-amber-50",
      border: "border-amber-300",
      text: "text-amber-900",
      icon: <ShieldAlert className="w-8 h-8 text-amber-700 shrink-0" />
    },
    REVOKED: {
      bg: "bg-red-50",
      border: "border-red-300",
      text: "text-red-900",
      icon: <ShieldX className="w-8 h-8 text-red-700 shrink-0" />
    },
    EXPIRED: {
      bg: "bg-slate-100",
      border: "border-slate-300",
      text: "text-slate-900",
      icon: <Clock className="w-8 h-8 text-slate-700 shrink-0" />
    },
    NOT_FOUND: {
      bg: "bg-slate-100",
      border: "border-slate-300",
      text: "text-slate-900",
      icon: <HelpCircle className="w-8 h-8 text-slate-600 shrink-0" />
    },
    UNAVAILABLE: {
      bg: "bg-red-50",
      border: "border-red-200",
      text: "text-red-900",
      icon: <AlertTriangle className="w-8 h-8 text-red-700 shrink-0" />
    }
  };

  const cfg = result ? bannerConfig[result.status] || bannerConfig.NOT_FOUND : null;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Consumer Product Verification</h1>
          <p className="text-sm text-slate-600 mt-1">
            Scan a unique TRUSTCHAIN QR seal or enter a product Serial Number / Product ID to
            validate its blockchain identity, cryptographic hash, and supply chain provenance.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          className="tc-btn-primary shrink-0"
        >
          <QrCode className="w-4 h-4" />
          Scan QR with Camera / Image
        </button>
      </div>

      {/* Verification Input Card */}
      <div className="tc-card p-5 space-y-4">
        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5">
            <label className="tc-label">Serial Number, Product ID, or QR Payload</label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="e.g. TC-LUM-2026-0001 or PID-LUM-0001"
                className="tc-input pl-9"
                required
              />
            </div>
          </div>

          <div className="lg:col-span-2">
            <label className="tc-label">Method</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as any)}
              className="tc-input"
            >
              <option value="MANUAL_SERIAL">Serial Number</option>
              <option value="PRODUCT_ID">Product ID</option>
              <option value="QR_SCAN">QR Payload</option>
            </select>
          </div>

          <div className="lg:col-span-3">
            <label className="tc-label">Indicative Scan Location</label>
            <select
              value={selectedLocIdx}
              onChange={(e) => setSelectedLocIdx(Number(e.target.value))}
              className="tc-input"
            >
              {LOCATION_PRESETS.map((loc, idx) => (
                <option key={loc.label} value={idx}>
                  {loc.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 flex items-end">
            <button type="submit" disabled={loading} className="tc-btn-primary w-full py-2">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              {loading ? "Verifying..." : "Verify"}
            </button>
          </div>
        </form>

        {/* Quick demo test buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
          <span className="text-slate-500 font-medium">Quick Test Serials:</span>
          {[
            { code: "TC-LUM-2026-0001", label: "Verified" },
            { code: "TC-LUM-2026-S019", label: "Suspicious" },
            { code: "TC-LUM-2026-R022", label: "Revoked" },
            { code: "TC-SOR-2024-E024", label: "Expired" },
            { code: "TC-FAKE-999999", label: "Not Found" }
          ].map((s) => (
            <button
              key={s.code}
              type="button"
              onClick={() => {
                setInput(s.code);
                setMethod("MANUAL_SERIAL");
                runVerification(s.code, "MANUAL_SERIAL");
              }}
              className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-mono text-[11px]"
            >
              {s.code} <span className="font-sans text-slate-500">({s.label})</span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Verification Result */}
      {result && cfg && (
        <div className="space-y-6">
          {/* Status Banner */}
          <div className={`rounded-lg border-2 p-6 ${cfg.bg} ${cfg.border}`}>
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                {cfg.icon}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <StatusBadge status={result.status} />
                    <span className="text-xs font-mono text-slate-600">
                      Verification ID: {result.verificationId.slice(0, 12)}
                    </span>
                  </div>
                  <h2 className={`text-xl font-bold ${cfg.text}`}>{result.statusTitle}</h2>
                  <p className="text-sm text-slate-800 max-w-3xl">{result.explanation}</p>
                  {result.reasons?.length > 1 && (
                    <ul className="mt-2 space-y-1 text-xs text-slate-700 list-disc pl-4">
                      {result.reasons.slice(1).map((r: string, i: number) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 shrink-0">
                {result.product && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx = selectedLocIdx === 1 ? 2 : 1;
                      setSelectedLocIdx(nextIdx);
                      runVerification(result.product.serialNumber, "QR_SCAN", nextIdx);
                    }}
                    className="tc-btn-secondary text-xs bg-white"
                    title="Simulate a copied QR label scanned from another continent"
                  >
                    <MapPin className="w-3.5 h-3.5 text-amber-700" />
                    Simulate Remote Cloned QR Scan
                  </button>
                )}
                <Link
                  to={`/report${
                    result.product
                      ? `?serial=${encodeURIComponent(result.product.serialNumber)}`
                      : input
                      ? `?serial=${encodeURIComponent(input)}`
                      : ""
                  }`}
                  className="tc-btn-secondary text-xs bg-white"
                >
                  <Flag className="w-3.5 h-3.5 text-red-700" />
                  Report Counterfeit
                </Link>
              </div>
            </div>
          </div>

          {/* Detected Anomalies (if any) */}
          {result.anomalies?.length > 0 && (
            <div className="tc-card p-5 border-amber-200 bg-amber-50/40 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-amber-900">
                  Counterfeit Detection Alerts Triggered ({result.anomalies.length})
                </h3>
                <span className="text-xs font-mono font-semibold text-amber-900">
                  Risk Score: {result.riskScore}/100
                </span>
              </div>
              <div className="space-y-2.5">
                {result.anomalies.map((a: any, idx: number) => (
                  <div
                    key={idx}
                    className="p-3 bg-white border border-amber-200 rounded-md flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <RiskBadge level={a.riskLevel} />
                        <span className="font-mono text-xs font-semibold text-slate-800">
                          {a.ruleCode}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700">{a.reason}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 9-Point Cryptographic & Policy Verification Matrix */}
          <div className="tc-card p-5">
            <h3 className="text-sm font-semibold text-navy-900 mb-3">
              Authentication Engine Checks
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              {[
                { key: "qrPayloadValid", label: "QR Payload & Checksum Format" },
                { key: "databaseRecordFound", label: "Registry Database Record" },
                { key: "blockchainRegistered", label: "On-Chain ProductRegistry Record" },
                { key: "cryptographicHashValid", label: "Keccak-256 Integrity Hash Match" },
                { key: "manufacturerAuthorized", label: "Authorized Manufacturer Wallet" },
                { key: "notRevoked", label: "Not Revoked / Not Recalled" },
                { key: "notExpired", label: "Within Valid Expiration Date" },
                { key: "supplyChainConsistent", label: "Supply Chain Custody Continuity" },
                { key: "noSuspiciousAnomalies", label: "Scan Anomaly & Fraud Screening" }
              ].map((chk) => {
                const pass = Boolean(result.checks?.[chk.key]);
                return (
                  <div
                    key={chk.key}
                    className={`flex items-center justify-between px-3 py-2 rounded border ${
                      pass
                        ? "bg-emerald-50/50 border-emerald-200 text-emerald-900"
                        : "bg-red-50/50 border-red-200 text-red-900"
                    }`}
                  >
                    <span className="font-medium">{chk.label}</span>
                    {pass ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Product Details + Blockchain Proof */}
          {result.product && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 tc-card p-6 space-y-5">
                <div className="flex flex-col sm:flex-row gap-5">
                  <img
                    src={result.product.imageUrl || "/uploads/default-serum.jpg"}
                    alt={result.product.name}
                    className="w-44 h-44 object-cover rounded-lg border border-slate-200/90 shadow-sm bg-slate-50 shrink-0"
                  />
                  <div className="space-y-1.5 min-w-0">
                    <div className="text-xs font-semibold uppercase tracking-wider text-trust-blue">
                      {result.product.brand} · {result.product.category}
                    </div>
                    <h3 className="text-lg font-bold text-navy-900">{result.product.name}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {result.product.description}
                    </p>
                    <div className="pt-1 flex flex-wrap gap-2">
                      <StatusBadge status={result.product.status} />
                      {result.product.volumeMl && (
                        <span className="px-2 py-0.5 text-[11px] bg-slate-100 text-slate-700 rounded border border-slate-200">
                          {result.product.volumeMl}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200 text-xs">
                  <div>
                    <div className="text-slate-500">Serial Number</div>
                    <div className="font-mono font-semibold text-navy-900 mt-0.5">
                      {result.product.serialNumber}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Unique Product ID</div>
                    <div className="font-mono font-medium text-slate-800 mt-0.5">
                      {result.product.uniqueProductId}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Batch Number</div>
                    <div className="font-mono font-medium text-slate-800 mt-0.5">
                      {result.product.batchNumber}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Manufacturer</div>
                    <div className="font-medium text-slate-800 mt-0.5">
                      {result.product.manufacturer.companyName}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Country of Origin</div>
                    <div className="font-medium text-slate-800 mt-0.5">
                      {result.product.countryOfOrigin}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Model / SKU</div>
                    <div className="font-mono text-slate-800 mt-0.5">
                      {result.product.sku} ({result.product.model})
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Manufacturing Date</div>
                    <div className="font-medium text-slate-800 mt-0.5">
                      {formatDateOnly(result.product.manufacturingDate)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Expiration Date</div>
                    <div className="font-medium text-slate-800 mt-0.5">
                      {formatDateOnly(result.product.expiryDate)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Registered On-Chain</div>
                    <div className="font-medium text-slate-800 mt-0.5">
                      {formatDateTime(result.product.registrationDate)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Cryptographic Blockchain Proof */}
              <div className="lg:col-span-5 tc-card p-6 space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                  <Blocks className="w-4 h-4 text-navy-900" />
                  <h3 className="text-sm font-semibold text-navy-900">
                    Blockchain Integrity Proof
                  </h3>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <div className="text-slate-500 mb-1">On-Chain Stored Hash (Keccak-256)</div>
                    <CopyText value={result.blockchainProof?.storedHash} />
                  </div>
                  <div>
                    <div className="text-slate-500 mb-1">Recalculated Product Hash</div>
                    <CopyText value={result.blockchainProof?.recalculatedHash} />
                  </div>
                  <div>
                    <div className="text-slate-500 mb-1">Registration Transaction Hash</div>
                    <CopyText value={result.blockchainProof?.registrationTxHash} />
                  </div>
                  {result.blockchainProof?.verificationTxHash && (
                    <div>
                      <div className="text-slate-500 mb-1">Verification Event Tx Hash</div>
                      <CopyText value={result.blockchainProof.verificationTxHash} />
                    </div>
                  )}
                  <div>
                    <div className="text-slate-500 mb-1">Authorized Manufacturer Wallet</div>
                    <CopyText value={result.blockchainProof?.manufacturerWallet} />
                  </div>
                  {result.scanStats && (
                    <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-3">
                      <div>
                        <div className="text-slate-500">Total Consumer Scans</div>
                        <div className="font-semibold text-navy-900 tabular-nums mt-0.5">
                          {result.scanStats.totalScans}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">First Recorded Scan</div>
                        <div className="font-medium text-slate-700 mt-0.5">
                          {formatDateTime(result.scanStats.firstScannedAt)}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Product Journey Timeline */}
          {result.product && (
            <div className="tc-card p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-navy-900">
                    Verified Product Supply Chain Journey
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Manufacturer → Distributor → Retailer → Consumer
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500">
                  {result.journey?.length || 0} Custody Event(s)
                </span>
              </div>

              {result.journey?.length > 0 ? (
                <ol className="relative border-l-2 border-slate-200 ml-3 space-y-5">
                  {result.journey.map((ev: any) => (
                    <li key={ev.id} className="ml-6 relative">
                      <span className="w-3 h-3 rounded-full bg-navy-900 ring-4 ring-white absolute -left-[31px] top-1" />
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <div className="text-sm font-semibold text-navy-900">
                          {ev.eventType.replace(/_/g, " ")}
                        </div>
                        <div className="text-xs text-slate-500">
                          {formatDateTime(ev.eventTimestamp)}
                        </div>
                      </div>
                      <div className="text-xs text-slate-700 mt-1">
                        <span className="font-medium">{ev.actorOrganization}</span> ({ev.actorRole})
                        {" · "}
                        <span>{ev.location}</span>
                      </div>
                      {ev.notes && <p className="text-xs text-slate-500 mt-1">{ev.notes}</p>}
                      {ev.blockchainTxHash && (
                        <div className="mt-1.5 flex items-center gap-2 text-[11px]">
                          <span className="text-slate-500">Tx:</span>
                          <CopyText value={ev.blockchainTxHash} />
                          {ev.blockchainBlockNumber && (
                            <span className="font-mono text-slate-500">
                              Block #{ev.blockchainBlockNumber}
                            </span>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                  <li className="ml-6 relative">
                    <span className="w-3 h-3 rounded-full bg-emerald-600 ring-4 ring-white absolute -left-[31px] top-1" />
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <div className="text-sm font-semibold text-emerald-800">
                        CONSUMER VERIFICATION
                      </div>
                      <div className="text-xs text-slate-500">
                        {formatDateTime(result.verifiedAt)}
                      </div>
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Verified via {method.replace(/_/g, " ")} · Indicative location:{" "}
                      {LOCATION_PRESETS[selectedLocIdx]?.city},{" "}
                      {LOCATION_PRESETS[selectedLocIdx]?.country}
                    </div>
                  </li>
                </ol>
              ) : (
                <div className="p-4 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  No supply chain custody events have been recorded for this unit. Missing
                  provenance is flagged as a counterfeit risk indicator.
                </div>
              )}
            </div>
          )}

          {/* Security & Location Accuracy Disclaimers */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600">
            <div className="p-4 bg-white border border-slate-200 rounded-lg flex items-start gap-2.5">
              <Info className="w-4 h-4 text-navy-700 shrink-0 mt-0.5" />
              <p>{result.trustNotice}</p>
            </div>
            <div className="p-4 bg-white border border-slate-200 rounded-lg flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-navy-700 shrink-0 mt-0.5" />
              <p>{result.locationDisclaimer}</p>
            </div>
          </div>
        </div>
      )}

      <QRScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(decoded) => {
          setInput(decoded);
          setMethod("QR_SCAN");
          runVerification(decoded, "QR_SCAN");
        }}
      />
    </div>
  );
}

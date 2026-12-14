import React from "react";
import { ShieldCheck, Lock, Globe, Scale } from "lucide-react";

export function AboutPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-navy-900">About TRUSTCHAIN</h1>
        <p className="text-sm text-slate-600 max-w-3xl leading-relaxed">
          TRUSTCHAIN is an enterprise-grade Blockchain Product Authentication &amp; Anti-Counterfeiting
          Platform built for Academic Topic 11: <strong>Blockchain Technology for Identifying Fake
          Products</strong>, demonstrated across the Cosmetics &amp; Skincare supply chain.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="tc-card p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-navy-900 font-semibold text-sm">
            <ShieldCheck className="w-4 h-4 text-trust-blue" />
            Honest Security Guarantees
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            TRUSTCHAIN never claims that a printed QR code alone proves physical authenticity.
            Counterfeiters can photocopy QR codes onto fake bottles. Instead, TRUSTCHAIN verifies
            cryptographic hash integrity on-chain, enforces manufacturer wallet authorization,
            audits supply chain continuity, and monitors behavioral scan anomalies across regions
            and time windows.
          </p>
        </div>

        <div className="tc-card p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-navy-900 font-semibold text-sm">
            <Lock className="w-4 h-4 text-trust-blue" />
            Privacy-by-Design Architecture
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Only cryptographic product hashes, unit identifiers, authorized manufacturer wallet
            addresses, and supply chain event commitments are written to the Ethereum blockchain.
            User passwords, private keys, and sensitive consumer PII are never stored on-chain.
          </p>
        </div>

        <div className="tc-card p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-navy-900 font-semibold text-sm">
            <Globe className="w-4 h-4 text-trust-blue" />
            Indicative Location Telemetry Disclaimer
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Geographic anomaly detection uses IP/browser geolocation signals strictly as indicative
            risk telemetry. Because GPS or IP signals can be imprecise, VPN-routed, or spoofed,
            geographic alerts trigger administrator review rather than claiming infallible physical
            location proof.
          </p>
        </div>

        <div className="tc-card p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-navy-900 font-semibold text-sm">
            <Scale className="w-4 h-4 text-trust-blue" />
            Three-Role Governance Model
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Platform operations are cleanly separated across three roles: <strong>Admin</strong>{" "}
            (organization approval, ecosystem oversight, fraud investigation, revocation),{" "}
            <strong>Manufacturer</strong> (unit registration, QR generation, supply chain custody,
            recalls), and <strong>Consumer</strong> (public verification, traceability, counterfeit
            reporting).
          </p>
        </div>
      </div>
    </div>
  );
}

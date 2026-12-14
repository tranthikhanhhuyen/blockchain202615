import React from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, Blocks, QrCode, Truck, ShieldAlert, ArrowRight } from "lucide-react";

export function HowItWorksPage() {
  const steps = [
    {
      step: "01",
      title: "Manufacturer KYB & On-Chain Authorization",
      desc: "TRUSTCHAIN Administrators verify business registration records and approve the manufacturer's Ethereum wallet via ProductRegistry.approveManufacturer(). Unapproved accounts cannot register products.",
      icon: ShieldCheck
    },
    {
      step: "02",
      title: "Unit-Level Cryptographic Identity & Hashing",
      desc: "Every physical skincare unit receives a distinct Serial Number, Product ID, and deterministic Keccak-256 hash covering SKU, brand, batch, manufacturing date, and expiration date.",
      icon: Blocks
    },
    {
      step: "03",
      title: "Immutable QR Seal & Supply Chain Custody",
      desc: "After on-chain confirmation, a unique signed QR label is generated per physical unit. Manufacturing, distributor transfer, retailer delivery, and retail release are logged chronologically on SupplyChainTracker.",
      icon: Truck
    },
    {
      step: "04",
      title: "12-Step Consumer Verification & Fraud Detection",
      desc: "When a consumer scans the QR code, TRUSTCHAIN validates the on-chain hash, manufacturer authorization, expiry, revocation status, supply chain continuity, and behavioral scan anomalies.",
      icon: ShieldAlert
    }
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="max-w-3xl space-y-2">
        <h1 className="text-2xl font-bold text-navy-900">How TRUSTCHAIN Authenticates Products</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Understanding why QR codes alone cannot defeat counterfeiters—and how combining Ethereum
          smart contracts, cryptographic hashing, supply chain provenance, and anomaly analytics
          creates trustworthy authentication.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {steps.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.step} className="tc-card p-6 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-trust-blue bg-blue-50 border border-blue-100 px-2 py-0.5 rounded">
                  STAGE {item.step}
                </span>
                <Icon className="w-5 h-5 text-navy-900" />
              </div>
              <h2 className="text-base font-semibold text-navy-900">{item.title}</h2>
              <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
            </div>
          );
        })}
      </div>

      <div className="tc-card p-6 space-y-4">
        <h2 className="text-base font-semibold text-navy-900">
          Five Deterministic Verification States
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="tc-table-head">
              <tr>
                <th className="px-4 py-2.5">State</th>
                <th className="px-4 py-2.5">Cryptographic &amp; Policy Meaning</th>
                <th className="px-4 py-2.5">Consumer Guidance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              <tr>
                <td className="px-4 py-3 font-semibold text-emerald-800">VERIFIED</td>
                <td className="px-4 py-3 text-slate-700">
                  Valid on-chain registration, matching Keccak-256 hash, authorized manufacturer,
                  complete supply chain, not expired or revoked, no anomalies.
                </td>
                <td className="px-4 py-3 text-slate-600">
                  Confirm physical packaging matches the displayed batch and image.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-amber-800">SUSPICIOUS</td>
                <td className="px-4 py-3 text-slate-700">
                  Repeated rapid scans, impossible geographic scan velocity, missing supply chain
                  events, or integrity conflict detected.
                </td>
                <td className="px-4 py-3 text-slate-600">
                  Do not assume authenticity; inspect seller source and submit a counterfeit report.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-red-800">REVOKED</td>
                <td className="px-4 py-3 text-slate-700">
                  Authentication revoked on-chain due to an approved product recall or confirmed
                  counterfeit cloning incident.
                </td>
                <td className="px-4 py-3 text-slate-600">
                  Discontinue use immediately and contact the manufacturer or retailer.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-slate-700">EXPIRED</td>
                <td className="px-4 py-3 text-slate-700">
                  Cryptographic registration is valid, but current date exceeds the batch expiry
                  date recorded on-chain.
                </td>
                <td className="px-4 py-3 text-slate-600">
                  Do not apply expired skincare formulations; report if sold as fresh inventory.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-slate-700">NOT FOUND</td>
                <td className="px-4 py-3 text-slate-700">
                  Identifier does not exist in TRUSTCHAIN or the ProductRegistry smart contract.
                </td>
                <td className="px-4 py-3 text-slate-600">
                  High likelihood of fabricated label or non-participating seller.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link to="/verify" className="tc-btn-primary">
          <QrCode className="w-4 h-4" />
          Try Product Verification
        </Link>
        <Link to="/traceability" className="tc-btn-secondary">
          Explore Supply Chain Traceability
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}

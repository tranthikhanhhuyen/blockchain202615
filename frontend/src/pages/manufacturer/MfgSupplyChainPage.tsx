import React, { useEffect, useState } from "react";
import { Truck, Loader2, Wallet, Cpu, CheckCircle2 } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { recordSupplyChainViaMetaMask } from "../../lib/contracts";
import { useWallet } from "../../context/WalletContext";
import { CopyText, LoadingState, formatDateTime } from "../../components/ui/Primitives";

const EVENT_PRESETS = [
  { type: "MANUFACTURED", role: "Manufacturer", label: "Manufacturing Completed & QC Sealed" },
  { type: "PACKAGED", role: "Manufacturer", label: "Serialized Packaging Completed" },
  { type: "TRANSFERRED_TO_DISTRIBUTOR", role: "Distributor", label: "Transferred to Distributor" },
  { type: "RECEIVED_BY_DISTRIBUTOR", role: "Distributor", label: "Received by Distributor" },
  { type: "TRANSFERRED_TO_RETAILER", role: "Retailer", label: "Transferred to Retailer" },
  { type: "RECEIVED_BY_RETAILER", role: "Retailer", label: "Delivery Confirmed by Retailer" },
  { type: "AVAILABLE_FOR_SALE", role: "Retailer", label: "Available for Consumer Sale" }
];

export function MfgSupplyChainPage() {
  const { connectedAddress, connect } = useWallet();
  const [serials, setSerials] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [selectedSerialId, setSelectedSerialId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    eventType: "MANUFACTURED",
    actorOrganization: "",
    actorRole: "Manufacturer",
    location: "",
    notes: ""
  });

  const load = async (serialId?: string) => {
    setLoading(true);
    try {
      const sRes = await apiRequest("/manufacturer/serials");
      const registered = sRes.serials.filter((s: any) => s.registered_on_chain);
      setSerials(registered);
      const targetId = serialId ?? (selectedSerialId || registered[0]?.id || "");
      setSelectedSerialId(targetId);
      const eRes = await apiRequest(
        `/manufacturer/supply-chain${targetId ? `?serialId=${targetId}` : ""}`
      );
      setEvents(eRes.events);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSelectSerial = async (id: string) => {
    setSelectedSerialId(id);
    const eRes = await apiRequest(`/manufacturer/supply-chain${id ? `?serialId=${id}` : ""}`);
    setEvents(eRes.events);
  };

  const selectedSerial = serials.find((s) => s.id === selectedSerialId);

  const submitEvent = async (mode: "metamask" | "local_signer") => {
    if (!selectedSerial) return;
    if (!form.actorOrganization.trim() || !form.location.trim()) {
      setError("Organization and location are required.");
      return;
    }
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      let txHash: string | undefined;
      if (mode === "metamask") {
        const addr = connectedAddress || (await connect());
        if (!addr) throw new Error("MetaMask connection cancelled.");
        const receipt = await recordSupplyChainViaMetaMask({
          serialNumber: selectedSerial.serial_number,
          eventType: form.eventType,
          actorOrganization: form.actorOrganization,
          location: form.location,
          notes: form.notes
        });
        txHash = receipt.txHash;
      }

      const created = await apiRequest(`/manufacturer/serials/${selectedSerial.id}/supply-chain`, {
        method: "POST",
        body: JSON.stringify({
          ...form,
          mode,
          txHash
        })
      });

      setFeedback(
        `Recorded ${form.eventType.replace(/_/g, " ")} on SupplyChainTracker.sol (Tx: ${created.blockchain_tx_hash})`
      );
      setForm((f) => ({ ...f, notes: "" }));
      await handleSelectSerial(selectedSerial.id);
    } catch (err: any) {
      setError(err?.shortMessage || err?.message || "Failed to record supply chain event");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900">Supply Chain Custody Tracking</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Record manufacturing completion, distributor transfers, retail delivery confirmations, and
          availability for sale on <span className="font-mono">SupplyChainTracker.sol</span>.
        </p>
      </div>

      {feedback && (
        <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="break-all">{feedback}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-900">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Record Event Form */}
        <div className="lg:col-span-5 tc-card p-5 space-y-4">
          <h2 className="text-sm font-semibold text-navy-900 border-b border-slate-200 pb-2.5 flex items-center gap-2">
            <Truck className="w-4 h-4" />
            Record Custody Milestone
          </h2>

          <div className="space-y-3 text-xs">
            <div>
              <label className="tc-label">On-Chain Product Serial *</label>
              <select
                value={selectedSerialId}
                onChange={(e) => handleSelectSerial(e.target.value)}
                className="tc-input font-mono"
              >
                {serials.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.serial_number} — {s.product_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="tc-label">Custody Stage *</label>
              <select
                value={form.eventType}
                onChange={(e) => {
                  const preset = EVENT_PRESETS.find((p) => p.type === e.target.value);
                  setForm({
                    ...form,
                    eventType: e.target.value,
                    actorRole: preset?.role || "Distributor"
                  });
                }}
                className="tc-input"
              >
                {EVENT_PRESETS.map((p) => (
                  <option key={p.type} value={p.type}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="tc-label">Responsible Entity *</label>
                <input
                  type="text"
                  required
                  value={form.actorOrganization}
                  onChange={(e) => setForm({ ...form, actorOrganization: e.target.value })}
                  placeholder="e.g. EuroCosmetics Logistics"
                  className="tc-input"
                />
              </div>
              <div>
                <label className="tc-label">Entity Role</label>
                <input
                  type="text"
                  value={form.actorRole}
                  onChange={(e) => setForm({ ...form, actorRole: e.target.value })}
                  className="tc-input"
                />
              </div>
            </div>

            <div>
              <label className="tc-label">Facility / City Location *</label>
              <input
                type="text"
                required
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="e.g. Paris, France"
                className="tc-input"
              />
            </div>

            <div>
              <label className="tc-label">Handover / QC Notes</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Pallet seal ID, temperature log, or delivery verification notes..."
                className="tc-input"
              />
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={busy || !selectedSerial}
                onClick={() => submitEvent("metamask")}
                className="tc-btn-primary w-full"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wallet className="w-4 h-4" />}
                Sign &amp; Record via MetaMask
              </button>
              <button
                type="button"
                disabled={busy || !selectedSerial}
                onClick={() => submitEvent("local_signer")}
                className="tc-btn-secondary w-full"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cpu className="w-4 h-4" />}
                Record via Authorized Hardhat Node Wallet
              </button>
            </div>
          </div>
        </div>

        {/* Chronological Timeline */}
        <div className="lg:col-span-7 tc-card p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-navy-900">
                Chronological Supply Chain Timeline
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedSerial
                  ? `${selectedSerial.serial_number} · ${selectedSerial.product_name}`
                  : "Select a unit"}
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500">{events.length} event(s)</span>
          </div>

          {events.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded">
              No supply chain events recorded for this serial yet. Start with{" "}
              <strong>MANUFACTURED</strong> to establish provenance.
            </div>
          ) : (
            <ol className="relative border-l-2 border-slate-200 ml-3 space-y-5">
              {[...events].reverse().map((ev) => (
                <li key={ev.id} className="ml-6 relative">
                  <span className="w-3 h-3 rounded-full bg-navy-900 ring-4 ring-white absolute -left-[31px] top-1" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-navy-900">
                      {ev.event_type.replace(/_/g, " ")}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {formatDateTime(ev.event_timestamp)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-700 mt-1">
                    <strong>{ev.actor_organization}</strong> ({ev.actor_role}) · {ev.location}
                  </div>
                  {ev.notes && <p className="text-xs text-slate-500 mt-0.5">{ev.notes}</p>}
                  {ev.blockchain_tx_hash && (
                    <div className="mt-1.5 flex items-center gap-2 text-[11px]">
                      <CopyText value={ev.blockchain_tx_hash} />
                      <span className="font-mono text-slate-500">
                        Block #{ev.blockchain_block_number}
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}

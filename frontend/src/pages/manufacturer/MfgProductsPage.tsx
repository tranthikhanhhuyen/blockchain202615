import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Upload, Loader2, Edit2 } from "lucide-react";
import { apiRequest, uploadImage } from "../../lib/api";
import {
  StatusBadge,
  CopyText,
  Modal,
  LoadingState,
  formatDateOnly
} from "../../components/ui/Primitives";

export function MfgProductsPage() {
  const [tab, setTab] = useState<"serials" | "catalog" | "batches">("serials");
  const [products, setProducts] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [serials, setSerials] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Create/Edit Product modal
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<any>(null);
  const [prodForm, setProdForm] = useState({
    sku: "",
    brand: "",
    name: "",
    model: "",
    category: "Facial Serum",
    volumeMl: "30 ml",
    countryOfOrigin: "",
    description: "",
    ingredients: "",
    imageUrl: ""
  });

  // Create Batch modal
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchForm, setBatchForm] = useState({
    productId: "",
    batchNumber: "",
    manufacturingDate: new Date().toISOString().slice(0, 10),
    expiryDate: `${new Date().getFullYear() + 2}-12-31`,
    facilityLocation: "",
    quantityPlanned: 250,
    qualityCertificateRef: ""
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [pRes, bRes, sRes] = await Promise.all([
        apiRequest("/manufacturer/products"),
        apiRequest("/manufacturer/batches"),
        apiRequest("/manufacturer/serials")
      ]);
      setProducts(pRes.products);
      setBatches(bRes.batches);
      setSerials(sRes.serials);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await uploadImage(file);
    setProdForm((f) => ({ ...f, imageUrl: res.url }));
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editingProd) {
        await apiRequest(`/manufacturer/products/${editingProd.id}`, {
          method: "PUT",
          body: JSON.stringify({
            model: prodForm.model,
            category: prodForm.category,
            volumeMl: prodForm.volumeMl,
            description: prodForm.description,
            ingredients: prodForm.ingredients,
            imageUrl: prodForm.imageUrl || undefined
          })
        });
      } else {
        await apiRequest("/manufacturer/products", {
          method: "POST",
          body: JSON.stringify(prodForm)
        });
      }
      setProdModalOpen(false);
      setEditingProd(null);
      await load();
    } catch (err: any) {
      setError(err?.message || "Failed to save product");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiRequest("/manufacturer/batches", {
        method: "POST",
        body: JSON.stringify({
          ...batchForm,
          quantityPlanned: Number(batchForm.quantityPlanned)
        })
      });
      setBatchModalOpen(false);
      await load();
    } catch (err: any) {
      setError(err?.message || "Failed to create batch");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-navy-900">Product Catalog, Batches &amp; Units</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage cosmetics SKUs, manufacturing batches, and individually serialized physical units.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingProd(null);
              setProdForm({
                sku: "",
                brand: "",
                name: "",
                model: "",
                category: "Facial Serum",
                volumeMl: "30 ml",
                countryOfOrigin: "",
                description: "",
                ingredients: "",
                imageUrl: ""
              });
              setError(null);
              setProdModalOpen(true);
            }}
            className="tc-btn-secondary text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            New Product SKU
          </button>
          <button
            type="button"
            onClick={() => {
              setBatchForm({
                productId: products[0]?.id || "",
                batchNumber: `BCH-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
                manufacturingDate: new Date().toISOString().slice(0, 10),
                expiryDate: `${new Date().getFullYear() + 2}-12-31`,
                facilityLocation: "",
                quantityPlanned: 250,
                qualityCertificateRef: ""
              });
              setError(null);
              setBatchModalOpen(true);
            }}
            className="tc-btn-secondary text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            New Batch
          </button>
          <Link to="/manufacturer/register" className="tc-btn-primary text-xs">
            <Plus className="w-3.5 h-3.5" />
            Register Unit On-Chain
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-200 text-xs font-semibold">
        {[
          { id: "serials", label: `Individual Units (${serials.length})` },
          { id: "catalog", label: `Product Lines / SKUs (${products.length})` },
          { id: "batches", label: `Production Batches (${batches.length})` }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            className={`px-4 py-2.5 border-b-2 transition-colors ${
              tab === t.id
                ? "border-navy-900 text-navy-900"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState />
      ) : tab === "serials" ? (
        <div className="tc-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="tc-table-head">
                <tr>
                  <th className="px-4 py-3">Serial / Product ID</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Batch / EXP</th>
                  <th className="px-4 py-3">Product Hash</th>
                  <th className="px-4 py-3">On-Chain Tx</th>
                  <th className="px-4 py-3">Custody / Scans</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {serials.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-navy-900">{s.serial_number}</div>
                      <div className="font-mono text-[11px] text-slate-500">{s.unique_product_id}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{s.product_name}</div>
                      <div className="text-[11px] text-slate-500">{s.brand}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-slate-700">{s.batch_number}</div>
                      <div className="text-[11px] text-slate-500">
                        EXP {formatDateOnly(s.expiry_date)}
                      </div>
                    </td>
                    <td className="px-4 py-3"><CopyText value={s.product_hash} /></td>
                    <td className="px-4 py-3"><CopyText value={s.blockchain_tx_hash} /></td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">
                      {s.supply_chain_count} events · {s.scan_count || 0} scans
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === "catalog" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {products.map((p) => (
            <div key={p.id} className="tc-card p-5 flex flex-col justify-between gap-4">
              <div className="flex gap-3.5">
                <img
                  src={p.image_url || "/uploads/default-serum.svg"}
                  alt={p.name}
                  className="w-20 h-20 rounded border border-slate-200 object-cover bg-slate-50 shrink-0"
                />
                <div className="min-w-0 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-trust-blue">
                    {p.brand} · {p.category}
                  </div>
                  <div className="text-sm font-bold text-navy-900 leading-snug">{p.name}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    SKU: {p.sku} · {p.volume_ml}
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-600 line-clamp-2">{p.description}</p>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500 tabular-nums">
                  {p.on_chain_count}/{p.serial_count} units on-chain
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProd(p);
                    setProdForm({
                      sku: p.sku,
                      brand: p.brand,
                      name: p.name,
                      model: p.model,
                      category: p.category,
                      volumeMl: p.volume_ml || "",
                      countryOfOrigin: p.country_of_origin,
                      description: p.description,
                      ingredients: p.ingredients || "",
                      imageUrl: p.image_url || ""
                    });
                    setProdModalOpen(true);
                  }}
                  className="tc-btn-secondary py-1 px-2.5 text-[11px]"
                >
                  <Edit2 className="w-3 h-3" /> Edit Off-Chain Info
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="tc-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="tc-table-head">
                <tr>
                  <th className="px-4 py-3">Batch Number</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Manufacturing Date</th>
                  <th className="px-4 py-3">Expiry Date</th>
                  <th className="px-4 py-3">Facility</th>
                  <th className="px-4 py-3">Issued Units</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-navy-900">
                      {b.batch_number}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{b.product_name}</div>
                      <div className="text-[11px] text-slate-500">{b.sku}</div>
                    </td>
                    <td className="px-4 py-3">{formatDateOnly(b.manufacturing_date)}</td>
                    <td className="px-4 py-3">{formatDateOnly(b.expiry_date)}</td>
                    <td className="px-4 py-3 text-slate-600">{b.facility_location}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {b.issued_serials} / {b.quantity_planned}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={b.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create/Edit Product Modal */}
      <Modal
        open={prodModalOpen}
        onClose={() => setProdModalOpen(false)}
        title={editingProd ? `Edit Off-Chain Info: ${editingProd.sku}` : "Create Skincare Product SKU"}
      >
        <form onSubmit={handleSaveProduct} className="space-y-3.5 text-xs">
          {error && <div className="p-2.5 rounded bg-red-50 border border-red-200 text-red-800">{error}</div>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="tc-label">SKU *</label>
              <input
                type="text"
                required
                disabled={Boolean(editingProd)}
                value={prodForm.sku}
                onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })}
                placeholder="e.g. VER-SER-30"
                className="tc-input font-mono"
              />
            </div>
            <div>
              <label className="tc-label">Brand *</label>
              <input
                type="text"
                required
                disabled={Boolean(editingProd)}
                value={prodForm.brand}
                onChange={(e) => setProdForm({ ...prodForm, brand: e.target.value })}
                placeholder="e.g. Veritas Botanical"
                className="tc-input"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="tc-label">Product Name *</label>
              <input
                type="text"
                required
                disabled={Boolean(editingProd)}
                value={prodForm.name}
                onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                placeholder="e.g. Camellia Barrier Repair Serum"
                className="tc-input"
              />
            </div>
            <div>
              <label className="tc-label">Model Code *</label>
              <input
                type="text"
                required
                value={prodForm.model}
                onChange={(e) => setProdForm({ ...prodForm, model: e.target.value })}
                placeholder="e.g. VB-2026-S1"
                className="tc-input"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="tc-label">Category *</label>
              <select
                value={prodForm.category}
                onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })}
                className="tc-input"
              >
                <option>Facial Serum</option>
                <option>Moisturizer</option>
                <option>Sunscreen</option>
                <option>Anti-Aging Treatment</option>
                <option>Essence &amp; Toner</option>
                <option>Cleanser</option>
                <option>Eye Care</option>
              </select>
            </div>
            <div>
              <label className="tc-label">Volume</label>
              <input
                type="text"
                value={prodForm.volumeMl}
                onChange={(e) => setProdForm({ ...prodForm, volumeMl: e.target.value })}
                className="tc-input"
              />
            </div>
            <div>
              <label className="tc-label">Country of Origin *</label>
              <input
                type="text"
                required
                disabled={Boolean(editingProd)}
                value={prodForm.countryOfOrigin}
                onChange={(e) => setProdForm({ ...prodForm, countryOfOrigin: e.target.value })}
                placeholder="e.g. Japan"
                className="tc-input"
              />
            </div>
          </div>
          <div>
            <label className="tc-label">Description *</label>
            <textarea
              rows={2}
              required
              value={prodForm.description}
              onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })}
              className="tc-input"
            />
          </div>
          <div>
            <label className="tc-label">Ingredients (INCI)</label>
            <input
              type="text"
              value={prodForm.ingredients}
              onChange={(e) => setProdForm({ ...prodForm, ingredients: e.target.value })}
              className="tc-input"
            />
          </div>
          <div>
            <label className="tc-label">Product Image</label>
            <label className="tc-btn-secondary cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {prodForm.imageUrl ? "Image Uploaded ✓" : "Upload Product Photo"}
              <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setProdModalOpen(false)} className="tc-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="tc-btn-primary">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingProd ? "Update Off-Chain Info" : "Create Product"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Batch Modal */}
      <Modal open={batchModalOpen} onClose={() => setBatchModalOpen(false)} title="Create Production Batch">
        <form onSubmit={handleCreateBatch} className="space-y-3.5 text-xs">
          {error && <div className="p-2.5 rounded bg-red-50 border border-red-200 text-red-800">{error}</div>}
          <div>
            <label className="tc-label">Product SKU *</label>
            <select
              required
              value={batchForm.productId}
              onChange={(e) => setBatchForm({ ...batchForm, productId: e.target.value })}
              className="tc-input"
            >
              <option value="">Select Product...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.brand} — {p.name} ({p.sku})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="tc-label">Batch Number *</label>
              <input
                type="text"
                required
                value={batchForm.batchNumber}
                onChange={(e) => setBatchForm({ ...batchForm, batchNumber: e.target.value })}
                className="tc-input font-mono"
              />
            </div>
            <div>
              <label className="tc-label">Facility Location *</label>
              <input
                type="text"
                required
                value={batchForm.facilityLocation}
                onChange={(e) => setBatchForm({ ...batchForm, facilityLocation: e.target.value })}
                placeholder="e.g. Kyoto GMP Lab 01, Japan"
                className="tc-input"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="tc-label">Manufacturing Date *</label>
              <input
                type="date"
                required
                value={batchForm.manufacturingDate}
                onChange={(e) => setBatchForm({ ...batchForm, manufacturingDate: e.target.value })}
                className="tc-input"
              />
            </div>
            <div>
              <label className="tc-label">Expiry Date *</label>
              <input
                type="date"
                required
                value={batchForm.expiryDate}
                onChange={(e) => setBatchForm({ ...batchForm, expiryDate: e.target.value })}
                className="tc-input"
              />
            </div>
            <div>
              <label className="tc-label">Planned Units</label>
              <input
                type="number"
                min={1}
                value={batchForm.quantityPlanned}
                onChange={(e) =>
                  setBatchForm({ ...batchForm, quantityPlanned: Number(e.target.value) })
                }
                className="tc-input"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBatchModalOpen(false)} className="tc-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="tc-btn-primary">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Batch
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

import React, { useEffect, useState } from "react";
import { UserPlus, Loader2 } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { StatusBadge, Modal, LoadingState, formatDateTime } from "../../components/ui/Primitives";

export function AdminUsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [orgs, setOrgs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    password: "",
    role: "MANUFACTURER" as "ADMIN" | "MANUFACTURER" | "CONSUMER",
    manufacturerId: "",
    status: "ACTIVE" as "ACTIVE" | "PENDING" | "SUSPENDED"
  });

  const load = async () => {
    setLoading(true);
    try {
      const [uRes, oRes] = await Promise.all([
        apiRequest("/admin/users"),
        apiRequest("/admin/organizations")
      ]);
      setUsers(uRes.users);
      setOrgs(oRes.organizations);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiRequest("/admin/users", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          manufacturerId: form.role === "MANUFACTURER" ? form.manufacturerId || null : null
        })
      });
      setCreateOpen(false);
      setForm({
        fullName: "",
        email: "",
        password: "",
        role: "MANUFACTURER",
        manufacturerId: "",
        status: "ACTIVE"
      });
      await load();
    } catch (err: any) {
      setError(err?.message || "Failed to create account");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (userId: string, patch: Record<string, any>) => {
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/admin/users/${userId}`, {
        method: "PUT",
        body: JSON.stringify(patch)
      });
      setEditing(null);
      await load();
    } catch (err: any) {
      setError(err?.message || "Failed to update account");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-navy-900">User &amp; Role Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Create, edit, suspend, and activate Administrator and Manufacturer accounts.
          </p>
        </div>
        <button type="button" onClick={() => setCreateOpen(true)} className="tc-btn-primary text-xs">
          <UserPlus className="w-4 h-4" />
          Create Account
        </button>
      </div>

      {error && (
        <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <div className="tc-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="tc-table-head">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Organization</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-navy-900">{u.full_name}</div>
                      <div className="text-[11px] text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3 font-mono font-medium text-slate-700">{u.role}</td>
                    <td className="px-4 py-3 text-slate-700">{u.company_name || "Platform Admin"}</td>
                    <td className="px-4 py-3"><StatusBadge status={u.status} /></td>
                    <td className="px-4 py-3 text-slate-500">{formatDateTime(u.last_login_at)}</td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setEditing({ ...u })}
                        className="tc-btn-secondary py-1 px-2.5 text-xs"
                      >
                        Edit
                      </button>
                      {u.status === "ACTIVE" ? (
                        <button
                          type="button"
                          onClick={() => handleUpdate(u.id, { status: "SUSPENDED" })}
                          className="tc-btn-secondary py-1 px-2.5 text-xs text-red-700 border-red-200 hover:bg-red-50"
                        >
                          Suspend
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleUpdate(u.id, { status: "ACTIVE" })}
                          className="tc-btn-secondary py-1 px-2.5 text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                        >
                          Activate
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create User Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create User Account">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="tc-label">Full Name *</label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="tc-input"
              />
            </div>
            <div>
              <label className="tc-label">Email *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="tc-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="tc-label">Password (min 8 chars) *</label>
              <input
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="tc-input"
              />
            </div>
            <div>
              <label className="tc-label">Role *</label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as any })}
                className="tc-input"
              >
                <option value="MANUFACTURER">MANUFACTURER</option>
                <option value="CONSUMER">CONSUMER</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>
          </div>

          {form.role === "MANUFACTURER" && (
            <div>
              <label className="tc-label">Organization *</label>
              <select
                required
                value={form.manufacturerId}
                onChange={(e) => setForm({ ...form, manufacturerId: e.target.value })}
                className="tc-input"
              >
                <option value="">Select Manufacturer Organization...</option>
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.company_name} ({o.verification_status})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="tc-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="tc-btn-primary">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Account
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Edit User: ${editing?.email || ""}`}
      >
        {editing && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleUpdate(editing.id, {
                fullName: editing.full_name,
                role: editing.role,
                status: editing.status,
                manufacturerId: editing.role === "MANUFACTURER" ? editing.manufacturer_id : null
              });
            }}
            className="space-y-4"
          >
            <div>
              <label className="tc-label">Full Name</label>
              <input
                type="text"
                required
                value={editing.full_name}
                onChange={(e) => setEditing({ ...editing, full_name: e.target.value })}
                className="tc-input"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="tc-label">Role</label>
                <select
                  value={editing.role}
                  onChange={(e) => setEditing({ ...editing, role: e.target.value })}
                  className="tc-input"
                >
                  <option value="ADMIN">ADMIN</option>
                  <option value="MANUFACTURER">MANUFACTURER</option>
                  <option value="CONSUMER">CONSUMER</option>
                </select>
              </div>
              <div>
                <label className="tc-label">Account Status</label>
                <select
                  value={editing.status}
                  onChange={(e) => setEditing({ ...editing, status: e.target.value })}
                  className="tc-input"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="PENDING">PENDING</option>
                  <option value="SUSPENDED">SUSPENDED</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="tc-btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="tc-btn-primary">
                Save Changes
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

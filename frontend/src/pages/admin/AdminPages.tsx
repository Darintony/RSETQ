import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { Button, Card, StatusBadge } from '../../components/ui/Primitives';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import type { Shop } from '../../types';

export const AdminOverviewPage: React.FC = () => {
  const { toast } = useToast();
  const [overview, setOverview] = useState<any>(null);
  const [settingsForm, setSettingsForm] = useState<any>(null);
  const [complaints, setComplaints] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);

  const loadAll = async () => {
    const [ov, st, cp] = await Promise.all([
      api.get('/admin/overview'),
      api.get('/admin/settings'),
      api.get<{ complaints: any[] }>('/complaints'),
    ]);
    setOverview(ov);
    setSettingsForm(st);
    setComplaints(cp.complaints);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/admin/settings', settingsForm);
      toast('Platform policies updated.', 'success');
    } catch (err: any) {
      toast(err.message || 'Update failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const runCleanup = async () => {
    const res = await api.post<any>('/admin/cleanup-now');
    toast(`Cleanup ran: ${res.expired_orders} expired orders, ${res.deleted_documents} docs purged.`, 'info');
    await loadAll();
  };

  const resolveComplaint = async (id: string) => {
    await api.put(`/complaints/${id}/resolve`, {
      status: 'resolved',
      resolution_note: 'Reviewed and resolved by Platform Administrator.',
    });
    toast('Ticket resolved.', 'success');
    await loadAll();
  };

  const resetDemo = async () => {
    await api.post('/demo/reset');
    toast('Demonstration environment safely reset to clean baseline.', 'success');
    await loadAll();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Platform Administrator Console</h1>
          <p className="text-sm text-slate-500">Monitor campus printing health, retention cleanup, complaints, and policies.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void runCleanup()}>
            <Trash2 className="w-3.5 h-3.5" /> Run Retention Cleanup
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void resetDemo()}>
            <RefreshCw className="w-3.5 h-3.5" /> Reset Demo Data
          </Button>
        </div>
      </div>

      {overview && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
          <Card className="p-4">
            <p className="text-xs text-slate-500">Users</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{overview.users_count}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Shops</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{overview.shops_count}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Total Orders</p>
            <p className="text-2xl font-bold text-blue-600 mt-1">{overview.orders_count}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Batches</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{overview.batches_count}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Open Tickets</p>
            <p className="text-2xl font-bold text-amber-600 mt-1">{overview.open_complaints}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Docs Purged / Stored</p>
            <p className="text-xl font-bold text-emerald-700 mt-1">
              {overview.deleted_docs_count} / {overview.active_encrypted_docs}
            </p>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {settingsForm && (
          <Card className="lg:col-span-6 p-6 space-y-4">
            <h2 className="font-bold text-slate-900">Platform Policies &amp; Scheduler Weights</h2>
            <form onSubmit={saveSettings} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label>
                  Aging Factor
                  <input
                    type="number"
                    step="0.1"
                    value={settingsForm.aging_factor}
                    onChange={(e) => setSettingsForm({ ...settingsForm, aging_factor: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 mt-1"
                  />
                </label>
                <label>
                  Max Wait Threshold (s)
                  <input
                    type="number"
                    value={settingsForm.max_wait_threshold_sec}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, max_wait_threshold_sec: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 mt-1"
                  />
                </label>
                <label>
                  Collection Expiry (hrs)
                  <input
                    type="number"
                    value={settingsForm.collection_expiry_hours}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, collection_expiry_hours: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 mt-1"
                  />
                </label>
                <label>
                  Max PDF Upload (MB)
                  <input
                    type="number"
                    value={settingsForm.max_upload_mb}
                    onChange={(e) => setSettingsForm({ ...settingsForm, max_upload_mb: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 mt-1"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 font-medium text-slate-700 pt-1">
                <input
                  type="checkbox"
                  checked={settingsForm.require_college_email}
                  onChange={(e) => setSettingsForm({ ...settingsForm, require_college_email: e.target.checked })}
                />
                Enforce institutional email domain restrictions on registration
              </label>
              <Button type="submit" size="sm" loading={saving}>
                Save Platform Policies
              </Button>
            </form>
          </Card>
        )}

        <Card className="lg:col-span-6 p-6 space-y-3">
          <h2 className="font-bold text-slate-900">Recent Complaints &amp; Support Tickets</h2>
          <div className="space-y-2.5 max-h-80 overflow-auto">
            {complaints.map((c) => (
              <div key={c.id} className="rounded-xl border border-slate-200 p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold">{c.ticket_code}</span>
                  <StatusBadge status={c.status} />
                </div>
                <p className="text-slate-700">{c.description}</p>
                {c.status !== 'resolved' && (
                  <Button size="sm" variant="outline" onClick={() => void resolveComplaint(c.id)}>
                    Mark Resolved
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};

export const AdminShopsPage: React.FC = () => {
  const [shops, setShops] = useState<Shop[]>([]);
  const { toast } = useToast();

  const load = async () => {
    const res = await api.get<{ shops: Shop[] }>('/admin/shops');
    setShops(res.shops);
  };
  useEffect(() => {
    void load();
  }, []);

  const toggleApproval = async (shop: Shop) => {
    await api.put(`/admin/shops/${shop.id}/approve?approved=${!shop.is_approved}`);
    toast(`Updated approval for ${shop.name}`, 'success');
    await load();
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-5">
      <h1 className="text-2xl font-bold text-slate-900">Shop Approvals &amp; Governance</h1>
      <div className="space-y-3">
        {shops.map((s) => (
          <Card key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900">{s.name}</h3>
              <p className="text-xs text-slate-500">{s.location}</p>
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge status={s.is_approved ? 'available' : 'offline'} />
              <Button size="sm" variant="outline" onClick={() => void toggleApproval(s)}>
                {s.is_approved ? 'Revoke Approval' : 'Approve Shop'}
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
};

export const AdminUsersPage: React.FC = () => {
  const [users, setUsers] = useState<any[]>([]);
  const { toast } = useToast();

  const load = async () => {
    const res = await api.get<{ users: any[] }>('/admin/users');
    setUsers(res.users);
  };
  useEffect(() => {
    void load();
  }, []);

  const changeRole = async (id: string, role: string) => {
    try {
      await api.put(`/admin/users/${id}/role?role=${role}`);
      toast('User role updated.', 'success');
      await load();
    } catch (err: any) {
      toast(err.message || 'Update failed', 'error');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-5">
      <h1 className="text-2xl font-bold text-slate-900">User Role Management</h1>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{u.full_name}</td>
                  <td className="px-4 py-3 font-mono text-slate-600">{u.email}</td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role}
                      onChange={(e) => void changeRole(u.id, e.target.value)}
                      className="rounded-lg border border-slate-300 px-2 py-1 bg-white"
                    >
                      {['student', 'faculty', 'shop_owner', 'shop_staff', 'admin'].map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">{u.is_demo ? 'Demo' : 'Registered'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

export const AdminAuditLogsPage: React.FC = () => {
  const [logs, setLogs] = useState<any[]>([]);
  useEffect(() => {
    api.get<{ logs: any[] }>('/admin/audit-logs').then((r) => setLogs(r.logs));
  }, []);

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-5">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-6 h-6 text-blue-600" />
        <h1 className="text-2xl font-bold text-slate-900">Security &amp; Operational Audit Logs</h1>
      </div>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Resource</th>
                <th className="px-4 py-3">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 font-mono text-slate-500">{new Date(l.created_at).toLocaleString()}</td>
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{l.action}</td>
                  <td className="px-4 py-2.5 uppercase">{l.actor_role}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">
                    {l.resource_type} · {l.resource_id?.slice(0, 12)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-500">{l.ip_address || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

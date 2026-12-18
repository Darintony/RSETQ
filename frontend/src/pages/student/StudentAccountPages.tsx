import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, HelpCircle, UserCircle2 } from 'lucide-react';
import { Button, Card, EmptyState, StatusBadge } from '../../components/ui/Primitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';

export const NotificationsPage: React.FC = () => {
  const [items, setItems] = useState<any[]>([]);
  const { toast } = useToast();

  const load = async () => {
    const res = await api.get<{ notifications: any[] }>('/notifications');
    setItems(res.notifications);
  };

  useEffect(() => {
    void load();
  }, []);

  const markAllRead = async () => {
    await api.post('/notifications/mark-read');
    toast('All notifications marked read', 'success');
    await load();
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Notifications</h1>
        {items.some((n) => !n.is_read) && (
          <Button size="sm" variant="outline" onClick={markAllRead}>
            <CheckCheck className="w-4 h-4" /> Mark all read
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState icon={<Bell className="w-6 h-6" />} title="All caught up" description="No notifications yet." />
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <Card key={n.id} className={`p-4 ${n.is_read ? 'opacity-75' : 'border-blue-200 bg-blue-50/30'}`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-sm text-slate-900">{n.title}</h3>
                {!n.is_read && <span className="w-2 h-2 rounded-full bg-blue-600" />}
              </div>
              <p className="text-xs text-slate-600 mt-1">{n.message}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export const ProfilePage: React.FC = () => {
  const { user } = useAuth();
  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      <Card className="p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <UserCircle2 className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">{user?.full_name}</h1>
            <p className="text-xs text-slate-500 uppercase font-semibold">{user?.role.replace('_', ' ')}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm pt-3 border-t border-slate-100">
          <div>
            <p className="text-xs text-slate-500">Email</p>
            <p className="font-medium text-slate-900">{user?.email}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Department</p>
            <p className="font-medium text-slate-900">{user?.department || '—'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Roll / ID</p>
            <p className="font-medium font-mono text-slate-900">{user?.roll_number || '—'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Account Type</p>
            <p className="font-medium text-slate-900">{user?.is_demo ? 'Demonstration Account' : 'Standard'}</p>
          </div>
        </div>
      </Card>
    </div>
  );
};

export const SupportPage: React.FC = () => {
  const { toast } = useToast();
  const [complaints, setComplaints] = useState<any[]>([]);
  const [category, setCategory] = useState('missing_pages');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    const res = await api.get<{ complaints: any[] }>('/complaints');
    setComplaints(res.complaints);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post<{ ticket_code: string }>('/complaints', { category, description });
      toast(`Ticket ${res.ticket_code} submitted`, 'success');
      setDescription('');
      await load();
    } catch (err: any) {
      toast(err.message || 'Could not submit ticket', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Complaints &amp; Support</h1>
      <Card className="p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-blue-600" /> Report a Printing Issue
          </h2>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full sm:w-64 rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="missing_pages">Missing Pages</option>
            <option value="incorrect_printing">Incorrect Printing</option>
            <option value="wrong_copies">Wrong Number of Copies</option>
            <option value="damaged_document">Damaged Document</option>
            <option value="incorrect_pricing">Incorrect Pricing</option>
            <option value="excessive_delay">Excessive Delay</option>
            <option value="other">Other</option>
          </select>
          <textarea
            required
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the issue (include order ID if applicable)..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
          <Button type="submit" loading={submitting}>
            Submit Support Ticket
          </Button>
        </form>
      </Card>

      <div className="space-y-3">
        {complaints.map((c) => (
          <Card key={c.id} className="p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-slate-900">{c.ticket_code}</span>
              <StatusBadge status={c.status} />
            </div>
            <p className="text-sm text-slate-700">{c.description}</p>
            {c.resolution_note && (
              <p className="text-xs text-emerald-700 bg-emerald-50 rounded-lg p-2">Resolution: {c.resolution_note}</p>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, FileUp, Layers, Plus, Users } from 'lucide-react';
import { Button, Card, EmptyState, SkeletonBlock, StatusBadge, formatCurrency } from '../../components/ui/Primitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import type { Batch, Shop } from '../../types';

export const BatchesPage: React.FC = () => {
  const { toast } = useToast();
  const navigate = useNavigate();

  const [batches, setBatches] = useState<Batch[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
  const [loading, setLoading] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const [docId, setDocId] = useState('');
  const [docName, setDocName] = useState('');
  const [createForm, setCreateForm] = useState({
    title: '',
    description: '',
    shop_id: '',
    join_deadline_minutes: 180,
    max_participants: 60,
    collection_window: '1:15 PM Lunch Break',
    sides: 'double' as 'single' | 'double',
    color_mode: 'bw' as 'bw' | 'color',
    stapling: true,
  });
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [bRes, sRes] = await Promise.all([
        api.get<{ batches: Batch[] }>('/batches'),
        api.get<{ shops: Shop[] }>('/shops'),
      ]);
      setBatches(bRes.batches);
      setShops(sRes.shops);
      if (!createForm.shop_id && sRes.shops.length > 0) {
        setCreateForm((f) => ({ ...f, shop_id: sRes.shops[0].id }));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleLookupAndJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    try {
      const res = await api.get<{ batch: Batch }>(`/batches/lookup/${joinCode.trim().toUpperCase()}`);
      navigate(`/student/batches/${res.batch.id}`);
    } catch (err: any) {
      toast(err.message || 'Invalid batch joining code.', 'error');
    }
  };

  const handlePdfUpload = async (file: File | null) => {
    if (!file) return;
    try {
      const up = await api.uploadPdf(file);
      setDocId(up.document_id);
      setDocName(`${up.filename} (${up.page_count} pages)`);
      toast('Shared batch PDF uploaded & encrypted.', 'success');
    } catch (err: any) {
      toast(err.message || 'Upload failed.', 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docId) {
      toast('Please upload the shared PDF first.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post<{ batch: Batch }>('/batches', {
        title: createForm.title,
        description: createForm.description,
        shop_id: createForm.shop_id,
        document_id: docId,
        join_deadline_minutes: createForm.join_deadline_minutes,
        max_participants: createForm.max_participants,
        collection_window: createForm.collection_window,
        default_config: {
          color_mode: createForm.color_mode,
          copies: 1,
          sides: createForm.sides,
          paper_size: 'A4',
          orientation: 'portrait',
          page_range: 'all',
          pages_per_sheet: 1,
          stapling: createForm.stapling,
          binding: false,
          lamination: false,
          notes: '',
        },
      });
      toast(`Batch created! Share code: ${res.batch.batch_code}`, 'success');
      setShowCreate(false);
      navigate(`/student/batches/${res.batch.id}`);
    } catch (err: any) {
      toast(err.message || 'Could not create batch.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Class &amp; Department Batch Printing</h1>
          <p className="text-sm text-slate-500">
            Upload once for the whole class, unlock shop-approved bulk pricing, and collect individually via QR.
          </p>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)}>
          <Plus className="w-4 h-4" /> {showCreate ? 'Close Form' : 'Create Class Batch'}
        </Button>
      </div>

      {/* Join by Code */}
      <Card className="p-5">
        <form onSubmit={handleLookupAndJoin} className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Have a Private Class Joining Code?</label>
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Enter batch code (e.g. CSE-S6-CD or CLS-XXXXXX)"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase"
            />
          </div>
          <Button type="submit" className="sm:mt-5">
            Find &amp; Join Batch
          </Button>
        </form>
      </Card>

      {/* Create Batch Form */}
      {showCreate && (
        <Card className="p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Create Shared Printing Batch</h2>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Title *</label>
                <input
                  type="text"
                  required
                  value={createForm.title}
                  onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
                  placeholder="e.g. S6 CSE Compiler Design Unit 4 Notes"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Printing Shop *</label>
                <select
                  value={createForm.shop_id}
                  onChange={(e) => setCreateForm({ ...createForm, shop_id: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                >
                  {shops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Join Window (Minutes)</label>
                <input
                  type="number"
                  min={5}
                  value={createForm.join_deadline_minutes}
                  onChange={(e) => setCreateForm({ ...createForm, join_deadline_minutes: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Max Participants</label>
                <input
                  type="number"
                  min={2}
                  value={createForm.max_participants}
                  onChange={(e) => setCreateForm({ ...createForm, max_participants: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Collection Window</label>
                <input
                  type="text"
                  value={createForm.collection_window}
                  onChange={(e) => setCreateForm({ ...createForm, collection_window: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 items-center text-xs font-medium text-slate-700">
              <label className="flex items-center gap-1.5">
                Sides:
                <select
                  value={createForm.sides}
                  onChange={(e) => setCreateForm({ ...createForm, sides: e.target.value as 'single' | 'double' })}
                  className="rounded-lg border border-slate-300 px-2 py-1 bg-white"
                >
                  <option value="double">Double-sided</option>
                  <option value="single">Single-sided</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={createForm.stapling}
                  onChange={(e) => setCreateForm({ ...createForm, stapling: e.target.checked })}
                />
                Stapled copies
              </label>
            </div>

            <label className="block border-2 border-dashed border-slate-300 rounded-xl p-4 text-center cursor-pointer bg-slate-50">
              <FileUp className="w-5 h-5 text-blue-600 mx-auto mb-1" />
              <span className="text-xs font-semibold text-slate-700">
                {docName ? `Uploaded: ${docName}` : 'Upload Shared Assignment / Notes PDF *'}
              </span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => void handlePdfUpload(e.target.files?.[0] || null)}
              />
            </label>

            <Button type="submit" loading={submitting}>
              Launch Private Batch
            </Button>
          </form>
        </Card>
      )}

      {/* Batch List */}
      {loading ? (
        <SkeletonBlock className="h-44" />
      ) : batches.length === 0 ? (
        <EmptyState
          icon={<Layers className="w-6 h-6" />}
          title="No batches joined or created yet"
          description="Use the joining code box above (try demo code CSE-S6-CD) or create a new class batch."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {batches.map((b) => (
            <Link key={b.id} to={`/student/batches/${b.id}`} className="block">
              <Card className="p-5 hover:border-blue-300 transition-colors space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold bg-blue-50 text-blue-700 px-2.5 py-1 rounded-lg">
                    {b.batch_code}
                  </span>
                  <StatusBadge status={b.status} />
                </div>
                <h3 className="font-bold text-slate-900">{b.title}</h3>
                <p className="text-xs text-slate-500">
                  {b.shop_name} · {b.document_pages} pages · {b.collection_window}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <span className="flex items-center gap-1 text-slate-700 font-medium">
                    <Users className="w-3.5 h-3.5" /> {b.total_participants} participants ({b.total_copies} copies)
                  </span>
                  <span className="font-semibold text-emerald-700">
                    {b.bulk_discount_approved ? `${b.approved_discount_pct}% discount approved` : 'Standard rate'}
                  </span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

export const BatchDetailPage: React.FC = () => {
  const { batchId } = useParams();
  const { user } = useAuth();
  const { toast } = useToast();

  const [batch, setBatch] = useState<Batch | null>(null);
  const [copies, setCopies] = useState(1);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);

  const load = async () => {
    if (!batchId) return;
    try {
      const res = await api.get<{ batch: Batch }>(`/batches/${batchId}`);
      setBatch(res.batch);
      if (res.batch.my_participation) {
        setCopies(res.batch.my_participation.copies);
      }
    } catch (err: any) {
      toast(err.message || 'Unable to load batch', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [batchId]);

  const handleJoin = async () => {
    if (!batch) return;
    setActing(true);
    try {
      await api.post(`/batches/${batch.batch_code}/join`, { copies });
      toast('Joined batch! Individual pricing calculated.', 'success');
      await load();
    } catch (err: any) {
      toast(err.message || 'Could not join batch', 'error');
    } finally {
      setActing(false);
    }
  };

  const handleLeave = async () => {
    if (!batch) return;
    setActing(true);
    try {
      await api.post(`/batches/${batch.id}/leave`);
      toast('Left batch before deadline.', 'info');
      await load();
    } catch (err: any) {
      toast(err.message || 'Could not leave batch', 'error');
    } finally {
      setActing(false);
    }
  };

  const handleCloseBatch = async () => {
    if (!batch) return;
    setActing(true);
    try {
      const res = await api.post<{ segments_created: number; orders_created: number }>(`/batches/${batch.id}/close`);
      toast(`Batch closed: ${res.orders_created} orders submitted across ${res.segments_created} queue segment(s).`, 'success');
      await load();
    } catch (err: any) {
      toast(err.message || 'Could not close batch', 'error');
    } finally {
      setActing(false);
    }
  };

  if (loading) return <div className="max-w-4xl mx-auto px-4 py-8"><SkeletonBlock className="h-56" /></div>;
  if (!batch) return <div className="max-w-4xl mx-auto px-4 py-12 text-center text-sm text-slate-500">Batch not found.</div>;

  const isCreator = user?.id === batch.creator_id || user?.role === 'admin';

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold bg-blue-50 text-blue-700 px-2.5 py-1 rounded-lg">
                Code: {batch.batch_code}
              </span>
              <StatusBadge status={batch.status} />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 mt-2">{batch.title}</h1>
            <p className="text-sm text-slate-600 mt-1">{batch.description}</p>
            <p className="text-xs text-slate-500 mt-1">
              Coordinator: {batch.creator_name} · Shop: {batch.shop_name} · Pickup: {batch.collection_window}
            </p>
          </div>
          {isCreator && batch.status === 'open' && (
            <Button onClick={handleCloseBatch} loading={acting}>
              Close &amp; Submit Batch to Queue
            </Button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 rounded-xl p-4 border border-slate-100 text-center">
          <div>
            <p className="text-[11px] text-slate-500">Participants</p>
            <p className="font-bold text-slate-900">{batch.total_participants}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Total Copies / Pages</p>
            <p className="font-bold text-slate-900">
              {batch.total_copies} ({batch.total_pages}p)
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Bulk Discount</p>
            <p className="font-bold text-emerald-600">
              {batch.bulk_discount_approved ? `${batch.approved_discount_pct}% Approved` : 'Pending Shop Approval'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Total Batch Savings</p>
            <p className="font-bold text-emerald-700">{formatCurrency(batch.total_savings)}</p>
          </div>
        </div>

        {/* Participation Box */}
        {batch.status === 'open' && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900">
                {batch.my_participation ? 'Your Batch Participation' : 'Confirm Your Copies'}
              </p>
              {batch.my_participation ? (
                <p className="text-xs text-slate-700">
                  Normal: <span className="line-through">{formatCurrency(batch.my_participation.normal_price)}</span> →{' '}
                  <strong className="text-emerald-700">{formatCurrency(batch.my_participation.individual_price)}</strong>{' '}
                  (You save {formatCurrency(batch.my_participation.savings_amount)})
                </p>
              ) : (
                <p className="text-xs text-slate-600">Document: {batch.document_name} ({batch.document_pages} pages)</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={20}
                value={copies}
                onChange={(e) => setCopies(Math.max(1, Number(e.target.value)))}
                className="w-20 rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              />
              <Button size="sm" onClick={handleJoin} loading={acting}>
                {batch.my_participation ? 'Update Copies' : 'Join Batch'}
              </Button>
              {batch.my_participation && (
                <Button size="sm" variant="outline" onClick={handleLeave} loading={acting}>
                  Leave
                </Button>
              )}
            </div>
          </div>
        )}

        {batch.my_participation?.order_id && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between">
            <span className="text-sm font-semibold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> Your individual batch order &amp; pickup QR are active!
            </span>
            <Link
              to={`/student/orders/${batch.my_participation.order_id}`}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
            >
              Track &amp; View QR →
            </Link>
          </div>
        )}
      </Card>

      {batch.participants && batch.participants.length > 0 && (
        <Card className="p-5 space-y-3">
          <h2 className="font-bold text-slate-900 text-sm">Authorized Participants ({batch.participants.length})</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {batch.participants.map((p) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-900">{p.full_name}</span>
                  {p.roll_number && <span className="text-slate-500 ml-2 font-mono">{p.roll_number}</span>}
                </div>
                <div className="flex items-center gap-4">
                  <span>{p.copies} copy</span>
                  <span className="font-semibold text-slate-900">{formatCurrency(p.individual_price)}</span>
                  <StatusBadge status={p.status} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
};

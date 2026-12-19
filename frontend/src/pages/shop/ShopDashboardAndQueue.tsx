import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
  Lock,
  Play,
  Printer as PrinterIcon,
  QrCode,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { PdfPreviewer } from '../../components/pdf/PdfPreviewer';
import {
  Button,
  Card,
  EmptyState,
  SkeletonBlock,
  SourceBadge,
  StatusBadge,
  formatCurrency,
  formatDuration,
} from '../../components/ui/Primitives';
import { useToast } from '../../context/ToastContext';
import { api, createWebSocketUrl } from '../../services/api';
import type { Batch, Order, Printer, QueueItem } from '../../types';
import { useManagedShop } from './useManagedShop';

export const ShopDashboardPage: React.FC = () => {
  const { shops, shopId, selectShop, loading: shopLoading } = useManagedShop();
  const { toast } = useToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersByShopId, setOrdersByShopId] = useState<Record<string, Order[]>>({});
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState('');
  const [printers, setPrinters] = useState<Printer[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [rejectTarget, setRejectTarget] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState('Unsupported format or unclear instructions');
  const [pinOrder, setPinOrder] = useState<Order | null>(null);
  const [releasePin, setReleasePin] = useState('');
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);
  const latestLoadId = useRef(0);

  const loadAll = async (showLoading = false) => {
    if (!shopId || shops.length === 0) return;
    const loadId = ++latestLoadId.current;
    if (showLoading) setOrdersLoading(true);
    try {
      const [shopOrderResults, pRes, bRes, aRes] = await Promise.all([
        Promise.all(
          shops.map((shop) => api.get<{ orders: Order[] }>(`/shops/${shop.id}/orders`)),
        ),
        api.get<{ printers: Printer[] }>(`/shops/${shopId}/printers`),
        api.get<{ batches: Batch[] }>('/batches'),
        api.get<any>(`/shops/${shopId}/analytics?days=1`),
      ]);
      if (loadId !== latestLoadId.current) return;
      const shopOrders = Object.fromEntries(
        shops.map((shop, index) => [shop.id, shopOrderResults[index].orders]),
      );
      setOrdersByShopId(shopOrders);
      setOrders(shopOrders[shopId] || []);
      setPrinters(pRes.printers);
      setBatches(bRes.batches.filter((b) => b.shop_id === shopId));
      setAnalytics(aRes);
      setOrdersError('');
    } catch (err) {
      if (loadId !== latestLoadId.current) return;
      setOrdersError(err instanceof Error ? err.message : 'Could not load shop orders.');
    } finally {
      if (loadId === latestLoadId.current && showLoading) setOrdersLoading(false);
    }
  };

  useEffect(() => {
    if (!shopId || shops.length === 0) return;
    setOrders([]);
    setOrdersByShopId({});
    setOrdersError('');
    void loadAll(true);
    const ws = new WebSocket(createWebSocketUrl(`shop:${shopId}`));
    ws.onmessage = () => void loadAll();
    const poll = setInterval(() => void loadAll(), 10000);
    return () => {
      ws.close();
      clearInterval(poll);
    };
  }, [shopId, shops]);

  const handleAccept = async (orderId: string) => {
    try {
      await api.post(`/orders/${orderId}/accept`);
      toast('Order accepted and scheduled in unified queue.', 'success');
      await loadAll();
    } catch (err: any) {
      toast(err.message || 'Accept failed', 'error');
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      await api.post(`/orders/${rejectTarget.id}/reject`, { reason: rejectReason });
      toast('Order rejected and encrypted file purged.', 'info');
      setRejectTarget(null);
      await loadAll();
    } catch (err: any) {
      toast(err.message || 'Reject failed', 'error');
    }
  };

  const handleReleaseConfidential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinOrder) return;
    try {
      await api.post(`/orders/${pinOrder.id}/release-confidential`, { release_pin: releasePin });
      toast('Confidential document verified & unlocked for printing.', 'success');
      setPinOrder(null);
      setReleasePin('');
      await loadAll();
    } catch (err: any) {
      toast(err.message || 'Invalid release PIN', 'error');
    }
  };

  const handleApproveBatch = async (batchId: string) => {
    try {
      await api.post(`/batches/${batchId}/shop-approve`, { approve: true, discount_pct: 15 });
      toast('15% bulk batch discount approved.', 'success');
      await loadAll();
    } catch (err: any) {
      toast(err.message || 'Approval failed', 'error');
    }
  };

  const markPaid = async (orderId: string) => {
    await api.put(`/orders/${orderId}/payment`, { payment_status: 'paid', payment_method: 'pay_at_counter' });
    toast('Payment marked paid.', 'success');
    await loadAll();
  };

  if (shopLoading) return <div className="max-w-7xl mx-auto px-4 py-8"><SkeletonBlock className="h-56" /></div>;

  const submitted = orders.filter((o) => o.status === 'submitted');
  const activePrinting = orders.filter((o) => o.status === 'printing');
  const queued = orders.filter((o) => o.status === 'queued');
  const ready = orders.filter((o) => o.status === 'ready');
  const collected = orders.filter((o) => o.status === 'collected');
  const pendingInOtherShops = shops
    .filter((shop) => shop.id !== shopId)
    .map((shop) => ({
      shop,
      count: (ordersByShopId[shop.id] || []).filter((order) => order.status === 'submitted').length,
    }))
    .filter(({ count }) => count > 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Printing Shop Operations</h1>
          <p className="text-sm text-slate-500">Manage incoming orders, unified queue, walk-ins, batches, and pickup QR.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={shopId}
            onChange={(e) => selectShop(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium bg-white"
          >
            {shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <Link
            to="/shop/walkin"
            className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            + Walk-In Order
          </Link>
          <Link
            to="/shop/scanner"
            className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 inline-flex items-center gap-1"
          >
            <QrCode className="w-3.5 h-3.5" /> Scan Pickup QR
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Incoming</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">{submitted.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Queued / Printing</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {queued.length} / {activePrinting.length}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Ready for Pickup</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{ready.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Collected</p>
          <p className="text-2xl font-bold text-slate-700 mt-1">{collected.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Confirmed Paid (24h)</p>
          <p className="text-xl font-bold text-slate-900 mt-1">
            {formatCurrency(analytics?.summary?.confirmed_paid_revenue ?? 0)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Active Printers</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {printers.filter((p) => p.status === 'available' || p.status === 'printing').length}/{printers.length}
          </p>
        </Card>
      </div>

      {/* Incoming Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900">Incoming Orders ({submitted.length})</h2>
            <div className="flex items-center gap-3">
              <Button
                size="sm"
                variant="outline"
                loading={ordersLoading}
                onClick={() => void loadAll(true)}
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh
              </Button>
              <Link to="/shop/queue" className="text-xs font-semibold text-blue-600 hover:underline">
                Open Unified Queue →
              </Link>
            </div>
          </div>
          {ordersError ? (
            <EmptyState
              icon={<AlertTriangle className="w-6 h-6" />}
              title="Could not load shop orders"
              description={`${ordersError} Try refreshing the dashboard.`}
            />
          ) : ordersLoading && orders.length === 0 ? (
            <SkeletonBlock className="h-24" />
          ) : submitted.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="w-6 h-6" />}
              title={`No pending approvals at ${shops.find((shop) => shop.id === shopId)?.name || 'this shop'}`}
              description={
                pendingInOtherShops.length > 0
                  ? 'There are orders awaiting review at other shops you manage:'
                  : 'There are currently no submitted orders awaiting review at this shop.'
              }
            />
          ) : (
            <div className="space-y-3">
              {submitted.map((o) => (
                <div key={o.id} className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-sm text-slate-900">{o.order_code}</span>
                        <SourceBadge status-source="" source={o.source} />
                        {o.is_confidential && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-900 text-white inline-flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" /> Confidential
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        {o.doc_pages}p × {o.print_config.copies} · {o.print_config.color_mode.toUpperCase()} ·{' '}
                        {o.print_config.sides} · {formatCurrency(o.confirmed_price)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {o.document_id && !o.document_deleted && (!o.is_confidential || o.confidential_released) && (
                        <Button size="sm" variant="ghost" onClick={() => setPreviewDocId(o.document_id!)}>
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                      )}
                      <Button size="sm" onClick={() => void handleAccept(o.id)}>
                        <Check className="w-3.5 h-3.5" /> Accept
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setRejectTarget(o)}>
                        <X className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {!ordersError && pendingInOtherShops.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p className="text-xs font-semibold text-amber-900">Pending orders at other shops</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {pendingInOtherShops.map(({ shop, count }) => (
                  <Button
                    key={shop.id}
                    size="sm"
                    variant="outline"
                    onClick={() => selectShop(shop.id)}
                  >
                    {shop.name} ({count})
                  </Button>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Ready for Collection & Batch Requests */}
        <div className="lg:col-span-5 space-y-5">
          <Card className="p-5 space-y-3">
            <h2 className="font-bold text-slate-900">Ready for Collection ({ready.length})</h2>
            {ready.length === 0 ? (
              <p className="text-xs text-slate-500">No orders waiting at the pickup counter.</p>
            ) : (
              <div className="space-y-2.5">
                {ready.map((o) => (
                  <div key={o.id} className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-mono font-bold text-slate-900">{o.order_code}</p>
                      <p className="text-slate-600">
                        {formatCurrency(o.confirmed_price)} · <StatusBadge status={o.payment_status} />
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {o.payment_status !== 'paid' && (
                        <Button size="sm" variant="outline" onClick={() => void markPaid(o.id)}>
                          Mark Paid
                        </Button>
                      )}
                      <Link
                        to="/shop/scanner"
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                      >
                        Verify QR
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900">Class Batches ({batches.length})</h2>
              <Link to="/shop/printers" className="text-xs font-semibold text-blue-600 hover:underline">
                Settings &amp; Printers
              </Link>
            </div>
            {batches.length === 0 ? (
              <p className="text-xs text-slate-500">No class batches assigned to this shop yet.</p>
            ) : (
              <div className="space-y-2.5">
                {batches.map((b) => (
                  <div key={b.id} className="rounded-xl border border-slate-200 p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-blue-700">{b.batch_code}</span>
                      <StatusBadge status={b.status} />
                    </div>
                    <p className="font-semibold text-slate-900">{b.title}</p>
                    <p className="text-slate-500">
                      {b.total_participants} participants · {b.total_pages} pages
                    </p>
                    {!b.bulk_discount_approved && b.status === 'open' && (
                      <Button size="sm" variant="outline" onClick={() => void handleApproveBatch(b.id)}>
                        Approve 15% Bulk Discount
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Confidential release queue check */}
          {orders.some((o) => o.is_confidential && !o.confidential_released && o.status === 'queued') && (
            <Card className="p-5 space-y-2 border-slate-900 bg-slate-900 text-white">
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-blue-400" /> Confidential Release Pending
              </h3>
              {orders
                .filter((o) => o.is_confidential && !o.confidential_released && o.status === 'queued')
                .map((o) => (
                  <div key={o.id} className="flex items-center justify-between text-xs pt-1">
                    <span className="font-mono">{o.order_code}</span>
                    <Button size="sm" onClick={() => setPinOrder(o)}>
                      Enter Student PIN
                    </Button>
                  </div>
                ))}
            </Card>
          )}
        </div>
      </div>

      {/* Reject Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <Card className="max-w-md w-full p-6 space-y-4">
            <h3 className="font-bold text-slate-900">Reject Order {rejectTarget.order_code}</h3>
            <form onSubmit={handleReject} className="space-y-3">
              <textarea
                required
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setRejectTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="danger">
                  Confirm Reject
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Confidential PIN Modal */}
      {pinOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <Card className="max-w-sm w-full p-6 space-y-4">
            <h3 className="font-bold text-slate-900">Release Confidential Job {pinOrder.order_code}</h3>
            <form onSubmit={handleReleaseConfidential} className="space-y-3">
              <input
                type="text"
                required
                value={releasePin}
                onChange={(e) => setReleasePin(e.target.value)}
                placeholder="Student release PIN"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setPinOrder(null)}>
                  Cancel
                </Button>
                <Button type="submit">Verify &amp; Unlock</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* PDF Preview Modal */}
      {previewDocId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <Card className="max-w-3xl w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">Authorized Staff Document Preview</h3>
              <Button size="sm" variant="outline" onClick={() => setPreviewDocId(null)}>
                Close
              </Button>
            </div>
            <PdfPreviewer documentId={previewDocId} />
          </Card>
        </div>
      )}
    </div>
  );
};

export const ShopQueuePage: React.FC = () => {
  const { shops, shopId, selectShop } = useManagedShop();
  const { toast } = useToast();

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [printers, setPrinters] = useState<Printer[]>([]);
  const [sourceFilter, setSourceFilter] = useState('');
  const [overrideTarget, setOverrideTarget] = useState<QueueItem | null>(null);
  const [overrideScore, setOverrideScore] = useState('-500');
  const [overrideReason, setOverrideReason] = useState('');

  const loadQueue = async () => {
    if (!shopId) return;
    const qs = sourceFilter ? `?source=${encodeURIComponent(sourceFilter)}` : '';
    const [qRes, pRes] = await Promise.all([
      api.get<{ queue: QueueItem[] }>(`/shops/${shopId}/queue${qs}`),
      api.get<{ printers: Printer[] }>(`/shops/${shopId}/printers`),
    ]);
    setQueue(qRes.queue);
    setPrinters(pRes.printers);
  };

  useEffect(() => {
    if (!shopId) return;
    void loadQueue();
    const ws = new WebSocket(createWebSocketUrl(`shop:${shopId}`));
    ws.onmessage = () => void loadQueue();
    const poll = setInterval(() => void loadQueue(), 8000);
    return () => {
      ws.close();
      clearInterval(poll);
    };
  }, [shopId, sourceFilter]);

  const startPrint = async (item: QueueItem) => {
    try {
      const pParam = item.assigned_printer_id ? `?printer_id=${item.assigned_printer_id}` : '';
      await api.post(`/shops/${shopId}/queue/${item.order_id}/start-print${pParam}`);
      toast(`Started printing ${item.anonymous_token} on simulated printer.`, 'success');
      await loadQueue();
    } catch (err: any) {
      toast(err.message || 'Cannot start print job', 'error');
    }
  };

  const completePrint = async (item: QueueItem) => {
    try {
      const res = await api.post<any>(`/shops/${shopId}/queue/${item.order_id}/complete-print`);
      toast(
        `Completed ${item.anonymous_token}! Pickup code: ${res.result.short_code} · PDF purged: ${res.result.document_deleted ? 'Yes' : 'Held for batch'}`,
        'success'
      );
      await loadQueue();
    } catch (err: any) {
      toast(err.message || 'Cannot complete print job', 'error');
    }
  };

  const resumeFailed = async (item: QueueItem) => {
    try {
      await api.post(`/shops/${shopId}/queue/${item.order_id}/resume-failed`);
      toast(`Safely re-queued ${item.anonymous_token} after partial-print check.`, 'success');
      await loadQueue();
    } catch (err: any) {
      toast(err.message || 'Could not resume job', 'error');
    }
  };

  const handleOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget) return;
    try {
      await api.post(`/shops/${shopId}/queue/${overrideTarget.order_id}/override-priority`, {
        new_priority_score: Number(overrideScore),
        reason: overrideReason,
      });
      toast('Manual priority override recorded in audit log.', 'info');
      setOverrideTarget(null);
      setOverrideReason('');
      await loadQueue();
    } catch (err: any) {
      toast(err.message || 'Override failed', 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Unified Printing Queue</h1>
          <p className="text-sm text-slate-500">
            Online, walk-in, and batch segments managed fairly via Aging-Based SJF &amp; multi-printer load balancing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={shopId}
            onChange={(e) => selectShop(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            {shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">All Sources</option>
            <option value="online">Online</option>
            <option value="walkin_staff">Walk-in (Staff)</option>
            <option value="walkin_qr">Walk-in (QR)</option>
            <option value="batch">Class Batch</option>
          </select>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              await api.post(`/shops/${shopId}/queue/rebalance`);
              toast('Queue rebalanced', 'info');
              await loadQueue();
            }}
          >
            <RefreshCw className="w-3.5 h-3.5" /> Rebalance
          </Button>
        </div>
      </div>

      {/* Live Printer Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {printers.map((p) => (
          <Card key={p.id} className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-sm text-slate-900 flex items-center gap-1.5">
                <PrinterIcon className="w-4 h-4 text-blue-600" /> {p.name}
              </p>
              <p className="text-xs text-slate-500">
                {p.ppm_bw} ppm B&amp;W {p.supports_color ? `· ${p.ppm_color} ppm Color` : '· Mono'} ·{' '}
                {p.is_simulated ? 'Simulated' : 'Hardware'}
              </p>
            </div>
            <StatusBadge status={p.status} />
          </Card>
        ))}
      </div>

      {/* Unified Queue Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">Pos</th>
                <th className="px-4 py-3">Anonymous Token</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Workload</th>
                <th className="px-4 py-3">Wait / Priority</th>
                <th className="px-4 py-3">Assigned Printer</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {queue.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Queue is currently empty.
                  </td>
                </tr>
              ) : (
                queue.map((item) => (
                  <tr key={item.queue_entry_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-bold text-slate-900">
                      {item.queue_status === 'running' ? 'RUN' : `#${item.queue_position}`}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono font-bold text-slate-900">{item.anonymous_token}</span>
                      {item.batch_segment_index && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 font-semibold">
                          Seg #{item.batch_segment_index}
                        </span>
                      )}
                      {item.is_confidential && !item.confidential_released && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-white">
                          PIN Locked
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <SourceBadge source={item.source} />
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-slate-900">{item.printed_sides} sides</span>
                      <span className="text-slate-500 block">~{formatDuration(item.estimated_processing_seconds)}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span>Waited {formatDuration(item.waiting_seconds)}</span>
                      <span className="block font-mono text-[11px] text-slate-500">
                        Score: {item.priority_score.toFixed(1)} {item.manual_override ? '(Manual)' : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700">{item.assigned_printer_name}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {item.status === 'queued' && (
                        <>
                          <Button size="sm" onClick={() => void startPrint(item)}>
                            <Play className="w-3 h-3" /> Start Print
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setOverrideTarget(item)}>
                            <SlidersHorizontal className="w-3 h-3" />
                          </Button>
                        </>
                      )}
                      {item.status === 'printing' && (
                        <Button size="sm" variant="secondary" onClick={() => void completePrint(item)}>
                          <CheckCircle2 className="w-3 h-3" /> Mark Printed
                        </Button>
                      )}
                      {item.status === 'failed' && (
                        <Button size="sm" variant="danger" onClick={() => void resumeFailed(item)}>
                          <AlertTriangle className="w-3 h-3" /> Verify &amp; Resume
                        </Button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {overrideTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <Card className="max-w-md w-full p-6 space-y-4">
            <h3 className="font-bold text-slate-900">Override Priority for {overrideTarget.anonymous_token}</h3>
            <p className="text-xs text-slate-500">All manual priority overrides require a reason and are permanently logged.</p>
            <form onSubmit={handleOverride} className="space-y-3">
              <input
                type="number"
                required
                value={overrideScore}
                onChange={(e) => setOverrideScore(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                placeholder="Lower score = higher priority (e.g. -500)"
              />
              <input
                type="text"
                required
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Mandatory audit reason (e.g. Exam hall emergency)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setOverrideTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit">Apply Override</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
};

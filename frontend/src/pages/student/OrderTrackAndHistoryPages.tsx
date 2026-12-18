import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Lock,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  RotateCcw,
  Star,
  Trash2,
} from 'lucide-react';
import { Button, Card, EmptyState, SkeletonBlock, StatusBadge, formatCurrency, formatDuration } from '../../components/ui/Primitives';
import { useToast } from '../../context/ToastContext';
import { api, createWebSocketUrl } from '../../services/api';
import type { Order } from '../../types';

const STEPS = ['submitted', 'accepted', 'queued', 'printing', 'ready', 'collected'];

export const OrderTrackPage: React.FC = () => {
  const { orderId } = useParams();
  const location = useLocation();
  const { toast } = useToast();

  const [order, setOrder] = useState<Order | null>(null);
  const [qrData, setQrData] = useState<{
    qr_image_data_url: string;
    short_code: string;
    qr_payload: string;
    token_type: string;
  } | null>(null);
  const [receipt, setReceipt] = useState<any>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [loading, setLoading] = useState(true);

  const initialPin = (location.state as any)?.confidentialPin as string | undefined;

  const loadOrder = async () => {
    if (!orderId) return;
    try {
      const res = await api.get<{ order: Order }>(`/orders/${orderId}`);
      setOrder(res.order);

      if (res.order.status === 'ready' || (res.order.is_confidential && !res.order.confidential_released)) {
        const q = await api.get<any>(`/orders/${orderId}/qr`).catch(() => null);
        if (q) setQrData(q);
      } else {
        setQrData(null);
      }
    } catch (err: any) {
      toast(err.message || 'Could not load order details', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrder();
    if (!orderId) return;
    const ws = new WebSocket(createWebSocketUrl(`order:${orderId}`));
    ws.onmessage = () => void loadOrder();
    const poll = setInterval(() => void loadOrder(), 10000);
    return () => {
      ws.close();
      clearInterval(poll);
    };
  }, [orderId]);

  const handleCancel = async () => {
    if (!order) return;
    setCancelling(true);
    try {
      await api.post(`/orders/${order.id}/cancel`);
      toast('Order cancelled and encrypted document purged.', 'info');
      await loadOrder();
    } catch (err: any) {
      toast(err.message || 'Unable to cancel order.', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const loadReceipt = async () => {
    if (!order) return;
    const res = await api.get<{ receipt: any }>(`/orders/${order.id}/receipt`);
    setReceipt(res.receipt);
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    try {
      await api.post('/orders/reviews', { order_id: order.id, rating, comment });
      toast('Review submitted. Thank you!', 'success');
      setComment('');
    } catch (err: any) {
      toast(err.message || 'Could not submit review', 'error');
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-4">
        <SkeletonBlock className="h-44" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }
  if (!order) {
    return <div className="max-w-4xl mx-auto px-4 py-12 text-center text-sm text-slate-500">Order not found.</div>;
  }

  const activeIdx = STEPS.indexOf(order.status);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl font-bold font-mono text-slate-900">{order.order_code}</h1>
              <StatusBadge status={order.status} />
              <StatusBadge status={order.payment_status} />
            </div>
            <p className="text-sm text-slate-600 mt-1">
              {order.shop_name} · {order.shop_location}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void loadOrder()}>
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            {['submitted', 'accepted', 'queued'].includes(order.status) && (
              <Button variant="danger" size="sm" onClick={handleCancel} loading={cancelling}>
                Cancel Order
              </Button>
            )}
          </div>
        </div>

        {/* Progress Stepper */}
        {activeIdx >= 0 && (
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-2">
            {STEPS.map((step, i) => {
              const done = i <= activeIdx;
              return (
                <div
                  key={step}
                  className={`rounded-xl px-2.5 py-2 text-center border text-xs font-semibold capitalize ${
                    done ? 'bg-blue-50 border-blue-200 text-blue-800' : 'bg-slate-50 border-slate-200 text-slate-400'
                  }`}
                >
                  {step}
                </div>
              );
            })}
          </div>
        )}

        {order.rejection_reason && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800">
            <strong>Rejection reason:</strong> {order.rejection_reason}
          </div>
        )}

        {/* ETA & Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 rounded-xl p-4 border border-slate-100">
          <div>
            <p className="text-[11px] text-slate-500">Queue Position</p>
            <p className="font-bold text-slate-900">{order.queue_position ? `#${order.queue_position}` : '—'}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Est. Completion</p>
            <p className="font-bold text-blue-600 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {order.eta_seconds !== null && order.eta_seconds !== undefined
                ? `~${formatDuration(order.eta_seconds)}`
                : order.status === 'ready'
                  ? 'Ready now'
                  : '—'}
            </p>
            {order.eta_range_max_sec > 0 && order.status === 'queued' && (
              <p className="text-[10px] text-slate-400">
                Range: {formatDuration(order.eta_range_min_sec)}–{formatDuration(order.eta_range_max_sec)} (est.)
              </p>
            )}
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Assigned Printer</p>
            <p className="font-semibold text-xs text-slate-900 flex items-center gap-1 mt-0.5">
              <Printer className="w-3.5 h-3.5 text-slate-400" /> {order.assigned_printer_name || 'Auto-assigning'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Confirmed Price</p>
            <p className="font-bold text-slate-900">{formatCurrency(order.confirmed_price)}</p>
          </div>
        </div>

        {/* Document Security Status */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 pt-2 border-t border-slate-100">
          <span className="flex items-center gap-1.5">
            {order.document_deleted ? (
              <>
                <Trash2 className="w-4 h-4 text-emerald-600" />
                <strong className="text-emerald-700">Encrypted PDF automatically deleted</strong> after processing
              </>
            ) : (
              <>
                <Lock className="w-4 h-4 text-blue-600" />
                <span>Document stored with AES-256-GCM encryption</span>
              </>
            )}
          </span>
          <button
            type="button"
            onClick={() => void loadReceipt()}
            className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline cursor-pointer"
          >
            <Receipt className="w-3.5 h-3.5" /> View Digital Receipt
          </button>
        </div>
      </Card>

      {/* Confidential Release PIN / QR */}
      {(initialPin || (order.is_confidential && !order.confidential_released && qrData)) && (
        <Card className="p-6 border-2 border-slate-900 bg-slate-900 text-white space-y-3">
          <div className="flex items-center gap-2 text-blue-300 text-xs font-bold uppercase">
            <Lock className="w-4 h-4" /> Confidential Print Mode — Staff-Assisted Release
          </div>
          <p className="text-xs text-slate-300">
            Your PDF remains encrypted and hidden from shop staff until you verify at the counter using your release PIN or QR.
          </p>
          {initialPin && (
            <div className="inline-block rounded-xl bg-slate-800 px-4 py-2 font-mono text-xl font-bold text-emerald-400">
              Release PIN: {initialPin}
            </div>
          )}
          {qrData && qrData.token_type === 'confidential_release' && (
            <div className="flex items-center gap-4 pt-2">
              <img src={qrData.qr_image_data_url} alt="Confidential Release QR" className="w-28 h-28 rounded-xl bg-white p-1.5" />
              <div className="text-xs space-y-1">
                <p className="text-slate-400">Release Short Code:</p>
                <p className="font-mono text-lg font-bold text-white">{qrData.short_code}</p>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Ready Collection QR */}
      {order.status === 'ready' && qrData && qrData.token_type === 'collection' && (
        <Card className="p-6 border-2 border-emerald-300 bg-emerald-50 text-center space-y-3">
          <div className="inline-flex items-center gap-2 text-sm font-bold text-emerald-900">
            <QrCode className="w-5 h-5" /> Single-Use Collection QR Code
          </div>
          <p className="text-xs text-emerald-800">
            Present this QR code (or manual code) to shop staff to verify pickup. Token invalidates immediately after scan.
          </p>
          <img
            src={qrData.qr_image_data_url}
            alt="Collection QR Code"
            className="w-48 h-48 mx-auto rounded-2xl bg-white p-3 shadow-sm"
          />
          <div>
            <span className="text-xs text-emerald-800">Manual Fallback Code: </span>
            <span className="font-mono font-bold text-base text-emerald-950">{qrData.short_code}</span>
          </div>
        </Card>
      )}

      {/* Digital Receipt */}
      {receipt && (
        <Card className="p-5 space-y-2 text-xs">
          <div className="flex justify-between font-bold text-sm text-slate-900">
            <span>Digital Receipt #{receipt.receipt_number}</span>
            <span>{formatCurrency(receipt.total_amount)}</span>
          </div>
          <p className="text-slate-500">
            {receipt.shop_name} · Payment: {receipt.payment_status} ({receipt.payment_method})
          </p>
          <div className="border-t border-slate-200 pt-2 space-y-1">
            <div className="flex justify-between">
              <span>Printing ({receipt.breakdown?.printed_sides || order.printed_sides} sides)</span>
              <span>{formatCurrency(receipt.breakdown?.printing_charge ?? order.confirmed_price)}</span>
            </div>
            {(receipt.breakdown?.finishing_charge ?? 0) > 0 && (
              <div className="flex justify-between">
                <span>Finishing services</span>
                <span>{formatCurrency(receipt.breakdown.finishing_charge)}</span>
              </div>
            )}
            {(receipt.breakdown?.bulk_discount ?? 0) > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount</span>
                <span>-{formatCurrency(receipt.breakdown.bulk_discount)}</span>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Specs & Timeline */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card className="p-5 space-y-2 text-xs">
          <h2 className="font-bold text-sm text-slate-900">Print Specifications</h2>
          <div className="grid grid-cols-2 gap-y-1.5 text-slate-600 pt-1">
            <span>Document:</span>
            <span className="font-medium text-slate-900 truncate">{order.document_name || 'Walk-in/Deleted'}</span>
            <span>Colour / Sides:</span>
            <span className="font-medium text-slate-900 uppercase">
              {order.print_config.color_mode} · {order.print_config.sides}
            </span>
            <span>Copies / Pages:</span>
            <span className="font-medium text-slate-900">
              {order.print_config.copies} × {order.doc_pages}p ({order.physical_sheets} sheets)
            </span>
            <span>Paper / Layout:</span>
            <span className="font-medium text-slate-900">
              {order.print_config.paper_size} · {order.print_config.pages_per_sheet}/sheet
            </span>
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="font-bold text-sm text-slate-900">Status Timeline</h2>
          <div className="space-y-2.5">
            {(order.status_history || []).map((h, i) => (
              <div key={i} className="flex items-start gap-2.5 text-xs">
                <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900 capitalize">{h.to_status}</p>
                  {h.note && <p className="text-slate-500">{h.note}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Review after Collection */}
      {order.status === 'collected' && (
        <Card className="p-5 space-y-3">
          <h2 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
            <Star className="w-4 h-4 text-amber-500" /> Rate Your Experience at {order.shop_name}
          </h2>
          <form onSubmit={submitReview} className="flex flex-col sm:flex-row gap-3">
            <select
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              {[5, 4, 3, 2, 1].map((r) => (
                <option key={r} value={r}>
                  {r} Stars
                </option>
              ))}
            </select>
            <input
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Optional feedback on print quality & wait time..."
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
            <Button type="submit" size="sm">
              Submit Review
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
};

export const OrderHistoryPage: React.FC = () => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    api
      .get<{ orders: Order[] }>('/orders/my')
      .then((res) => setOrders(res.orders))
      .finally(() => setLoading(false));
  }, []);

  const filtered = filter ? orders.filter((o) => o.status === filter) : orders;

  const reuseConfig = (order: Order) => {
    localStorage.setItem('rsetq_last_print_config', JSON.stringify(order.print_config));
    toast('Previous print settings restored. Upload your PDF to place a fresh order (files are not retained).', 'info');
    navigate(`/student/order/new?shopId=${order.shop_id}`);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Order History</h1>
          <p className="text-sm text-slate-500">Track past orders, receipts, and safely reuse print preferences.</p>
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm bg-white"
        >
          <option value="">All Statuses</option>
          {['submitted', 'queued', 'printing', 'ready', 'collected', 'cancelled', 'rejected'].map((s) => (
            <option key={s} value={s}>
              {s.toUpperCase()}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <SkeletonBlock className="h-48" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Clock className="w-6 h-6" />}
          title="No orders match this filter"
          description="Place a new print order or select a different status filter."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((o) => (
            <Card key={o.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Link to={`/student/orders/${o.id}`} className="font-mono font-bold text-blue-700 hover:underline">
                    {o.order_code}
                  </Link>
                  <StatusBadge status={o.status} />
                  <StatusBadge status={o.payment_status} />
                </div>
                <p className="text-xs text-slate-600">
                  {o.shop_name} · {o.document_name || 'Print Job'} · {o.printed_sides} sides · {formatCurrency(o.confirmed_price)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => reuseConfig(o)}>
                  <RotateCcw className="w-3.5 h-3.5" /> Reuse Settings
                </Button>
                <Link
                  to={`/student/orders/${o.id}`}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                >
                  Details
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

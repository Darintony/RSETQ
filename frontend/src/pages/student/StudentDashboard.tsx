import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  Clock,
  FileText,
  Layers,
  Plus,
  QrCode,
  Sparkles,
  Store,
} from 'lucide-react';
import { Card, EmptyState, SkeletonBlock, StatusBadge, formatCurrency, formatDuration } from '../../components/ui/Primitives';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import type { Batch, Order, Shop } from '../../types';

export const StudentDashboard: React.FC = () => {
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get<{ orders: Order[] }>('/orders/my'),
      api.get<{ shops: Shop[] }>('/shops?available_only=true&sort_by=fastest'),
      api.get<{ batches: Batch[] }>('/batches'),
      api.get<{ unread_count: number }>('/notifications'),
    ])
      .then(([o, s, b, n]) => {
        setOrders(o.orders);
        setShops(s.shops);
        setBatches(b.batches);
        setUnread(n.unread_count);
      })
      .finally(() => setLoading(false));
  }, []);

  const activeOrders = orders.filter((o) => ['submitted', 'accepted', 'queued', 'printing', 'failed'].includes(o.status));
  const readyOrders = orders.filter((o) => o.status === 'ready');
  const recentOrders = orders.slice(0, 5);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-5">
        <SkeletonBlock className="h-24" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <SkeletonBlock className="h-44" />
          <SkeletonBlock className="h-44" />
          <SkeletonBlock className="h-44" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-7">
      {/* Welcome & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Welcome, {user?.full_name.split(' ')[0]}</h1>
          <p className="text-sm text-slate-500">
            {user?.department || 'RSET Campus'} · {user?.roll_number || user?.email}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/student/batches"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700"
          >
            <Layers className="w-4 h-4" /> Join / Create Batch
          </Link>
          <Link
            to="/student/order/new"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" /> New Print Order
          </Link>
        </div>
      </div>

      {/* Ready for Pickup Banner */}
      {readyOrders.length > 0 && (
        <Card className="p-5 bg-emerald-50 border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-emerald-950">
                {readyOrders.length} printout{readyOrders.length > 1 ? 's' : ''} ready for collection!
              </h2>
              <p className="text-xs text-emerald-800 mt-0.5">
                Order {readyOrders[0].order_code} at {readyOrders[0].shop_name} — open your single-use pickup QR code.
              </p>
            </div>
          </div>
          <Link
            to={`/student/orders/${readyOrders[0].id}`}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
          >
            View Collection QR <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </Card>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Active Orders</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{activeOrders.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Ready for Pickup</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{readyOrders.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Active Batches</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">{batches.filter((b) => b.status === 'open').length}</p>
        </Card>
        <Link to="/student/notifications" className="block">
          <Card className="p-4 hover:border-blue-300 transition-colors">
            <p className="text-xs font-medium text-slate-500 flex items-center gap-1">
              <Bell className="w-3.5 h-3.5" /> Unread Alerts
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{unread}</p>
          </Card>
        </Link>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Active & Recent Orders */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">Your Printing Orders</h2>
            <Link to="/student/orders" className="text-xs font-semibold text-blue-600 hover:underline">
              View All History →
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <EmptyState
              icon={<FileText className="w-6 h-6" />}
              title="No printing orders yet"
              description="Upload your first PDF, compare campus shops, and skip the physical queue."
              action={
                <Link
                  to="/student/order/new"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
                >
                  Place First Order
                </Link>
              }
            />
          ) : (
            <div className="space-y-3">
              {recentOrders.map((order) => (
                <Link key={order.id} to={`/student/orders/${order.id}`} className="block">
                  <Card className="p-4 hover:border-blue-300 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-bold text-slate-900">{order.order_code}</span>
                        <StatusBadge status={order.status} />
                        {order.is_confidential && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-900 text-white">
                            Confidential
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600">
                        {order.shop_name} · {order.document_name || 'Print Job'} ({order.printed_sides} sides)
                      </p>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1">
                      <span className="font-bold text-sm text-slate-900">{formatCurrency(order.confirmed_price)}</span>
                      {order.eta_seconds !== null && order.eta_seconds !== undefined ? (
                        <span className="text-xs font-medium text-blue-600 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Est. {formatDuration(order.eta_seconds)}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {order.queue_position ? `Pos #${order.queue_position}` : order.status}
                        </span>
                      )}
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Recommended Shops & Batches */}
        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-blue-600" /> Fastest Available Shops
              </h2>
              <Link to="/student/shops" className="text-xs font-semibold text-blue-600 hover:underline">
                Compare All
              </Link>
            </div>
            <div className="space-y-2.5">
              {shops.slice(0, 3).map((s) => (
                <Card key={s.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-sm text-slate-900">{s.name}</p>
                    <p className="text-xs text-slate-500 flex items-center gap-1">
                      <Store className="w-3 h-3" /> {s.distance_meters}m · ₹{s.pricing.bw_single_a4}/pg
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-emerald-600 block">
                      ~{s.live_workload.estimated_wait_minutes ?? 0}m wait
                    </span>
                    <Link
                      to={`/student/order/new?shopId=${s.id}`}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      Print here →
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Your Class Batches</h2>
              <Link to="/student/batches" className="text-xs font-semibold text-blue-600 hover:underline">
                Manage
              </Link>
            </div>
            {batches.length === 0 ? (
              <Card className="p-4 text-xs text-slate-500">
                No batches yet. Join one using a class batch code from your CR or faculty.
              </Card>
            ) : (
              <div className="space-y-2.5">
                {batches.slice(0, 3).map((b) => (
                  <Link key={b.id} to={`/student/batches/${b.id}`} className="block">
                    <Card className="p-4 hover:border-blue-300 transition-colors">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                          {b.batch_code}
                        </span>
                        <StatusBadge status={b.status} />
                      </div>
                      <p className="font-semibold text-sm text-slate-900 mt-1.5">{b.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {b.total_participants} joined · {b.approved_discount_pct}% bulk discount
                      </p>
                    </Card>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

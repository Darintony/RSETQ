import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileUp,
  Plus,
  Printer as PrinterIcon,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import { QrScannerPanel } from '../../components/qr/QrScannerPanel';
import { Button, Card, StatusBadge, formatCurrency, formatDuration } from '../../components/ui/Primitives';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import type { Order, PrintConfig, Printer } from '../../types';
import { useManagedShop } from './useManagedShop';

export const ShopWalkInPage: React.FC = () => {
  const { shops, shopId, selectShop } = useManagedShop();
  const { toast } = useToast();

  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [manualPages, setManualPages] = useState(5);
  const [docId, setDocId] = useState<string | null>(null);
  const [docName, setDocName] = useState('');
  const [markPaid, setMarkPaid] = useState(true);
  const [config, setConfig] = useState<PrintConfig>({
    color_mode: 'bw',
    copies: 1,
    sides: 'single',
    paper_size: 'A4',
    orientation: 'portrait',
    page_range: 'all',
    pages_per_sheet: 1,
    stapling: false,
    binding: false,
    lamination: false,
    notes: '',
  });
  const [walkinQr, setWalkinQr] = useState('');
  const [walkinUrl, setWalkinUrl] = useState('');
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!shopId) return;
    api
      .get<{ walkin_portal: { url: string; qr_image_data_url: string } }>(`/shops/${shopId}`)
      .then((res) => {
        setWalkinQr(res.walkin_portal.qr_image_data_url);
        setWalkinUrl(res.walkin_portal.url);
      })
      .catch(() => {});
  }, [shopId]);

  const handleUpload = async (file: File | null) => {
    if (!file) return;
    try {
      const res = await api.uploadPdf(file);
      setDocId(res.document_id);
      setDocName(`${res.filename} (${res.page_count}p)`);
      setManualPages(res.page_count);
      toast('PDF uploaded for walk-in order.', 'success');
    } catch (err: any) {
      toast(err.message || 'Upload failed', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopId) return;
    setSubmitting(true);
    try {
      const res = await api.post<{ order: Order }>('/walkin/staff-order', {
        shop_id: shopId,
        customer_name: customerName,
        customer_phone: customerPhone || undefined,
        document_id: docId || undefined,
        manual_page_count: manualPages,
        config,
        mark_paid: markPaid,
      });
      setCreatedOrder(res.order);
      toast(`Walk-in token ${res.order.walkin_token} added to unified queue!`, 'success');
    } catch (err: any) {
      toast(err.message || 'Failed to register walk-in', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Walk-In Customer Integration</h1>
          <p className="text-sm text-slate-500">
            Register counter walk-ins directly into the unified queue or display the shop self-service QR poster.
          </p>
        </div>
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
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7 p-6">
          <h2 className="font-bold text-slate-900 mb-4">Staff-Assisted Walk-In Order</h2>
          <form onSubmit={handleSubmit} className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Customer Label / Name</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Phone (optional)</label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Pages</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={manualPages}
                  onChange={(e) => setManualPages(Math.max(1, Number(e.target.value)))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Copies</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={config.copies}
                  onChange={(e) => setConfig({ ...config, copies: Math.max(1, Number(e.target.value)) })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Colour</label>
                <select
                  value={config.color_mode}
                  onChange={(e) => setConfig({ ...config, color_mode: e.target.value as 'bw' | 'color' })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="bw">B&amp;W</option>
                  <option value="color">Colour</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Sides</label>
                <select
                  value={config.sides}
                  onChange={(e) => setConfig({ ...config, sides: e.target.value as 'single' | 'double' })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="single">Single</option>
                  <option value="double">Duplex</option>
                </select>
              </div>
            </div>

            <label className="block border border-dashed border-slate-300 rounded-xl p-4 text-center cursor-pointer bg-slate-50">
              <FileUp className="w-5 h-5 text-blue-600 mx-auto mb-1" />
              <span className="text-xs font-semibold text-slate-700">
                {docName ? `Attached: ${docName}` : 'Optional: Attach customer PDF (or use manual page count)'}
              </span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => void handleUpload(e.target.files?.[0] || null)}
              />
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
              <input type="checkbox" checked={markPaid} onChange={(e) => setMarkPaid(e.target.checked)} />
              Counter payment received immediately
            </label>

            <Button type="submit" loading={submitting} className="w-full">
              Generate Token &amp; Add to Unified Queue
            </Button>
          </form>

          {createdOrder && (
            <div className="mt-5 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-emerald-800 uppercase">Token Issued</p>
                <p className="text-2xl font-mono font-extrabold text-emerald-950">{createdOrder.walkin_token}</p>
                <p className="text-xs text-emerald-800">
                  Order {createdOrder.order_code} · Queue Pos #{createdOrder.queue_position} ·{' '}
                  {formatCurrency(createdOrder.confirmed_price)}
                </p>
              </div>
              <Link to="/shop/queue" className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold">
                View Queue →
              </Link>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5 p-6 text-center space-y-4">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 bg-blue-50 px-3 py-1 rounded-full">
            <QrCode className="w-3.5 h-3.5" /> Self-Service Walk-In QR Poster
          </div>
          <h2 className="font-bold text-slate-900">Display at Shop Counter</h2>
          <p className="text-xs text-slate-500">
            Students arriving physically can scan this QR to upload their PDF without installing any app or creating an account.
          </p>
          {walkinQr && (
            <img src={walkinQr} alt="Shop Walk-in QR" className="w-52 h-52 mx-auto rounded-2xl border border-slate-200 p-2 bg-white" />
          )}
          <Link
            to={`/guest/order/${shopId}`}
            className="inline-block text-xs font-semibold text-blue-600 hover:underline break-all"
          >
            Open Guest Portal ({walkinUrl || `/guest/order/${shopId}`})
          </Link>
        </Card>
      </div>
    </div>
  );
};

export const ShopPrintersPage: React.FC = () => {
  const { shops, shopId, activeShop, selectShop } = useManagedShop();
  const { toast } = useToast();

  const [printers, setPrinters] = useState<Printer[]>([]);
  const [newPrinter, setNewPrinter] = useState({
    name: '',
    model: 'HP LaserJet Enterprise',
    ppm_bw: 38,
    ppm_color: 20,
    supports_color: true,
    supports_duplex: true,
  });
  const [isPaused, setIsPaused] = useState(false);
  const [pauseReason, setPauseReason] = useState('');
  const [delayMin, setDelayMin] = useState(0);
  const [pricingForm, setPricingForm] = useState({
    bw_single_a4: 1.5,
    bw_duplex_a4: 2.2,
    color_single_a4: 6.0,
    color_duplex_a4: 10.0,
    a3_multiplier: 2.0,
    stapling_price: 5.0,
    binding_price: 25.0,
    lamination_price: 20.0,
    bulk_discount_pct: 15.0,
    bulk_min_pages: 100,
  });

  const load = async () => {
    if (!shopId) return;
    const res = await api.get<{ printers: Printer[] }>(`/shops/${shopId}/printers`);
    setPrinters(res.printers);
  };

  useEffect(() => {
    if (activeShop) {
      setIsPaused(activeShop.is_paused);
      setPauseReason(activeShop.pause_reason || '');
      setDelayMin(activeShop.expected_delay_minutes);
      setPricingForm(activeShop.pricing);
    }
    void load();
  }, [shopId, activeShop]);

  const setPrinterStatus = async (printerId: string, status: Printer['status'], reason: string) => {
    try {
      const res = await api.put<any>(`/shops/${shopId}/printers/${printerId}/status`, { status, reason });
      if (res.recovery) {
        toast(
          `Failure recovery triggered: ${res.recovery.reassigned_waiting_count} queued job(s) reassigned & ETAs updated.`,
          'info'
        );
      } else {
        toast(`Printer marked ${status}. Queue rebalanced.`, 'success');
      }
      await load();
    } catch (err: any) {
      toast(err.message || 'Status update failed', 'error');
    }
  };

  const addPrinter = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post(`/shops/${shopId}/printers`, newPrinter);
      toast('Simulated printer added to shop.', 'success');
      setNewPrinter({ ...newPrinter, name: '' });
      await load();
    } catch (err: any) {
      toast(err.message || 'Failed to add printer', 'error');
    }
  };

  const saveAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.put(`/shops/${shopId}/availability`, {
      is_paused: isPaused,
      pause_reason: pauseReason || null,
      expected_delay_minutes: delayMin,
      max_queue_capacity: 100,
    });
    toast('Shop availability updated.', 'success');
  };

  const savePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.put(`/shops/${shopId}/pricing`, pricingForm);
    toast('Shop pricing rules updated.', 'success');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Printers, Availability &amp; Pricing</h1>
          <p className="text-sm text-slate-500">
            Simulated printer controls support live failure recovery &amp; automatic queue reassignment.
          </p>
        </div>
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
      </div>

      {/* Printers List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {printers.map((p) => (
          <Card key={p.id} className="p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <PrinterIcon className="w-4 h-4 text-blue-600" /> {p.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {p.model} · {p.ppm_bw} ppm B&amp;W {p.supports_color ? `/ ${p.ppm_color} ppm Color` : ''} ·{' '}
                  {p.total_pages_printed} sides printed
                </p>
              </div>
              <StatusBadge status={p.status} />
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
              {p.status !== 'available' && (
                <Button size="sm" onClick={() => void setPrinterStatus(p.id, 'available', 'Restored online')}>
                  <RefreshCw className="w-3.5 h-3.5" /> Restore Available
                </Button>
              )}
              {p.status === 'available' || p.status === 'printing' ? (
                <>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => void setPrinterStatus(p.id, 'error', 'Simulated jam / hardware fault')}
                  >
                    <AlertTriangle className="w-3.5 h-3.5" /> Simulate Failure
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void setPrinterStatus(p.id, 'paper_shortage', 'Paper tray empty')}
                  >
                    Paper Shortage
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void setPrinterStatus(p.id, 'maintenance', 'Routine toner service')}
                  >
                    Maintenance
                  </Button>
                </>
              ) : null}
            </div>
          </Card>
        ))}
      </div>

      {/* Add Printer + Availability + Pricing */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-5 space-y-3">
          <h2 className="font-bold text-slate-900">Add Simulated Printer</h2>
          <form onSubmit={addPrinter} className="space-y-3 text-sm">
            <input
              type="text"
              required
              placeholder="Printer Name (e.g. Ricoh Pro #3)"
              value={newPrinter.name}
              onChange={(e) => setNewPrinter({ ...newPrinter, name: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={newPrinter.ppm_bw}
                onChange={(e) => setNewPrinter({ ...newPrinter, ppm_bw: Number(e.target.value) })}
                className="rounded-xl border border-slate-300 px-3 py-2"
                placeholder="B&W PPM"
              />
              <input
                type="number"
                value={newPrinter.ppm_color}
                onChange={(e) => setNewPrinter({ ...newPrinter, ppm_color: Number(e.target.value) })}
                className="rounded-xl border border-slate-300 px-3 py-2"
                placeholder="Color PPM"
              />
            </div>
            <div className="flex gap-4 text-xs">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={newPrinter.supports_color}
                  onChange={(e) => setNewPrinter({ ...newPrinter, supports_color: e.target.checked })}
                />
                Color
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={newPrinter.supports_duplex}
                  onChange={(e) => setNewPrinter({ ...newPrinter, supports_duplex: e.target.checked })}
                />
                Duplex
              </label>
            </div>
            <Button type="submit" size="sm" className="w-full">
              <Plus className="w-3.5 h-3.5" /> Add Printer
            </Button>
          </form>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="font-bold text-slate-900">Shop Availability Controls</h2>
          <form onSubmit={saveAvailability} className="space-y-3 text-sm">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input type="checkbox" checked={isPaused} onChange={(e) => setIsPaused(e.target.checked)} />
              Temporarily pause incoming orders
            </label>
            <input
              type="text"
              value={pauseReason}
              onChange={(e) => setPauseReason(e.target.value)}
              placeholder="Pause reason (e.g. Lunch break till 1:30 PM)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Expected Delay Buffer (mins)</label>
              <input
                type="number"
                min={0}
                max={180}
                value={delayMin}
                onChange={(e) => setDelayMin(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <Button type="submit" size="sm" className="w-full">
              Save Availability
            </Button>
          </form>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="font-bold text-slate-900">Pricing Rates (INR)</h2>
          <form onSubmit={savePricing} className="space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <label>
                B&amp;W Single A4
                <input
                  type="number"
                  step="0.1"
                  value={pricingForm.bw_single_a4}
                  onChange={(e) => setPricingForm({ ...pricingForm, bw_single_a4: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 mt-0.5"
                />
              </label>
              <label>
                B&amp;W Duplex A4
                <input
                  type="number"
                  step="0.1"
                  value={pricingForm.bw_duplex_a4}
                  onChange={(e) => setPricingForm({ ...pricingForm, bw_duplex_a4: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 mt-0.5"
                />
              </label>
              <label>
                Color Single A4
                <input
                  type="number"
                  step="0.1"
                  value={pricingForm.color_single_a4}
                  onChange={(e) => setPricingForm({ ...pricingForm, color_single_a4: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 mt-0.5"
                />
              </label>
              <label>
                Binding Charge
                <input
                  type="number"
                  step="1"
                  value={pricingForm.binding_price}
                  onChange={(e) => setPricingForm({ ...pricingForm, binding_price: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 mt-0.5"
                />
              </label>
            </div>
            <Button type="submit" size="sm" className="w-full mt-2">
              Update Rates
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
};

export const ShopScannerPage: React.FC = () => {
  const { shops, shopId, selectShop } = useManagedShop();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ verified: boolean; message: string; order?: Order; document_deleted?: boolean } | null>(null);

  const verifyPayload = async (qrPayload: string) => {
    setLoading(true);
    try {
      const res = await api.post<any>('/orders/verify-qr', { qr_payload: qrPayload });
      setResult(res);
      toast(res.message, 'success');
    } catch (err: any) {
      setResult({ verified: false, message: err.message || 'Verification failed' });
      toast(err.message || 'Verification failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const verifyShortCode = async (shortCode: string) => {
    setLoading(true);
    try {
      const res = await api.post<any>('/orders/verify-qr', { short_code: shortCode, shop_id: shopId });
      setResult(res);
      toast(res.message, 'success');
    } catch (err: any) {
      setResult({ verified: false, message: err.message || 'Verification failed' });
      toast(err.message || 'Verification failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">QR Collection Verification</h1>
          <p className="text-sm text-slate-500">
            Verify single-use student pickup QR tokens or manual codes. Replay attempts are automatically blocked.
          </p>
        </div>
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
      </div>

      {result && (
        <Card
          className={`p-5 flex items-start gap-3 ${
            result.verified ? 'bg-emerald-50 border-emerald-200 text-emerald-950' : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {result.verified ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" /> : <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />}
          <div className="text-sm space-y-1">
            <p className="font-bold">{result.message}</p>
            {result.order && (
              <p className="text-xs">
                Order {result.order.order_code} · Amount: {formatCurrency(result.order.confirmed_price)} · Payment:{' '}
                {result.order.payment_status} · Encrypted File Purged: {result.order.document_deleted ? 'Yes' : 'No'}
              </p>
            )}
          </div>
        </Card>
      )}

      <QrScannerPanel onVerifyPayload={verifyPayload} onVerifyShortCode={verifyShortCode} loading={loading} />
    </div>
  );
};

export const ShopAnalyticsPage: React.FC = () => {
  const { shops, shopId, selectShop } = useManagedShop();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    if (!shopId) return;
    api.get(`/shops/${shopId}/analytics?days=${days}`).then(setData).catch(() => {});
  }, [shopId, days]);

  const downloadCsv = async () => {
    const token = localStorage.getItem('rsetq_token');
    const res = await fetch(api.exportShopCsvUrl(shopId), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rsetq_shop_${shopId}_analytics.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Shop Operational Analytics</h1>
          <p className="text-sm text-slate-500">Live metrics computed directly from persisted shop orders and printer logs.</p>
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
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value={1}>Last 24 hours</option>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
          </select>
          <Button size="sm" variant="outline" onClick={() => void downloadCsv()}>
            <Download className="w-4 h-4" /> Export CSV
          </Button>
        </div>
      </div>

      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-4">
              <p className="text-xs text-slate-500">Confirmed Paid Revenue</p>
              <p className="text-2xl font-bold text-emerald-600 mt-1">
                {formatCurrency(data.summary.confirmed_paid_revenue)}
              </p>
              <p className="text-[11px] text-slate-400">
                Est. pipeline value: {formatCurrency(data.summary.estimated_order_value)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Total Orders</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{data.summary.total_orders}</p>
              <p className="text-[11px] text-slate-400">Cancel rate: {data.summary.cancellation_rate_pct}%</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Avg Wait / Print Time</p>
              <p className="text-xl font-bold text-blue-600 mt-1">
                {formatDuration(data.summary.avg_wait_seconds)} / {formatDuration(data.summary.avg_processing_seconds)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Volume (Sides / Sheets)</p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {data.summary.total_printed_sides} / {data.summary.total_physical_sheets}
              </p>
              <p className="text-[11px] text-slate-400">Batches: {data.summary.batch_count}</p>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="p-5 space-y-3">
              <h2 className="font-bold text-slate-900 text-sm">Orders by Source (Online vs Walk-in vs Batch)</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.source_breakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="source" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#2563eb" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5 space-y-3">
              <h2 className="font-bold text-slate-900 text-sm">Peak Operating Hours</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.peak_hours}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="hour" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="orders" fill="#0f172a" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
};

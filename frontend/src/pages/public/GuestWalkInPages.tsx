import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, FileUp, QrCode, RefreshCw, ShieldCheck } from 'lucide-react';
import { PdfPreviewer } from '../../components/pdf/PdfPreviewer';
import { Button, Card, StatusBadge, formatCurrency, formatDuration } from '../../components/ui/Primitives';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import type { Order, PrintConfig, Shop } from '../../types';

export const GuestOrderPage: React.FC = () => {
  const { shopId } = useParams();
  const { toast } = useToast();

  const [shop, setShop] = useState<Shop | null>(null);
  const [walkinQr, setWalkinQr] = useState<string>('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploadedDoc, setUploadedDoc] = useState<{
    document_id: string;
    filename: string;
    page_count: number;
    guest_session_token: string;
  } | null>(null);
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
  const [estimate, setEstimate] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<{
    order: Order;
    walkin_token: string;
    tracking_path: string;
  } | null>(null);

  useEffect(() => {
    if (!shopId) return;
    api
      .get<{ shop: Shop; walkin_portal: { qr_image_data_url: string } }>(`/shops/${shopId}`)
      .then((res) => {
        setShop(res.shop);
        setWalkinQr(res.walkin_portal.qr_image_data_url);
      })
      .catch((err) => toast(err.message || 'Shop not found', 'error'));
  }, [shopId]);

  useEffect(() => {
    if (!shopId || !uploadedDoc) return;
    api
      .post('/orders/estimate-cost', {
        shop_id: shopId,
        document_id: uploadedDoc.document_id,
        config,
      })
      .then(setEstimate)
      .catch(() => {});
  }, [shopId, uploadedDoc, config]);

  const handleFileChange = async (selectedFile: File | null) => {
    if (!selectedFile) return;
    setFile(selectedFile);
    try {
      const res = await api.uploadPdf(selectedFile);
      if (res.guest_session_token) {
        setUploadedDoc({
          document_id: res.document_id,
          filename: res.filename,
          page_count: res.page_count,
          guest_session_token: res.guest_session_token,
        });
        toast(`Encrypted & inspected (${res.page_count} pages)`, 'success');
      }
    } catch (err: any) {
      toast(err.message || 'PDF upload failed', 'error');
      setFile(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopId || !uploadedDoc) return;
    setSubmitting(true);
    try {
      const res = await api.post<{ order: Order; walkin_token: string; tracking_path: string }>('/walkin/guest-order', {
        shop_id: shopId,
        document_id: uploadedDoc.document_id,
        guest_name: guestName,
        guest_phone: guestPhone || undefined,
        guest_session_token: uploadedDoc.guest_session_token,
        config,
      });
      setSubmittedResult(res);
      toast(`Walk-in order ${res.walkin_token} submitted!`, 'success');
    } catch (err: any) {
      toast(err.message || 'Submission failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedResult) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12">
        <Card className="p-7 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Walk-In Order Submitted</h1>
          <p className="text-sm text-slate-600">
            Show your walk-in token at <strong>{shop?.name}</strong> and track live progress using your private link.
          </p>
          <div className="rounded-2xl bg-slate-900 text-white p-5">
            <p className="text-xs text-slate-400 uppercase tracking-wider">Temporary Walk-In Token</p>
            <p className="text-3xl font-mono font-extrabold text-blue-400 mt-1">{submittedResult.walkin_token}</p>
            <p className="text-xs text-slate-300 mt-2">
              Order ID: {submittedResult.order.order_code} · Amount: {formatCurrency(submittedResult.order.confirmed_price)}
            </p>
          </div>
          <Link
            to={submittedResult.tracking_path}
            className="block w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm"
          >
            Open Live Guest Tracking →
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-blue-600">Self-Service Walk-In Portal</span>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">{shop ? shop.name : 'Loading Shop...'}</h1>
          <p className="text-sm text-slate-500">No account required. Upload your PDF directly into the unified shop queue.</p>
        </div>
        {walkinQr && (
          <div className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl p-2.5">
            <img src={walkinQr} alt="Shop Walk-in QR" className="w-14 h-14 rounded" />
            <div className="text-xs text-slate-600">
              <p className="font-semibold text-slate-900">Shop QR Poster</p>
              <p>Scan on mobile to open this portal</p>
            </div>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-5">
          <Card className="p-5 space-y-4">
            <h2 className="font-semibold text-slate-900">1. Guest Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Your Name *"
                className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
              <input
                type="tel"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                placeholder="Phone (optional)"
                className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>

            <h2 className="font-semibold text-slate-900 pt-2">2. Upload Encrypted PDF</h2>
            <label className="block border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-2xl p-6 text-center cursor-pointer bg-slate-50">
              <FileUp className="w-7 h-7 text-blue-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800">
                {uploadedDoc ? `${uploadedDoc.filename} (${uploadedDoc.page_count} pages)` : 'Click to select PDF document'}
              </p>
              <p className="text-xs text-slate-500 mt-1">AES-256-GCM encrypted & auto-deleted after printing</p>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => void handleFileChange(e.target.files?.[0] || null)}
              />
            </label>
          </Card>

          {file && <PdfPreviewer file={file} />}
        </div>

        <div className="lg:col-span-5 space-y-5">
          <Card className="p-5 space-y-4">
            <h2 className="font-semibold text-slate-900">3. Print Preferences</h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Colour</label>
                <select
                  value={config.color_mode}
                  onChange={(e) => setConfig({ ...config, color_mode: e.target.value as 'bw' | 'color' })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="bw">Black &amp; White</option>
                  {shop?.supported_services.includes('color') && <option value="color">Colour</option>}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Copies</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={config.copies}
                  onChange={(e) => setConfig({ ...config, copies: Math.max(1, Number(e.target.value)) })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Sides</label>
                <select
                  value={config.sides}
                  onChange={(e) => setConfig({ ...config, sides: e.target.value as 'single' | 'double' })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="single">Single-sided</option>
                  {shop?.supported_services.includes('duplex') && <option value="double">Double-sided</option>}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Page Range</label>
                <input
                  type="text"
                  value={config.page_range}
                  onChange={(e) => setConfig({ ...config, page_range: e.target.value })}
                  placeholder="all or 1-5"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
            </div>

            {estimate && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Selected Pages / Sides / Sheets</span>
                  <span className="font-semibold">
                    {estimate.selected_pages}p / {estimate.printed_sides} sides / {estimate.physical_sheets} sheets
                  </span>
                </div>
                <div className="flex justify-between text-sm font-bold text-slate-900 pt-1 border-t border-slate-200">
                  <span>Confirmed Estimate</span>
                  <span>{formatCurrency(estimate.breakdown.final_amount)}</span>
                </div>
              </div>
            )}

            <Button type="submit" loading={submitting} disabled={!uploadedDoc || !guestName.trim()} className="w-full">
              Submit Walk-In Order
            </Button>
          </Card>
        </div>
      </form>
    </div>
  );
};

export const GuestTrackPage: React.FC = () => {
  const { orderCode } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchOrder = async () => {
    if (!orderCode || !token) {
      setError('Missing order code or tracking token.');
      return;
    }
    try {
      const res = await api.get<{ order: Order }>(`/walkin/guest-track/${orderCode}?token=${encodeURIComponent(token)}`);
      setOrder(res.order);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Could not load guest order.');
    }
  };

  useEffect(() => {
    void fetchOrder();
    const id = setInterval(() => void fetchOrder(), 8000);
    return () => clearInterval(id);
  }, [orderCode, token]);

  if (error) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12">
        <Card className="p-6 text-center text-red-700 bg-red-50 border-red-200">{error}</Card>
      </div>
    );
  }
  if (!order) {
    return <div className="max-w-lg mx-auto px-4 py-12 text-center text-sm text-slate-500">Loading guest order...</div>;
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-10 space-y-5">
      <Card className="p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-mono text-slate-500">Walk-In Token: {order.walkin_token}</p>
            <h1 className="text-xl font-bold text-slate-900 mt-0.5">{order.order_code}</h1>
            <p className="text-xs text-slate-500">{order.shop_name}</p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={order.status} />
            <button onClick={() => void fetchOrder()} className="p-2 rounded-lg hover:bg-slate-100" title="Refresh">
              <RefreshCw className="w-4 h-4 text-slate-600" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 bg-slate-50 rounded-xl p-3 text-center">
          <div>
            <p className="text-[11px] text-slate-500">Queue Pos</p>
            <p className="font-bold text-slate-900">{order.queue_position ? `#${order.queue_position}` : '—'}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Est. Time</p>
            <p className="font-bold text-blue-600 flex items-center justify-center gap-1">
              <Clock className="w-3.5 h-3.5" /> {formatDuration(order.eta_seconds)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Pay at Counter</p>
            <p className="font-bold text-slate-900">{formatCurrency(order.confirmed_price)}</p>
          </div>
        </div>

        {order.status === 'ready' && order.collection_qr_image && (
          <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-5 text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800">
              <QrCode className="w-4 h-4" /> Ready for Pickup — Show QR at Counter
            </div>
            <img src={order.collection_qr_image} alt="Collection QR" className="w-44 h-44 mx-auto rounded-xl bg-white p-2 shadow-xs" />
            <p className="text-xs text-emerald-900">
              Manual Fallback Code: <span className="font-mono font-bold text-sm">{order.collection_short_code}</span>
            </p>
          </div>
        )}

        <div className="flex items-center gap-2 text-xs text-slate-500 pt-2 border-t border-slate-100">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Expiring guest tracking link. Encrypted document is automatically deleted after printing.</span>
        </div>
      </Card>
    </div>
  );
};

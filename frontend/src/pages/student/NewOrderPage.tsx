import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Lock,
  Sparkles,
  Store,
} from 'lucide-react';
import { PdfPreviewer } from '../../components/pdf/PdfPreviewer';
import { Button, Card, formatCurrency, formatDuration } from '../../components/ui/Primitives';
import { useToast } from '../../context/ToastContext';
import { ApiError, api } from '../../services/api';
import type { Order, PrintConfig, Shop } from '../../types';

const DEFAULT_CONFIG: PrintConfig = {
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
};

export const NewOrderPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [shops, setShops] = useState<Shop[]>([]);
  const [selectedShopId, setSelectedShopId] = useState<string>(searchParams.get('shopId') || '');
  const [recMode, setRecMode] = useState<'balanced' | 'fastest' | 'cheapest' | 'nearest'>('balanced');
  const [recommendations, setRecommendations] = useState<any[]>([]);

  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [docMeta, setDocMeta] = useState<{
    document_id: string;
    filename: string;
    page_count: number;
    file_size_bytes: number;
  } | null>(null);

  const [config, setConfig] = useState<PrintConfig>(() => {
    const saved = localStorage.getItem('rsetq_last_print_config');
    if (saved) {
      try {
        return { ...DEFAULT_CONFIG, ...JSON.parse(saved) };
      } catch {
        return DEFAULT_CONFIG;
      }
    }
    return DEFAULT_CONFIG;
  });

  const [isConfidential, setIsConfidential] = useState(false);
  const [releasePin, setReleasePin] = useState('');
  const [estimate, setEstimate] = useState<any>(null);
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  useEffect(() => {
    api.get<{ shops: Shop[] }>('/shops').then((res) => {
      setShops(res.shops);
      if (!selectedShopId && res.shops.length > 0) {
        const avail = res.shops.find((s) => s.is_available_now) || res.shops[0];
        setSelectedShopId(avail.id);
      }
    });
  }, []);

  useEffect(() => {
    const pages = docMeta?.page_count || 10;
    api
      .post<{ recommendations: any[] }>('/shops/recommend', {
        mode: recMode,
        total_pages: pages,
        config,
      })
      .then((res) => setRecommendations(res.recommendations))
      .catch(() => {});
  }, [recMode, docMeta?.page_count, config]);

  useEffect(() => {
    if (!selectedShopId) return;
    setEstimateError(null);
    api
      .post('/orders/estimate-cost', {
        shop_id: selectedShopId,
        document_id: docMeta?.document_id || undefined,
        manual_page_count: docMeta ? undefined : 1,
        config,
      })
      .then(setEstimate)
      .catch((err: any) => {
        setEstimate(null);
        setEstimateError(err.message);
      });
  }, [selectedShopId, docMeta, config]);

  const selectedShop = shops.find((s) => s.id === selectedShopId) || null;
  const supported = new Set(selectedShop?.supported_services || []);

  const handleFileSelect = async (selectedFile: File | null) => {
    if (!selectedFile) return;
    setFile(selectedFile);
    setUploading(true);
    try {
      const res = await api.uploadPdf(selectedFile);
      setDocMeta(res);
      toast(`Uploaded & AES-256 encrypted (${res.page_count} pages)`, 'success');
    } catch (err: any) {
      toast(err.message || 'Invalid PDF upload.', 'error');
      setFile(null);
      setDocMeta(null);
    } finally {
      setUploading(false);
    }
  };

  const submitOrder = async (confirmDuplicate = false) => {
    if (!selectedShopId || !docMeta) {
      toast('Please upload a PDF document and choose a shop.', 'error');
      return;
    }
    setSubmitting(true);
    setDuplicateWarning(null);
    try {
      localStorage.setItem('rsetq_last_print_config', JSON.stringify(config));
      const res = await api.post<{ order: Order }>('/orders', {
        shop_id: selectedShopId,
        document_id: docMeta.document_id,
        config,
        is_confidential: isConfidential,
        release_pin: isConfidential && releasePin.trim().length >= 4 ? releasePin.trim() : undefined,
        confirm_duplicate: confirmDuplicate,
      });
      toast(`Order ${res.order.order_code} submitted!`, 'success');
      navigate(`/student/orders/${res.order.id}`, {
        state: { confidentialPin: res.order.confidential_release_pin },
      });
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 409 && err.detail?.duplicate_warning) {
        setDuplicateWarning(err.detail.message);
      } else {
        toast(err.message || 'Failed to place order.', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Place New Printing Order</h1>
        <p className="text-sm text-slate-500">
          Upload an encrypted PDF, preview pages, compare campus shops, and get a real-time ETA.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Upload + Preview + Shop Picker */}
        <div className="lg:col-span-7 space-y-6">
          {/* 1. PDF Upload */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900">1. Upload PDF Document</h2>
              {docMeta && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                  <Lock className="w-3 h-3" /> AES-256 Encrypted · {docMeta.page_count} pages
                </span>
              )}
            </div>

            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleFileSelect(e.dataTransfer.files?.[0] || null);
              }}
              className="block border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-2xl p-6 text-center cursor-pointer bg-slate-50 transition-colors"
            >
              <FileUp className="w-8 h-8 text-blue-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800">
                {uploading
                  ? 'Validating & encrypting PDF...'
                  : docMeta
                    ? `${docMeta.filename} (${(docMeta.file_size_bytes / 1024).toFixed(1)} KB)`
                    : 'Drag & drop PDF here, or click to browse'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                PDFs only (max 25 MB). Automatically deleted after printing completes.
              </p>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => void handleFileSelect(e.target.files?.[0] || null)}
              />
            </label>

            {file && <PdfPreviewer file={file} />}
          </Card>

          {/* 2. Shop Selection & Smart Recommendations */}
          <Card className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="font-bold text-slate-900 flex items-center gap-1.5">
                <Store className="w-4 h-4 text-blue-600" /> 2. Choose Printing Shop
              </h2>
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                {(['balanced', 'fastest', 'cheapest', 'nearest'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setRecMode(m)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                      recMode === m ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              {shops.map((shop) => {
                const rec = recommendations.find((r) => r.shop.id === shop.id);
                const isSelected = shop.id === selectedShopId;
                return (
                  <button
                    key={shop.id}
                    type="button"
                    onClick={() => setSelectedShopId(shop.id)}
                    className={`w-full text-left p-4 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-100'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-slate-900">{shop.name}</span>
                          {rec && recommendations[0]?.shop.id === shop.id && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-blue-600 text-white px-2 py-0.5 rounded-full">
                              <Sparkles className="w-2.5 h-2.5" /> Recommended
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {shop.location} · {shop.distance_meters}m away
                        </p>
                        {rec && <p className="text-[11px] text-blue-700 font-medium mt-1">{rec.reason_labels[0]}</p>}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold text-slate-900">
                          {rec ? formatCurrency(rec.estimated_cost) : `₹${shop.pricing.bw_single_a4}/pg`}
                        </p>
                        <p className="text-xs text-emerald-700 font-semibold">
                          {shop.is_available_now
                            ? `~${shop.live_workload.estimated_wait_minutes ?? 0}m wait`
                            : 'Unavailable'}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Right: Print Configuration + Transparent Cost Summary */}
        <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-20">
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900">3. Print Configuration</h2>
              <button
                type="button"
                onClick={() => setConfig(DEFAULT_CONFIG)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Reset defaults
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Colour Mode</label>
                <select
                  value={config.color_mode}
                  onChange={(e) => setConfig({ ...config, color_mode: e.target.value as 'bw' | 'color' })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="bw">Black &amp; White</option>
                  {supported.has('color') && <option value="color">Colour</option>}
                </select>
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
                <label className="block text-xs font-semibold text-slate-600 mb-1">Printing Sides</label>
                <select
                  value={config.sides}
                  onChange={(e) => setConfig({ ...config, sides: e.target.value as 'single' | 'double' })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="single">Single-sided</option>
                  {supported.has('duplex') && <option value="double">Double-sided (Duplex)</option>}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Paper Size</label>
                <select
                  value={config.paper_size}
                  onChange={(e) => setConfig({ ...config, paper_size: e.target.value as 'A4' | 'A3' | 'Letter' })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="A4">A4</option>
                  <option value="Letter">Letter</option>
                  {supported.has('a3') && <option value="A3">A3</option>}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Orientation</label>
                <select
                  value={config.orientation}
                  onChange={(e) => setConfig({ ...config, orientation: e.target.value as 'portrait' | 'landscape' })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Pages / Sheet</label>
                <select
                  value={config.pages_per_sheet}
                  onChange={(e) => setConfig({ ...config, pages_per_sheet: Number(e.target.value) as 1 | 2 | 4 })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value={1}>1 page / sheet</option>
                  <option value={2}>2 pages / sheet</option>
                  <option value={4}>4 pages / sheet</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Page Range</label>
              <input
                type="text"
                value={config.page_range}
                onChange={(e) => setConfig({ ...config, page_range: e.target.value })}
                placeholder="all or 1-5, 8, 10-12"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {/* Finishing Options */}
            <div className="flex flex-wrap gap-3 pt-1 text-xs font-medium text-slate-700">
              {supported.has('stapling') && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.stapling}
                    onChange={(e) => setConfig({ ...config, stapling: e.target.checked })}
                  />
                  Stapling (+₹{selectedShop?.pricing.stapling_price})
                </label>
              )}
              {supported.has('binding') && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.binding}
                    onChange={(e) => setConfig({ ...config, binding: e.target.checked })}
                  />
                  Spiral Binding (+₹{selectedShop?.pricing.binding_price})
                </label>
              )}
              {supported.has('lamination') && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.lamination}
                    onChange={(e) => setConfig({ ...config, lamination: e.target.checked })}
                  />
                  Lamination (+₹{selectedShop?.pricing.lamination_price})
                </label>
              )}
            </div>

            <textarea
              rows={2}
              value={config.notes}
              onChange={(e) => setConfig({ ...config, notes: e.target.value })}
              placeholder="Optional instructions for shop staff (e.g. thick cover sheet)..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />

            {/* Confidential Mode */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isConfidential}
                  onChange={(e) => setIsConfidential(e.target.checked)}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <span className="font-semibold text-slate-900 flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-blue-600" /> Confidential Print Mode (Staff-Assisted PIN Release)
                  </span>
                  <p className="text-slate-500 mt-0.5">
                    Document stays encrypted until you verify your PIN/QR in person at the shop counter.
                  </p>
                </div>
              </label>
              {isConfidential && (
                <input
                  type="text"
                  maxLength={8}
                  value={releasePin}
                  onChange={(e) => setReleasePin(e.target.value)}
                  placeholder="Optional 4-8 digit release PIN (auto-generated if blank)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs bg-white font-mono"
                />
              )}
            </div>
          </Card>

          {/* Cost Breakdown Card */}
          <Card className="p-5 space-y-3">
            <h3 className="font-bold text-slate-900">4. Cost &amp; Workload Summary</h3>
            {estimateError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{estimateError}</p>
            )}
            {estimate && (
              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Document pages selected</span>
                  <span className="font-semibold text-slate-900">{estimate.selected_pages} pages</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Total printed sides / Physical sheets</span>
                  <span className="font-semibold text-slate-900">
                    {estimate.printed_sides} sides / {estimate.physical_sheets} sheets
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Printing charge</span>
                  <span>{formatCurrency(estimate.breakdown.printing_charge)}</span>
                </div>
                {estimate.breakdown.finishing_charge > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Finishing (stapling / binding / lamination)</span>
                    <span>{formatCurrency(estimate.breakdown.finishing_charge)}</span>
                  </div>
                )}
                {estimate.breakdown.bulk_discount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>{estimate.breakdown.discount_label || 'Bulk Discount'}</span>
                    <span>-{formatCurrency(estimate.breakdown.bulk_discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200">
                  <span>Confirmed Amount (Pay at Counter)</span>
                  <span>{formatCurrency(estimate.breakdown.final_amount)}</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Est. print duration: ~{formatDuration(estimate.estimated_processing_seconds)} (+ current queue wait)
                </p>
              </div>
            )}

            {duplicateWarning && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-2">
                <div className="flex items-start gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>{duplicateWarning}</span>
                </div>
                <Button size="sm" variant="secondary" onClick={() => void submitOrder(true)} loading={submitting}>
                  Yes, Submit Repeat Order Anyway
                </Button>
              </div>
            )}

            <Button
              onClick={() => void submitOrder(false)}
              loading={submitting}
              disabled={!docMeta || !selectedShopId || !!estimateError}
              className="w-full"
            >
              <CheckCircle2 className="w-4 h-4" /> Confirm &amp; Submit Order
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
};

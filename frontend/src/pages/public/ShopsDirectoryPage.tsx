import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Compass, Filter, MapPin, Printer, QrCode, Sparkles, Star, Store } from 'lucide-react';
import { Button, Card, EmptyState, SkeletonBlock, StatusBadge } from '../../components/ui/Primitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import type { Shop } from '../../types';

interface RecommendationResult {
  shop: Shop;
  estimated_cost: number;
  estimated_wait_minutes: number;
  distance_meters: number;
  score: number;
  reason_labels: string[];
}

export const ShopsDirectoryPage: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();

  const [shops, setShops] = useState<Shop[]>([]);
  const [recs, setRecs] = useState<RecommendationResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<'distance' | 'price' | 'fastest'>('distance');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [serviceFilter, setServiceFilter] = useState('');
  const [recMode, setRecMode] = useState<'balanced' | 'fastest' | 'cheapest' | 'nearest'>('balanced');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);

  const loadShops = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ sort_by: sortBy });
      if (availableOnly) params.set('available_only', 'true');
      if (serviceFilter) params.set('service', serviceFilter);
      if (coords) {
        params.set('user_lat', String(coords.lat));
        params.set('user_lng', String(coords.lng));
      }
      const res = await api.get<{ shops: Shop[] }>(`/shops?${params.toString()}`);
      setShops(res.shops);
    } catch (err: any) {
      toast(err.message || 'Could not load printing shops.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadRecommendations = async () => {
    try {
      const res = await api.post<{ recommendations: RecommendationResult[] }>('/shops/recommend', {
        mode: recMode,
        total_pages: 10,
        config: {
          color_mode: serviceFilter === 'color' ? 'color' : 'bw',
          copies: 1,
          sides: serviceFilter === 'duplex' ? 'double' : 'single',
          paper_size: serviceFilter === 'a3' ? 'A3' : 'A4',
          binding: serviceFilter === 'binding',
          lamination: serviceFilter === 'lamination',
        },
        user_lat: coords?.lat,
        user_lng: coords?.lng,
      });
      setRecs(res.recommendations);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    void loadShops();
  }, [sortBy, availableOnly, serviceFilter, coords]);

  useEffect(() => {
    void loadRecommendations();
  }, [recMode, serviceFilter, coords]);

  const requestLocation = () => {
    if (!navigator.geolocation) {
      toast('Geolocation is not supported in this browser; using configured campus coordinates.', 'info');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        toast('Updated distances using your current location.', 'success');
      },
      () => toast('Location permission declined. Using configured RSET campus distances.', 'info')
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Campus Printing Shops</h1>
          <p className="text-sm text-slate-600 mt-1">
            Compare live queue workloads, pricing, supported services, and distances. Demonstration shops are clearly labeled.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={requestLocation}>
          <Compass className="w-4 h-4" /> {coords ? 'Location Active' : 'Use My Location'}
        </Button>
      </div>

      {/* Smart Recommendation Strip */}
      <Card className="p-5 bg-gradient-to-r from-slate-900 to-blue-950 text-white border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300">
              <Sparkles className="w-3.5 h-3.5" /> Smart Shop Recommendation Engine
            </div>
            <h2 className="text-lg font-bold mt-1">Best match for a standard 10-page document</h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['balanced', 'fastest', 'cheapest', 'nearest'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setRecMode(m)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer transition-colors ${
                  recMode === m ? 'bg-blue-600 text-white' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {recs.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
            {recs.slice(0, 3).map((r, i) => (
              <div key={r.shop.id} className="rounded-xl bg-white/10 border border-white/10 p-3.5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-blue-300">#{i + 1} · Fit {r.score}%</span>
                    <span className="text-xs font-semibold text-emerald-300">~{r.estimated_wait_minutes}m wait</span>
                  </div>
                  <p className="font-semibold text-sm text-white mt-1">{r.shop.name}</p>
                  <p className="text-xs text-slate-300 mt-1">{r.reason_labels[0]}</p>
                </div>
                <div className="mt-3 pt-2 border-t border-white/10 flex items-center justify-between text-xs">
                  <span>Est. ₹{r.estimated_cost.toFixed(2)} · {r.distance_meters}m</span>
                  <Link
                    to={user ? `/student/order/new?shopId=${r.shop.id}` : `/guest/order/${r.shop.id}`}
                    className="font-semibold text-blue-300 hover:text-white"
                  >
                    Select →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Filters */}
      <Card className="p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mr-2">
          <Filter className="w-4 h-4" /> Compare by:
        </div>
        {(['distance', 'fastest', 'price'] as const).map((s) => (
          <button
            key={s}
            onClick={() => setSortBy(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
              sortBy === s ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {s === 'price' ? 'Lowest Price' : s === 'fastest' ? 'Fastest Queue' : 'Nearest Shop'}
          </button>
        ))}

        <select
          value={serviceFilter}
          onChange={(e) => setServiceFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium bg-white"
        >
          <option value="">All Services</option>
          <option value="color">Colour Printing</option>
          <option value="duplex">Duplex (2-sided)</option>
          <option value="binding">Spiral Binding</option>
          <option value="lamination">Lamination</option>
          <option value="a3">A3 Paper</option>
        </select>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 ml-auto cursor-pointer">
          <input
            type="checkbox"
            checked={availableOnly}
            onChange={(e) => setAvailableOnly(e.target.checked)}
            className="rounded border-slate-300 text-blue-600"
          />
          Available now only
        </label>
      </Card>

      {/* Shop Cards */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <SkeletonBlock className="h-64" />
          <SkeletonBlock className="h-64" />
          <SkeletonBlock className="h-64" />
        </div>
      ) : shops.length === 0 ? (
        <EmptyState
          icon={<Store className="w-6 h-6" />}
          title="No matching printing shops"
          description="Try clearing your service filter or unchecking 'Available now only'."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {shops.map((shop) => (
            <Card key={shop.id} className="p-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-slate-900">{shop.name}</h3>
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0" /> {shop.location} ({shop.distance_meters}m)
                    </p>
                  </div>
                  <StatusBadge status={shop.is_available_now ? 'available' : 'offline'} />
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{shop.description}</p>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center border border-slate-100">
                  <div>
                    <p className="text-[11px] text-slate-500">B&amp;W / pg</p>
                    <p className="font-bold text-sm text-slate-900">₹{shop.pricing.bw_single_a4}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Colour / pg</p>
                    <p className="font-bold text-sm text-slate-900">
                      {shop.supported_services.includes('color') ? `₹${shop.pricing.color_single_a4}` : 'N/A'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Est. Wait</p>
                    <p className="font-bold text-sm text-blue-600">
                      {shop.live_workload.estimated_wait_minutes !== null
                        ? `~${shop.live_workload.estimated_wait_minutes}m`
                        : 'Paused'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {shop.supported_services.map((svc) => (
                    <span
                      key={svc}
                      className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium uppercase"
                    >
                      {svc}
                    </span>
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> {shop.operating_hours.open}–{shop.operating_hours.close}
                  </span>
                  <span className="flex items-center gap-1">
                    <Printer className="w-3.5 h-3.5" /> {shop.live_workload.active_printers}/{shop.live_workload.total_printers} active · {shop.live_workload.queue_length} queued
                  </span>
                </div>
                {shop.avg_rating !== null && shop.avg_rating !== undefined && (
                  <div className="flex items-center gap-1 text-xs text-amber-600 font-semibold">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {shop.avg_rating} ({shop.review_count} reviews)
                  </div>
                )}
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center gap-2">
                <Link
                  to={user ? `/student/order/new?shopId=${shop.id}` : `/guest/order/${shop.id}`}
                  className="flex-1 text-center py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  {user ? 'Order Here' : 'Guest Print'}
                </Link>
                <Link
                  to={`/guest/order/${shop.id}`}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                  title="Walk-in Guest Portal"
                >
                  <QrCode className="w-3.5 h-3.5" /> Walk-in QR
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

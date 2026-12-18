import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileCheck2,
  Layers,
  Lock,
  Printer,
  QrCode,
  Shield,
  Sparkles,
  Store,
  Users,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const FAQS = [
  {
    q: 'Do students need to install a mobile app to use RSETQ?',
    a: 'No. RSETQ is a mobile-first web application that works directly in any modern smartphone, tablet, or desktop browser.',
  },
  {
    q: 'How does RSETQ treat walk-in customers fairly alongside online orders?',
    a: 'Every printing shop operates a single unified queue. Walk-in orders (registered by staff or via the shop QR portal) enter the exact same Aging-Based Shortest Job First scheduler with zero priority bias against walk-ins.',
  },
  {
    q: 'Will large 150-page reports block quick 2-page lab sheets?',
    a: 'No. Aging-Based SJF prioritizes short jobs to cut average waiting time while continuously increasing the priority of waiting large jobs so they never starve.',
  },
  {
    q: 'What happens to my confidential PDFs after printing?',
    a: 'All uploaded PDFs are encrypted at rest with AES-256-GCM in private storage. For confidential mode, printing is held until you verify your PIN or QR at the counter. Once printing completes, encrypted files are automatically deleted.',
  },
  {
    q: 'How does Class Batch Printing save money and time?',
    a: 'Instead of 40 students uploading the same assignment separately, a class representative or faculty member creates one batch with a private joining code. Students confirm their copies, receive individual collection QR codes, and benefit from shop-approved bulk pricing.',
  },
];

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const primaryCta = user
    ? user.role === 'shop_owner' || user.role === 'shop_staff'
      ? '/shop/dashboard'
      : user.role === 'admin'
        ? '/admin/overview'
        : '/student/order/new'
    : '/login';

  return (
    <div className="bg-slate-50">
      {/* Hero */}
      <section className="relative overflow-hidden bg-slate-950 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(37,99,235,0.22),transparent_55%)]" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-400/30 text-blue-300 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              Built for Rajagiri School of Engineering & Technology (RSET)
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08]">
              Print smarter. <span className="text-blue-400">Skip the queue.</span>
            </h1>
            <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
              RSETQ replaces WhatsApp file transfers, pen-drive bottlenecks, and unpredictable shop queues with
              encrypted PDF uploads, smart multi-shop recommendations, class batch printing, and fairness-aware queue
              scheduling.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                to={primaryCta}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm shadow-lg shadow-blue-600/20 transition-colors"
              >
                Place a Print Order <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/shops"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-sm transition-colors"
              >
                <Store className="w-4 h-4" /> View Available Shops
              </Link>
              <Link
                to="/demo/scheduler"
                className="inline-flex items-center gap-2 px-4 py-3.5 rounded-xl text-blue-300 hover:text-white text-sm font-semibold"
              >
                Explore Scheduler Lab →
              </Link>
            </div>
          </div>

          {/* Product UI Preview Card (Interface mockup, no fabricated user stats) */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  <span className="text-xs font-semibold text-slate-200">Unified Shop Queue Preview</span>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-blue-500/20 text-blue-300">
                  Aging-SJF Active
                </span>
              </div>
              <div className="space-y-2.5">
                {[
                  { token: 'RQ-1004', src: 'Online', desc: '4 pages · B&W Single', printer: 'Canon Mono #1', eta: '~2m' },
                  { token: 'WK-104', src: 'Walk-in', desc: '6 pages · B&W Single', printer: 'Canon Mono #1', eta: '~3m' },
                  { token: 'CSE-S6-S1', src: 'Batch Seg 1', desc: '48 pages · Duplex', printer: 'Xerox Color #2', eta: '~5m' },
                ].map((row, idx) => (
                  <div
                    key={row.token}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-800/70 border border-slate-700/60"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-6 h-6 rounded-lg bg-slate-700 text-xs font-bold flex items-center justify-center text-slate-200">
                        {idx + 1}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-white">{row.token}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-300">{row.src}</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">{row.desc}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-semibold text-emerald-400">{row.eta}</span>
                      <p className="text-[11px] text-slate-400">{row.printer}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-400" /> AES-256-GCM Encrypted
                </span>
                <span className="flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 text-blue-400" /> Single-Use Pickup QR
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Problem Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600">The Campus Bottleneck</p>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
            Why campus printing breaks down during lunch breaks & deadlines
          </h2>
          <p className="text-slate-600 mt-2 text-sm sm:text-base">
            Traditional campus shops rely on ad-hoc WhatsApp chats, pen drives, and uncoordinated queues that waste
            valuable student and staff time.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-8">
          {[
            {
              icon: Clock,
              title: 'Unpredictable Waiting & Starvation',
              desc: 'Students stand in crowded corridors not knowing if their 3-page lab sheet is stuck behind a 200-page project report.',
            },
            {
              icon: Users,
              title: 'Repeated Uploads & Manual Chats',
              desc: '40 students from the same class send identical notes over WhatsApp while staff repeatedly confirm paper and duplex settings.',
            },
            {
              icon: Shield,
              title: 'Confidentiality & Pickup Risks',
              desc: 'Transcripts, certificates, and IDs sit unencrypted on shop desktops, and counter collection lacks verifiable order handoff.',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.title} className="bg-white rounded-2xl border border-slate-200 p-6">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-semibold text-slate-900">{card.title}</h3>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{card.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* How RSETQ Works */}
      <section className="bg-white border-y border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600">Workflow</p>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">How RSETQ Works</h2>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mt-10">
            {[
              { step: '01', title: 'Choose Shop', desc: 'Compare live wait, cost & distance' },
              { step: '02', title: 'Upload PDF', desc: 'Encrypted upload + PDF.js preview' },
              { step: '03', title: 'Configure', desc: 'Pages, duplex, colour & finishing' },
              { step: '04', title: 'Confirm', desc: 'Verified pricing & live ETA' },
              { step: '05', title: 'Track Live', desc: 'Real-time WebSocket updates' },
              { step: '06', title: 'Collect QR', desc: 'Single-use QR pickup & auto-delete' },
            ].map((item) => (
              <div key={item.step} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <span className="font-mono text-xs font-bold text-blue-600">{item.step}</span>
                <h3 className="font-semibold text-slate-900 mt-1 text-sm">{item.title}</h3>
                <p className="text-xs text-slate-600 mt-1">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Student & Shop Benefits + Batch + Privacy */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-white border border-slate-200 p-7">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-blue-700 bg-blue-50 px-3 py-1 rounded-full">
              <Zap className="w-3.5 h-3.5" /> For Students & Faculty
            </div>
            <h3 className="text-xl font-bold text-slate-900 mt-3">Skip the corridor wait</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
              {[
                'Smart shop recommendations: Fastest, Cheapest, Nearest, or Balanced.',
                'Browser PDF preview with exact page ranges and transparent cost breakdown.',
                'Real-time ETA updates and instant Ready-for-Pickup alerts.',
                'Optional Confidential Print Mode with PIN/QR release at the counter.',
              ].map((pt) => (
                <li key={pt} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-7">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full">
              <BarChart3 className="w-3.5 h-3.5" /> For Printing Shops
            </div>
            <h3 className="text-xl font-bold text-slate-900 mt-3">Unified operations, zero chaos</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
              {[
                'One unified queue combining online orders, walk-ins, and class batches.',
                'Multi-printer load balancing with automatic failure reassignment.',
                'Shop-specific QR code for self-service walk-in customers.',
                'Live revenue, workload, peak-hour, and service analytics with CSV export.',
              ].map((pt) => (
                <li key={pt} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Batch + Privacy Highlights */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-slate-900 text-white p-7 space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-300 bg-teal-500/15 px-3 py-1 rounded-full">
              <Layers className="w-3.5 h-3.5" /> Collaborative Batch Printing
            </div>
            <h3 className="text-xl font-bold">One PDF upload for an entire class</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              Class representatives or faculty share a single private joining code. Students join with one click,
              unlock shop-approved bulk pricing, and receive individual collection QR codes while large batches are
              intelligently segmented so quick walk-ins aren’t blocked.
            </p>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-7 space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
              <FileCheck2 className="w-3.5 h-3.5" /> Privacy-by-Design Document Lifecycle
            </div>
            <h3 className="text-xl font-bold text-slate-900">AES-256-GCM encryption & automatic deletion</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Documents are validated via PyMuPDF, encrypted at rest with unique nonces, never exposed via public URLs,
              and automatically purged from storage once printing completes or an order expires or cancels.
            </p>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
        <h2 className="text-2xl font-bold text-slate-900 text-center mb-8">Frequently Asked Questions</h2>
        <div className="space-y-3">
          {FAQS.map((item, idx) => (
            <div key={item.q} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 font-semibold text-sm text-slate-900 cursor-pointer"
              >
                <span>{item.q}</span>
                <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${openFaq === idx ? 'rotate-180' : ''}`} />
              </button>
              {openFaq === idx && <div className="px-5 pb-4 text-sm text-slate-600 leading-relaxed">{item.a}</div>}
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500">
          <div className="flex items-center gap-2">
            <Printer className="w-4 h-4 text-blue-600" />
            <span className="font-semibold text-slate-800">RSETQ</span>
            <span>— Print smarter. Skip the queue.</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/shops" className="hover:text-slate-900">
              Campus Shops
            </Link>
            <Link to="/demo/scheduler" className="hover:text-slate-900">
              Scheduler Lab
            </Link>
            <Link to="/about" className="hover:text-slate-900">
              About
            </Link>
            <Link to="/privacy" className="hover:text-slate-900">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-slate-900">
              Terms
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

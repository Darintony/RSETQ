import React from 'react';
import { Loader2 } from 'lucide-react';

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const map: Record<string, { label: string; cls: string }> = {
    submitted: { label: 'Submitted', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
    accepted: { label: 'Accepted', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
    queued: { label: 'Queued', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
    printing: { label: 'Printing', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
    ready: { label: 'Ready for Pickup', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    collected: { label: 'Collected', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
    rejected: { label: 'Rejected', cls: 'bg-red-50 text-red-700 border-red-200' },
    cancelled: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
    failed: { label: 'Interrupted', cls: 'bg-red-50 text-red-800 border-red-200' },
    expired: { label: 'Expired', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
    available: { label: 'Available', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    offline: { label: 'Offline', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
    maintenance: { label: 'Maintenance', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
    paper_shortage: { label: 'Paper Shortage', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
    error: { label: 'Error', cls: 'bg-red-50 text-red-700 border-red-200' },
    open: { label: 'Open', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    closed: { label: 'Closed', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
    paid: { label: 'Paid', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    unpaid: { label: 'Pay at Counter', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  };
  const info = map[status] || { label: status.replace(/_/g, ' '), cls: 'bg-slate-100 text-slate-700 border-slate-200' };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${info.cls}`}>
      {info.label}
    </span>
  );
};

export const SourceBadge: React.FC<{ source: string }> = ({ source }) => {
  const map: Record<string, { label: string; cls: string }> = {
    online: { label: 'Online', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
    walkin_staff: { label: 'Walk-in (Staff)', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
    walkin_qr: { label: 'Walk-in (QR)', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
    batch: { label: 'Class Batch', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
  };
  const info = map[source] || { label: source, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${info.cls}`}>
      {info.label}
    </span>
  );
};

export const Card: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`bg-white rounded-2xl border border-slate-200/90 shadow-xs ${className}`}>{children}</div>
);

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  children,
  disabled,
  ...rest
}) => {
  const variants = {
    primary: 'bg-blue-600 text-white hover:bg-blue-700 focus-visible:ring-blue-500 shadow-xs',
    secondary: 'bg-slate-900 text-white hover:bg-slate-800 focus-visible:ring-slate-500',
    outline: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 focus-visible:ring-blue-500',
    danger: 'bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-500',
    ghost: 'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs rounded-lg',
    md: 'px-4 py-2.5 text-sm rounded-xl',
    lg: 'px-5 py-3 text-base rounded-xl',
  };
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-6 bg-white rounded-2xl border border-dashed border-slate-300">
    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
      {icon}
    </div>
    <h3 className="text-base font-semibold text-slate-900">{title}</h3>
    <p className="text-sm text-slate-500 mt-1 max-w-md">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-24' }) => (
  <div className={`animate-pulse bg-slate-200/70 rounded-2xl ${className}`} />
);

export function formatDuration(seconds?: number | null): string {
  if (seconds === undefined || seconds === null) return '—';
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

export function formatCurrency(amount: number): string {
  return `₹${amount.toFixed(2)}`;
}

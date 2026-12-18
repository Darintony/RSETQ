import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  FileText,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Printer,
  QrCode,
  ShieldCheck,
  Store,
  UserCircle2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';

export const Navbar: React.FC = () => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      return;
    }
    api
      .get<{ unread_count: number }>('/notifications')
      .then((res) => setUnreadCount(res.unread_count))
      .catch(() => {});
  }, [user, location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const navLinks = !user
    ? [
        { to: '/shops', label: 'Shops', icon: Store },
        { to: '/demo/scheduler', label: 'Scheduler Lab', icon: Activity },
        { to: '/about', label: 'About', icon: FileText },
      ]
    : user.role === 'student' || user.role === 'faculty'
      ? [
          { to: '/student/dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { to: '/student/order/new', label: 'New Print', icon: Printer },
          { to: '/student/shops', label: 'Shops', icon: Store },
          { to: '/student/batches', label: 'Batches', icon: Layers },
          { to: '/student/orders', label: 'Orders', icon: FileText },
          { to: '/demo/scheduler', label: 'Scheduler Lab', icon: Activity },
        ]
      : user.role === 'shop_owner' || user.role === 'shop_staff'
        ? [
            { to: '/shop/dashboard', label: 'Overview', icon: LayoutDashboard },
            { to: '/shop/queue', label: 'Unified Queue', icon: Layers },
            { to: '/shop/walkin', label: 'Walk-In', icon: Printer },
            { to: '/shop/scanner', label: 'QR Verify', icon: QrCode },
            { to: '/shop/printers', label: 'Printers', icon: Activity },
            { to: '/shop/analytics', label: 'Analytics', icon: BarChart3 },
          ]
        : [
            { to: '/admin/overview', label: 'Overview', icon: LayoutDashboard },
            { to: '/admin/shops', label: 'Shops', icon: Building2 },
            { to: '/admin/users', label: 'Users', icon: UserCircle2 },
            { to: '/admin/audit', label: 'Audit Logs', icon: ShieldCheck },
            { to: '/demo/scheduler', label: 'Scheduler Lab', icon: Activity },
          ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2.5 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-slate-900 flex items-center justify-center shadow-xs">
            <Printer className="w-5 h-5 text-blue-400" />
          </div>
          <div className="leading-tight">
            <span className="font-extrabold text-lg tracking-tight text-slate-900">RSETQ</span>
            <span className="hidden sm:block text-[10px] font-medium text-slate-500 tracking-wide uppercase">
              Smart Campus Print
            </span>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-1">
          {navLinks.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                  active ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2">
          {user ? (
            <>
              {(user.role === 'student' || user.role === 'faculty') && (
                <Link
                  to="/student/notifications"
                  className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  aria-label="Notifications"
                >
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </Link>
              )}
              <Link
                to={user.role === 'student' || user.role === 'faculty' ? '/student/profile' : '#'}
                className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span className="max-w-[140px] truncate">{user.full_name}</span>
              </Link>
              <button
                onClick={handleLogout}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign out
              </button>
            </>
          ) : (
            <div className="hidden md:flex items-center gap-2">
              <Link
                to="/login"
                className="px-3.5 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 shadow-xs"
              >
                Get Started
              </Link>
            </div>
          )}

          <button
            onClick={() => setOpen((v) => !v)}
            className="md:hidden p-2 rounded-xl text-slate-700 hover:bg-slate-100"
            aria-label="Toggle navigation menu"
          >
            {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {open && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
          {navLinks.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium ${
                  active ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
          {user ? (
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50"
            >
              <LogOut className="w-4 h-4" />
              Sign out ({user.full_name})
            </button>
          ) : (
            <div className="pt-2 flex gap-2">
              <Link
                to="/login"
                className="flex-1 text-center py-2.5 rounded-xl text-sm font-semibold border border-slate-300 text-slate-700"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="flex-1 text-center py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white"
              >
                Register
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
};

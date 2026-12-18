import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, Mail, ShieldAlert, UserCheck } from 'lucide-react';
import { Button, Card } from '../../components/ui/Primitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import type { User } from '../../types';

function routeForUser(u: User): string {
  if (u.role === 'shop_owner' || u.role === 'shop_staff') return '/shop/dashboard';
  if (u.role === 'admin') return '/admin/overview';
  return '/student/dashboard';
}

export const LoginPage: React.FC = () => {
  const { login, googleDemoLogin } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<Array<{ email: string; full_name: string; role: string }>>([]);

  useEffect(() => {
    api
      .get<{ accounts: Array<{ email: string; full_name: string; role: string }> }>('/auth/demo-accounts')
      .then((res) => setDemoAccounts(res.accounts))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const user = await login(email, password);
      toast(`Welcome back, ${user.full_name}`, 'success');
      navigate(routeForUser(user));
    } catch (err: any) {
      toast(err.message || 'Sign in failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const quickDemoLogin = async (demoEmail: string) => {
    setLoading(true);
    try {
      const user = await login(demoEmail, 'DemoPass@2026');
      toast(`Signed in as ${user.full_name}`, 'success');
      navigate(routeForUser(user));
    } catch (err: any) {
      toast(err.message || 'Demo login failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleDev = async () => {
    setLoading(true);
    try {
      const user = await googleDemoLogin('arjun.cs26@rset.ac.in', 'Arjun Menon (Google OAuth Demo)');
      toast('Signed in via Google OAuth dev adapter', 'success');
      navigate(routeForUser(user));
    } catch (err: any) {
      toast(err.message || 'OAuth login failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <Card className="lg:col-span-6 p-6 sm:p-8">
        <h1 className="text-2xl font-bold text-slate-900">Sign in to RSETQ</h1>
        <p className="text-sm text-slate-500 mt-1">Access your student, shop, or administrator workspace.</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@rset.ac.in"
                className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <Button type="submit" loading={loading} className="w-full">
            Sign in
          </Button>
        </form>

        <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
          <div className="flex-1 h-px bg-slate-200" />
          <span>or</span>
          <div className="flex-1 h-px bg-slate-200" />
        </div>

        <Button variant="outline" onClick={handleGoogleDev} loading={loading} className="w-full">
          Continue with College Google Account (Dev Adapter)
        </Button>

        <p className="text-xs text-slate-500 text-center mt-5">
          New student or faculty member?{' '}
          <Link to="/register" className="font-semibold text-blue-600 hover:underline">
            Create an account
          </Link>
        </p>
      </Card>

      {/* Evaluation Demo Accounts */}
      <Card className="lg:col-span-6 p-6 sm:p-8 bg-slate-900 text-white border-slate-800">
        <div className="flex items-center gap-2 text-blue-300 text-xs font-bold uppercase tracking-wider">
          <UserCheck className="w-4 h-4" /> Evaluation Demonstration Accounts
        </div>
        <h2 className="text-lg font-bold mt-2">One-Click Role Switching</h2>
        <p className="text-xs text-slate-400 mt-1">
          Fictional non-sensitive demonstration accounts seeded for testing every role end-to-end. Password:{' '}
          <code className="font-mono text-blue-300">DemoPass@2026</code>
        </p>

        <div className="mt-5 space-y-2.5">
          {demoAccounts.map((acc) => (
            <button
              key={acc.email}
              type="button"
              onClick={() => quickDemoLogin(acc.email)}
              className="w-full text-left p-3.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/70 flex items-center justify-between gap-3 transition-colors cursor-pointer"
            >
              <div>
                <p className="text-sm font-semibold text-white">{acc.full_name}</p>
                <p className="text-xs text-slate-400 font-mono">{acc.email}</p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-blue-600/20 border border-blue-500/30 text-blue-300 text-xs font-semibold uppercase">
                {acc.role.replace('_', ' ')}
              </span>
            </button>
          ))}
        </div>

        <div className="mt-5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Walk-in customers do not need an account—scan any shop QR code on the Shops page.</span>
        </div>
      </Card>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const { register } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: '',
    role: 'student' as 'student' | 'faculty',
    department: 'Computer Science & Engineering',
    roll_number: '',
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const user = await register(form);
      toast('Account created successfully!', 'success');
      navigate(routeForUser(user));
    } catch (err: any) {
      toast(err.message || 'Registration failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-12">
      <Card className="p-6 sm:p-8">
        <h1 className="text-2xl font-bold text-slate-900">Create Campus Account</h1>
        <p className="text-sm text-slate-500 mt-1">Register as a student or faculty member to submit online & batch orders.</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="e.g. Sneha Thomas"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as 'student' | 'faculty' })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="student">Student</option>
                <option value="faculty">Faculty / Coordinator</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Roll / ID Number</label>
              <input
                type="text"
                value={form.roll_number}
                onChange={(e) => setForm({ ...form, roll_number: e.target.value })}
                placeholder="RSET24CS012"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
            <input
              type="text"
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">College Email</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="name@rset.ac.in"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Institutional domain verification is configurable by platform administrators.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Create a strong password"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <Button type="submit" loading={loading} className="w-full">
            Create Account
          </Button>
        </form>

        <p className="text-xs text-slate-500 text-center mt-5">
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-blue-600 hover:underline">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
};

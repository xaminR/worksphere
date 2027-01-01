import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, Lock, LogIn, KeyRound, ShieldCheck } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';
import api from '../api/client';

const DEMO_ACCOUNTS = [
  { label: 'Super Admin', email: 'superadmin@worksphere.io' },
  { label: 'Manager', email: 'manager@worksphere.io' },
  { label: 'Team Member', email: 'alex@worksphere.io' },
  { label: 'Client (Acme)', email: 'client@acmecorp.com' },
];

export default function LoginPage() {
  const { login } = useAuthStore();
  const { addToast } = useToastStore();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('superadmin@worksphere.io');
  const [password, setPassword] = useState('Password123!');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      addToast('Welcome back to WorkSphere!');
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email });
      addToast(data.message);
      if (data.resetTokenPreview) setResetToken(data.resetTokenPreview);
      setMode('reset');
    } catch (err) {
      setError(err.response?.data?.error || 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token: resetToken, password: newPassword });
      addToast('Password reset successful. Please sign in.');
      setMode('login');
    } catch (err) {
      setError(err.response?.data?.error || 'Reset failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-obsidian-950 p-4">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-amber-500/20 blur-3xl" />
      <div className="relative w-full max-w-md rounded-3xl border border-amber-500/25 bg-white p-6 sm:p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-lg font-extrabold text-obsidian-950 shadow-md shadow-amber-500/25">
            W
          </div>
          <div>
            <h1 className="text-xl font-bold text-stone-900">WorkSphere</h1>
            <p className="text-xs font-semibold text-amber-800">Executive CRM & Project Suite</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Email Address</label>
              <div className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input pl-10"
                  placeholder="you@company.com"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Password</label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-500" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input pl-10"
                />
              </div>
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
              <LogIn size={16} /> {loading ? 'Signing in...' : 'Sign In'}
            </button>

            <div className="flex items-center justify-between text-xs">
              <button type="button" onClick={() => setMode('forgot')} className="font-semibold text-amber-800 hover:underline">
                Forgot password?
              </button>
            </div>

            <div className="border-t border-stone-100 pt-4">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-600">
                <ShieldCheck size={13} className="text-amber-700" /> Quick Demo Accounts (Password123!)
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => { setEmail(acc.email); setPassword('Password123!'); }}
                    className="rounded-xl border border-stone-200 px-3 py-2 text-left text-xs transition-colors hover:border-amber-400 hover:bg-amber-50/60"
                  >
                    <p className="font-semibold text-stone-900">{acc.label}</p>
                    <p className="truncate text-[11px] text-stone-500">{acc.email}</p>
                  </button>
                ))}
              </div>
            </div>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot} className="space-y-4">
            <h2 className="text-base font-bold text-stone-900">Reset your password</h2>
            <p className="text-xs text-stone-500">Enter your email to generate a password reset token.</p>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input" />
            <button type="submit" disabled={loading} className="btn-primary w-full">
              <KeyRound size={15} /> {loading ? 'Sending...' : 'Request Reset Token'}
            </button>
            <button type="button" onClick={() => setMode('login')} className="btn-secondary w-full">
              Back to Sign In
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleReset} className="space-y-4">
            <h2 className="text-base font-bold text-stone-900">Set New Password</h2>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Reset Token</label>
              <input type="text" required value={resetToken} onChange={(e) => setResetToken(e.target.value)} className="input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">New Password (min 8 chars)</label>
              <input type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="input" />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Updating...' : 'Reset Password'}
            </button>
            <button type="button" onClick={() => setMode('login')} className="btn-secondary w-full">
              Back to Sign In
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

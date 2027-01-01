import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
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

  const [mode, setMode] = useState('login'); // login | forgot | reset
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
      if (data.resetTokenPreview) {
        setResetToken(data.resetTokenPreview);
      }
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
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-lg font-bold text-white">
            W
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">WorkSphere</h1>
            <p className="text-xs text-slate-500">CRM & Project Management Platform</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 border border-rose-200">
            {error}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input"
                placeholder="you@company.com"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
              {loading ? 'Signing in...' : 'Sign In'}
            </button>

            <div className="flex items-center justify-between text-xs">
              <button type="button" onClick={() => setMode('forgot')} className="text-indigo-600 hover:underline">
                Forgot password?
              </button>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Quick Demo Accounts (Password123!)
              </p>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => { setEmail(acc.email); setPassword('Password123!'); }}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-left text-xs hover:bg-slate-50"
                  >
                    <p className="font-semibold text-slate-800">{acc.label}</p>
                    <p className="truncate text-[11px] text-slate-500">{acc.email}</p>
                  </button>
                ))}
              </div>
            </div>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot} className="space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Reset your password</h2>
            <p className="text-xs text-slate-500">Enter your email to generate a password reset token.</p>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input" />
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Sending...' : 'Request Reset Token'}
            </button>
            <button type="button" onClick={() => setMode('login')} className="btn-secondary w-full">
              Back to Sign In
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleReset} className="space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Set New Password</h2>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Reset Token</label>
              <input type="text" required value={resetToken} onChange={(e) => setResetToken(e.target.value)} className="input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">New Password (min 8 chars)</label>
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

import React, { useState } from 'react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

export default function SettingsPage() {
  const { user, setUser, settings, setSettings } = useAuthStore();
  const { addToast } = useToastStore();

  const [profile, setProfile] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    designation: user?.designation || '',
    department: user?.department || '',
  });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });
  const [company, setCompany] = useState({
    company_name: settings?.company_name || 'WorkSphere Agency',
    currency_code: settings?.currency_code || 'USD',
    currency_symbol: settings?.currency_symbol || '$',
    client_invoices_enabled: settings?.client_invoices_enabled ?? 1,
  });

  const saveProfile = async (e) => {
    e.preventDefault();
    const { data } = await api.put('/auth/profile', profile);
    setUser(data.user);
    addToast('Profile updated');
  };

  const changePassword = async (e) => {
    e.preventDefault();
    try {
      await api.post('/auth/change-password', passwords);
      setPasswords({ currentPassword: '', newPassword: '' });
      addToast('Password changed');
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to update password', 'error');
    }
  };

  const saveCompany = async (e) => {
    e.preventDefault();
    const { data } = await api.put('/users/settings/company', company);
    setSettings(data.settings);
    addToast('Company settings updated');
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
        <p className="text-sm text-slate-500">Manage your profile, security, and workspace preferences.</p>
      </div>

      <form onSubmit={saveProfile} className="card p-6 space-y-4">
        <h2 className="text-base font-semibold">My Profile</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Name</label>
            <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} className="input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Phone</label>
            <input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className="input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Designation</label>
            <input value={profile.designation} onChange={(e) => setProfile({ ...profile, designation: e.target.value })} className="input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Department</label>
            <input value={profile.department} onChange={(e) => setProfile({ ...profile, department: e.target.value })} className="input" />
          </div>
        </div>
        <button type="submit" className="btn-primary">Save Profile</button>
      </form>

      <form onSubmit={changePassword} className="card p-6 space-y-4">
        <h2 className="text-base font-semibold">Change Password</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Current Password</label>
            <input type="password" required value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} className="input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">New Password (min 8 chars)</label>
            <input type="password" required value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} className="input" />
          </div>
        </div>
        <button type="submit" className="btn-secondary">Update Password</button>
      </form>

      {user?.role_slug === 'super_admin' && (
        <form onSubmit={saveCompany} className="card p-6 space-y-4">
          <h2 className="text-base font-semibold">Company Settings</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Company Name</label>
              <input value={company.company_name} onChange={(e) => setCompany({ ...company, company_name: e.target.value })} className="input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Currency Code</label>
              <input value={company.currency_code} onChange={(e) => setCompany({ ...company, currency_code: e.target.value })} className="input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Currency Symbol</label>
              <input value={company.currency_symbol} onChange={(e) => setCompany({ ...company, currency_symbol: e.target.value })} className="input" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={Boolean(company.client_invoices_enabled)}
              onChange={(e) => setCompany({ ...company, client_invoices_enabled: e.target.checked ? 1 : 0 })}
            />
            Allow clients to view invoices and payment status in Client Portal
          </label>
          <button type="submit" className="btn-primary">Save Company Settings</button>
        </form>
      )}
    </div>
  );
}

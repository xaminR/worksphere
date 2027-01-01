import React, { useEffect, useState } from 'react';
import { Plus, UserCheck, UserX } from 'lucide-react';
import api from '../api/client';
import { useToastStore } from '../store/useToastStore';

export default function UsersPage({ mode = 'employees' }) {
  const { addToast } = useToastStore();
  const isClients = mode === 'clients';

  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '', email: '', password: 'Password123!',
    role_slug: isClients ? 'client' : 'employee',
    phone: '', designation: '', department: '', company_name: '',
  });

  const load = async () => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (isClients) params.set('role', 'client');
    const { data } = await api.get(`/users?${params.toString()}`);
    const list = data.users || [];
    setUsers(isClients ? list : list.filter((u) => u.role_slug !== 'client'));
  };

  useEffect(() => { load(); }, [mode]);

  const createUser = async (e) => {
    e.preventDefault();
    try {
      await api.post('/users', { ...form, role_slug: isClients ? 'client' : form.role_slug });
      addToast(`${isClients ? 'Client' : 'Employee'} account created`);
      setModalOpen(false);
      setForm({
        name: '', email: '', password: 'Password123!',
        role_slug: isClients ? 'client' : 'employee',
        phone: '', designation: '', department: '', company_name: '',
      });
      load();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to create user', 'error');
    }
  };

  const toggleActive = async (u) => {
    await api.patch(`/users/${u.id}/deactivate`, { is_active: !u.is_active });
    addToast(u.is_active ? 'Account deactivated (records preserved)' : 'Account activated');
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{isClients ? 'Clients' : 'Employees & Workload'}</h1>
          <p className="text-sm text-slate-500">
            {isClients ? 'Manage client portal accounts and linked organizations.' : 'Manage staff accounts, roles, and current task workloads.'}
          </p>
        </div>
        <button onClick={() => setModalOpen(true)} className="btn-primary">
          <Plus size={16} /> Add {isClients ? 'Client' : 'Employee'}
        </button>
      </div>

      <div className="card flex gap-3 p-4">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && load()}
          placeholder={`Search ${isClients ? 'clients' : 'employees'}...`}
          className="input max-w-sm"
        />
        <button onClick={load} className="btn-secondary">Search</button>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">{isClients ? 'Company' : 'Role / Dept'}</th>
              <th className="px-4 py-3">{isClients ? 'Projects' : 'Workload'}</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3">
                  <p className="font-semibold text-slate-900">{u.name}</p>
                  <p className="text-xs text-slate-500">{u.email} · {u.phone || 'No phone'}</p>
                </td>
                <td className="px-4 py-3 text-xs text-slate-700">
                  {isClients ? (
                    u.company_name || '—'
                  ) : (
                    <>
                      <p className="font-medium">{u.role_name}</p>
                      <p className="text-slate-500">{u.designation || ''} {u.department ? `· ${u.department}` : ''}</p>
                    </>
                  )}
                </td>
                <td className="px-4 py-3 text-xs">
                  {isClients ? (
                    <span className="font-semibold text-indigo-600">{u.project_count || 0} projects</span>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5">{u.workload?.assigned_projects || 0} proj</span>
                      <span className="rounded bg-amber-50 px-2 py-0.5 text-amber-700">{u.workload?.pending_tasks || 0} pending</span>
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-700">{u.workload?.completed_tasks || 0} done</span>
                      {u.workload?.overdue_tasks > 0 && (
                        <span className="rounded bg-rose-50 px-2 py-0.5 text-rose-700">{u.workload.overdue_tasks} overdue</span>
                      )}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${u.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {u.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => toggleActive(u)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
                  >
                    {u.is_active ? <><UserX size={13} /> Deactivate</> : <><UserCheck size={13} /> Activate</>}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-bold">Add {isClients ? 'Client' : 'Employee'}</h2>
            <form onSubmit={createUser} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Full Name *</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Email *</label>
                <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Initial Password *</label>
                <input required type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Phone</label>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="input" />
              </div>
              {isClients ? (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium">Company Name</label>
                  <input value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} className="input" />
                </div>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Role</label>
                    <select value={form.role_slug} onChange={(e) => setForm({ ...form, role_slug: e.target.value })} className="input">
                      <option value="employee">Team Member</option>
                      <option value="manager">Admin / Manager</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Department</label>
                    <input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="input" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium">Designation</label>
                    <input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="input" />
                  </div>
                </>
              )}
              <div className="flex justify-end gap-2 sm:col-span-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">Create Account</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

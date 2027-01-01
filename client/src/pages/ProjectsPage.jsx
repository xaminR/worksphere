import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Calendar, FolderKanban } from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

export default function ProjectsPage() {
  const { user, settings } = useAuthStore();
  const { addToast } = useToastStore();
  const sym = settings?.currency_symbol || '$';
  const canManage = ['super_admin', 'manager'].includes(user?.role_slug);

  const [projects, setProjects] = useState([]);
  const [clients, setClients] = useState([]);
  const [teams, setTeams] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    name: '', client_id: '', category: 'Web Development', description: '',
    start_date: '', deadline: '', status: 'Planning', priority: 'Medium',
    team_id: '', planned_budget: 0, agreed_revenue: 0, member_ids: [],
  });

  const load = async () => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (statusFilter) params.set('status', statusFilter);
    const pRes = await api.get(`/projects?${params.toString()}`);
    setProjects(pRes.data.projects || []);

    if (canManage) {
      const [uRes, tRes] = await Promise.all([api.get('/users'), api.get('/teams')]);
      const allUsers = uRes.data.users || [];
      setClients(allUsers.filter((u) => u.role_slug === 'client'));
      setEmployees(allUsers.filter((u) => u.role_slug !== 'client'));
      setTeams(tRes.data.teams || []);
    }
  };

  useEffect(() => { load(); }, [statusFilter]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/projects', {
        ...form,
        client_id: Number(form.client_id),
        team_id: form.team_id ? Number(form.team_id) : null,
      });
      addToast('Project created');
      setModalOpen(false);
      load();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to create project', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-stone-900">
            <FolderKanban size={22} className="text-amber-700" />
            {user?.role_slug === 'client' ? 'My Projects' : 'Projects'}
          </h1>
          <p className="text-sm text-slate-500">Track delivery, progress, milestones, and team assignments.</p>
        </div>
        {canManage && (
          <button onClick={() => setModalOpen(true)} className="btn-primary">
            <Plus size={16} /> New Project
          </button>
        )}
      </div>

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="Search projects..."
            className="input pl-9"
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input w-48">
          <option value="">All Statuses</option>
          {['Planning', 'Not Started', 'In Progress', 'On Hold', 'Under Review', 'Completed', 'Cancelled'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <button onClick={load} className="btn-secondary">Filter</button>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {projects.map((p) => (
          <Link key={p.id} to={`/projects/${p.id}`} className="card-gold flex flex-col justify-between p-5 hover:border-amber-400 transition-all">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-800">{p.project_code}</span>
                <span className="badge-gold">{p.status}</span>
              </div>
              <h2 className="mt-2 truncate text-base font-bold text-stone-900">{p.name}</h2>
              <p className="mt-1 truncate text-xs text-stone-500">{p.client_company || p.client_name} · {p.category || 'General'}</p>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-stone-500">Progress</span>
                  <span className="font-semibold text-stone-800">{p.progress || 0}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-stone-200">
                  <div className="h-2 rounded-full bg-gradient-to-r from-amber-500 to-yellow-500" style={{ width: `${p.progress || 0}%` }} />
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-stone-200/70 pt-3 text-xs text-stone-500">
                <span className="flex items-center gap-1"><Calendar size={13} /> {p.deadline || 'No deadline'}</span>
                {canManage && p.agreed_revenue !== undefined && (
                  <span className="font-bold text-emerald-800">{sym}{Number(p.agreed_revenue).toLocaleString()}</span>
                )}
              </div>
            </div>
          </Link>
        ))}
        {!projects.length && (
          <div className="col-span-full card p-8 text-center text-sm text-slate-500">No projects found.</div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-bold">Create Project</h2>
            <form onSubmit={handleCreate} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Project Name *</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Client * (BR-001)</label>
                <select required value={form.client_id} onChange={(e) => setForm({ ...form, client_id: e.target.value })} className="input">
                  <option value="">Select Client...</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.company_name || c.name} ({c.email})</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Assigned Team</label>
                <select value={form.team_id} onChange={(e) => setForm({ ...form, team_id: e.target.value })} className="input">
                  <option value="">None</option>
                  {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Start Date</label>
                <input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Deadline</label>
                <input type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Planned Budget</label>
                <input type="number" value={form.planned_budget} onChange={(e) => setForm({ ...form, planned_budget: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Agreed Revenue</label>
                <input type="number" value={form.agreed_revenue} onChange={(e) => setForm({ ...form, agreed_revenue: e.target.value })} className="input" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Assign Team Members</label>
                <div className="flex flex-wrap gap-2 rounded-lg border border-slate-200 p-2.5">
                  {employees.map((emp) => {
                    const checked = form.member_ids.includes(emp.id);
                    return (
                      <label key={emp.id} className="flex items-center gap-1.5 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setForm((prev) => ({
                              ...prev,
                              member_ids: checked
                                ? prev.member_ids.filter((id) => id !== emp.id)
                                : [...prev.member_ids, emp.id],
                            }))
                          }
                        />
                        {emp.name}
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Description</label>
                <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="input" />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">Create Project</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

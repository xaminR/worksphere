import React, { useEffect, useState } from 'react';
import { Plus, UsersRound, Trash2 } from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

export default function TeamsPage() {
  const { user } = useAuthStore();
  const { addToast } = useToastStore();
  const canManage = ['super_admin', 'manager'].includes(user?.role_slug);

  const [teams, setTeams] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', department: '', description: '', leader_id: '', member_ids: [] });

  const load = async () => {
    const [tRes, uRes] = await Promise.all([api.get('/teams'), api.get('/users')]);
    setTeams(tRes.data.teams || []);
    setEmployees((uRes.data.users || []).filter((u) => u.role_slug !== 'client'));
  };

  useEffect(() => { load(); }, []);

  const createTeam = async (e) => {
    e.preventDefault();
    try {
      await api.post('/teams', {
        ...form,
        leader_id: form.leader_id ? Number(form.leader_id) : null,
      });
      addToast('Team created');
      setModalOpen(false);
      setForm({ name: '', department: '', description: '', leader_id: '', member_ids: [] });
      load();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to create team', 'error');
    }
  };

  const deleteTeam = async (id) => {
    if (!confirm('Delete this team?')) return;
    await api.delete(`/teams/${id}`);
    addToast('Team deleted');
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Teams</h1>
          <p className="text-sm text-slate-500">Organize departments, team leaders, and project squads.</p>
        </div>
        {canManage && (
          <button onClick={() => setModalOpen(true)} className="btn-primary">
            <Plus size={16} /> Create Team
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {teams.map((t) => (
          <div key={t.id} className="card p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600"><UsersRound size={18} /></div>
                <div>
                  <h2 className="font-bold text-slate-900">{t.name}</h2>
                  <p className="text-xs text-slate-500">{t.department || 'General'}</p>
                </div>
              </div>
              {canManage && (
                <button onClick={() => deleteTeam(t.id)} className="text-slate-400 hover:text-rose-600">
                  <Trash2 size={15} />
                </button>
              )}
            </div>
            <p className="text-xs text-slate-600">{t.description || 'No description'}</p>
            <div className="text-xs">
              <p className="font-semibold text-slate-700">Leader: <span className="font-normal">{t.leader_name || 'Unassigned'}</span></p>
              <p className="mt-1 font-semibold text-slate-700">Members ({t.members?.length || 0}):</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {t.members?.map((m) => (
                  <span key={m.id} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">{m.name}</span>
                ))}
              </div>
            </div>
            <div className="border-t border-slate-100 pt-3 text-xs text-slate-500">
              Assigned Projects: <strong className="text-slate-800">{t.projects?.length || 0}</strong>
            </div>
          </div>
        ))}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-bold">Create Team</h2>
            <form onSubmit={createTeam} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Team Name *</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Department</label>
                <input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Team Leader</label>
                <select value={form.leader_id} onChange={(e) => setForm({ ...form, leader_id: e.target.value })} className="input">
                  <option value="">Select Leader...</option>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Members</label>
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
                              member_ids: checked ? prev.member_ids.filter((id) => id !== emp.id) : [...prev.member_ids, emp.id],
                            }))
                          }
                        />
                        {emp.name}
                      </label>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Description</label>
                <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="input" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">Create Team</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

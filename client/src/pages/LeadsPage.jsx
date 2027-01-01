import React, { useEffect, useState } from 'react';
import { Plus, Search, ArrowRightLeft, MessageSquarePlus, Trash2, Edit2 } from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

export default function LeadsPage() {
  const { user, settings } = useAuthStore();
  const { addToast } = useToastStore();
  const sym = settings?.currency_symbol || '$';
  const canManage = ['super_admin', 'manager'].includes(user?.role_slug);

  const [leads, setLeads] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [filters, setFilters] = useState({ search: '', status_id: '', source: '', priority: '', assigned_to: '' });
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [selectedLead, setSelectedLead] = useState(null);
  const [activities, setActivities] = useState([]);
  const [noteText, setNoteText] = useState('');
  const [convertModal, setConvertModal] = useState(null);

  const [form, setForm] = useState({
    name: '', company_name: '', email: '', phone: '', website: '',
    industry: '', source: 'Inbound Website', service_interested: '',
    estimated_value: 0, assigned_to: '', status_id: '', priority: 'Medium',
    notes: '', next_followup_date: '',
  });

  const loadData = async () => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });
    const [lRes, sRes, uRes] = await Promise.all([
      api.get(`/leads?${params.toString()}`),
      api.get('/leads/statuses'),
      api.get('/users').catch(() => ({ data: { users: [] } })),
    ]);
    setLeads(lRes.data.leads || []);
    setStatuses(sRes.data.statuses || []);
    setEmployees((uRes.data.users || []).filter((u) => u.role_slug !== 'client'));
  };

  useEffect(() => {
    loadData();
  }, [filters.status_id, filters.source, filters.priority, filters.assigned_to]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '', company_name: '', email: '', phone: '', website: '',
      industry: '', source: 'Inbound Website', service_interested: '',
      estimated_value: 0, assigned_to: '', status_id: statuses[0]?.id || '', priority: 'Medium',
      notes: '', next_followup_date: '',
    });
    setModalOpen(true);
  };

  const openEdit = (lead) => {
    setEditing(lead);
    setForm({
      name: lead.name || '', company_name: lead.company_name || '', email: lead.email || '',
      phone: lead.phone || '', website: lead.website || '', industry: lead.industry || '',
      source: lead.source || '', service_interested: lead.service_interested || '',
      estimated_value: lead.estimated_value || 0, assigned_to: lead.assigned_to || '',
      status_id: lead.status_id || '', priority: lead.priority || 'Medium',
      notes: lead.notes || '', next_followup_date: lead.next_followup_date || '',
    });
    setModalOpen(true);
  };

  const saveLead = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/leads/${editing.id}`, form);
        addToast('Lead updated');
      } else {
        await api.post('/leads', form);
        addToast('Lead created');
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to save lead', 'error');
    }
  };

  const openDetails = async (lead) => {
    const { data } = await api.get(`/leads/${lead.id}`);
    setSelectedLead(data.lead);
    setActivities(data.activities || []);
  };

  const addActivity = async (e) => {
    e.preventDefault();
    if (!noteText.trim() || !selectedLead) return;
    await api.post(`/leads/${selectedLead.id}/activities`, { activity_type: 'Follow-up Note', description: noteText });
    setNoteText('');
    openDetails(selectedLead);
    addToast('Note added');
  };

  const handleAssign = async (leadId, assignedTo) => {
    await api.patch(`/leads/${leadId}/assign`, { assigned_to: assignedTo ? Number(assignedTo) : null });
    addToast('Lead assignment updated');
    loadData();
  };

  const handleConvert = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/leads/${convertModal.id}/convert`, {
        project_name: convertModal.project_name,
        planned_budget: Number(convertModal.planned_budget || 0),
        deadline: convertModal.deadline || null,
      });
      addToast('Lead converted to Client & Project!');
      setConvertModal(null);
      loadData();
    } catch (err) {
      addToast(err.response?.data?.error || 'Conversion failed', 'error');
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Archive this lead?')) return;
    await api.delete(`/leads/${id}`);
    addToast('Lead archived');
    loadData();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Leads & CRM</h1>
          <p className="text-sm text-slate-500">Manage prospects, follow-ups, and deal conversions.</p>
        </div>
        {canManage && (
          <button onClick={openCreate} className="btn-primary">
            <Plus size={16} /> Add Lead
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="card grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search name, company, email..."
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && loadData()}
            className="input pl-9"
          />
        </div>
        <select value={filters.status_id} onChange={(e) => setFilters({ ...filters, status_id: e.target.value })} className="input">
          <option value="">All Statuses</option>
          {statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={filters.priority} onChange={(e) => setFilters({ ...filters, priority: e.target.value })} className="input">
          <option value="">All Priorities</option>
          {['Low', 'Medium', 'High', 'Urgent'].map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select value={filters.assigned_to} onChange={(e) => setFilters({ ...filters, assigned_to: e.target.value })} className="input">
          <option value="">All Assignees</option>
          {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        <button onClick={loadData} className="btn-secondary">Apply Search</button>
      </div>

      {/* Leads Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Lead</th>
              <th className="px-4 py-3">Company</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Value</th>
              <th className="px-4 py-3">Priority</th>
              <th className="px-4 py-3">Assigned To</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {leads.map((l) => (
              <tr key={l.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3">
                  <button onClick={() => openDetails(l)} className="font-semibold text-indigo-600 hover:underline text-left">
                    {l.name}
                  </button>
                  <p className="text-xs text-slate-500">{l.email || l.phone || l.lead_code}</p>
                </td>
                <td className="px-4 py-3 text-slate-700">{l.company_name || '—'}</td>
                <td className="px-4 py-3">
                  <span
                    className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium text-white"
                    style={{ backgroundColor: l.status_color || '#6366f1' }}
                  >
                    {l.status_name}
                  </span>
                </td>
                <td className="px-4 py-3 font-medium text-slate-800">{sym}{Number(l.estimated_value || 0).toLocaleString()}</td>
                <td className="px-4 py-3">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{l.priority}</span>
                </td>
                <td className="px-4 py-3">
                  {canManage ? (
                    <select
                      value={l.assigned_to || ''}
                      onChange={(e) => handleAssign(l.id, e.target.value)}
                      className="rounded-md border border-slate-200 px-2 py-1 text-xs"
                    >
                      <option value="">Unassigned</option>
                      {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                    </select>
                  ) : (
                    <span className="text-xs text-slate-700">{l.assigned_name || 'Unassigned'}</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    {canManage && !l.converted_client_id && (
                      <button
                        onClick={() => setConvertModal({ id: l.id, project_name: `${l.company_name || l.name} Project`, planned_budget: 0, deadline: '' })}
                        className="rounded p-1.5 text-emerald-600 hover:bg-emerald-50"
                        title="Convert to Project"
                      >
                        <ArrowRightLeft size={15} />
                      </button>
                    )}
                    {canManage && (
                      <>
                        <button onClick={() => openEdit(l)} className="rounded p-1.5 text-slate-600 hover:bg-slate-100" title="Edit">
                          <Edit2 size={15} />
                        </button>
                        <button onClick={() => handleDelete(l.id)} className="rounded p-1.5 text-rose-600 hover:bg-rose-50" title="Archive">
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!leads.length && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">No leads found.</td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </div>

      {/* Create / Edit Lead Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-bold">{editing ? 'Edit Lead' : 'Add New Lead'}</h2>
            <form onSubmit={saveLead} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Name *</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Company Name</label>
                <input value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Email</label>
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Phone</label>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Source</label>
                <input value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Service Interested In</label>
                <input value={form.service_interested} onChange={(e) => setForm({ ...form, service_interested: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Estimated Deal Value</label>
                <input type="number" value={form.estimated_value} onChange={(e) => setForm({ ...form, estimated_value: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Priority</label>
                <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="input">
                  {['Low', 'Medium', 'High', 'Urgent'].map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Assigned Employee</label>
                <select value={form.assigned_to} onChange={(e) => setForm({ ...form, assigned_to: e.target.value })} className="input">
                  <option value="">Unassigned</option>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Next Follow-up Date</label>
                <input type="date" value={form.next_followup_date} onChange={(e) => setForm({ ...form, next_followup_date: e.target.value })} className="input" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Notes</label>
                <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="input" />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">Save Lead</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lead Details & Activity Drawer */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
          <div className="flex h-full w-full max-w-md flex-col bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <span className="text-xs font-semibold text-indigo-600">{selectedLead.lead_code}</span>
                <h2 className="text-lg font-bold text-slate-900">{selectedLead.name}</h2>
                <p className="text-xs text-slate-500">{selectedLead.company_name} · {selectedLead.email}</p>
              </div>
              <button onClick={() => setSelectedLead(null)} className="text-sm text-slate-500 hover:text-slate-900">Close</button>
            </div>
            <div className="mt-4 flex-1 overflow-y-auto space-y-4">
              <div className="rounded-lg bg-slate-50 p-3 text-xs space-y-1">
                <p><span className="font-semibold">Service:</span> {selectedLead.service_interested || 'N/A'}</p>
                <p><span className="font-semibold">Est. Value:</span> {sym}{Number(selectedLead.estimated_value || 0).toLocaleString()}</p>
                <p><span className="font-semibold">Notes:</span> {selectedLead.notes || 'None'}</p>
              </div>

              <form onSubmit={addActivity} className="space-y-2">
                <label className="text-xs font-semibold text-slate-700">Add Follow-up Note</label>
                <div className="flex gap-2">
                  <input value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Log call or email note..." className="input" />
                  <button type="submit" className="btn-primary px-3"><MessageSquarePlus size={16} /></button>
                </div>
              </form>

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">Activity History</h3>
                <div className="space-y-2">
                  {activities.map((a) => (
                    <div key={a.id} className="rounded-lg border border-slate-100 p-2.5 text-xs">
                      <p className="font-semibold text-slate-800">{a.activity_type}</p>
                      <p className="text-slate-600">{a.description}</p>
                      <p className="mt-1 text-[11px] text-slate-400">{a.user_name || 'System'} · {a.created_at}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Convert Lead Modal */}
      {convertModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-2 text-lg font-bold">Convert Lead to Client & Project</h2>
            <p className="mb-4 text-xs text-slate-500">Retains full lead history while creating a client portal account and project.</p>
            <form onSubmit={handleConvert} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Project Name</label>
                <input required value={convertModal.project_name} onChange={(e) => setConvertModal({ ...convertModal, project_name: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Planned Budget</label>
                <input type="number" value={convertModal.planned_budget} onChange={(e) => setConvertModal({ ...convertModal, planned_budget: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Target Deadline</label>
                <input type="date" value={convertModal.deadline} onChange={(e) => setConvertModal({ ...convertModal, deadline: e.target.value })} className="input" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setConvertModal(null)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">Convert Now</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

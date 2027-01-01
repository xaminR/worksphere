import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Upload, CheckCircle2, MessageSquare, Plus, AlertTriangle, CheckSquare, Flag, FileText, Users } from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

export default function ProjectDetailPage() {
  const { id } = useParams();
  const { user, settings } = useAuthStore();
  const { addToast } = useToastStore();
  const sym = settings?.currency_symbol || '$';
  const isClient = user?.role_slug === 'client';
  const isAdminOrMgr = ['super_admin', 'manager'].includes(user?.role_slug);

  const [data, setData] = useState(null);
  const [msForm, setMsForm] = useState({ title: '', due_date: '', description: '' });
  const [feedbackForm, setFeedbackForm] = useState({ feedback_type: 'Feedback', message: '' });

  const load = async () => {
    const res = await api.get(`/projects/${id}`);
    setData(res.data);
  };

  useEffect(() => { load(); }, [id]);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('client_visible', '1');
    await api.post(`/projects/${id}/files`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
    addToast('File uploaded');
    load();
  };

  const addMilestone = async (e) => {
    e.preventDefault();
    await api.post(`/projects/${id}/milestones`, msForm);
    setMsForm({ title: '', due_date: '', description: '' });
    addToast('Milestone added');
    load();
  };

  const approveMilestone = async (msId) => {
    await api.patch(`/projects/milestones/${msId}`, { client_approved: 1, client_feedback: 'Approved via Client Portal' });
    addToast('Milestone approved');
    load();
  };

  const submitFeedback = async (e) => {
    e.preventDefault();
    if (!feedbackForm.message.trim()) return;
    await api.post(`/projects/${id}/feedback`, feedbackForm);
    setFeedbackForm({ feedback_type: 'Feedback', message: '' });
    addToast('Feedback submitted');
    load();
  };

  if (!data) return <div className="p-8 text-sm text-slate-500">Loading project...</div>;
  const { project, members, tasks, milestones, files, feedback, budgetSummary, activities } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="text-xs font-bold text-amber-800">{project.project_code}</span>
            <h1 className="text-2xl font-bold text-slate-900">{project.name}</h1>
            <p className="mt-1 text-sm text-slate-600">{project.description}</p>
            <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
              <span>Client: <strong className="text-slate-800">{project.client_company || project.client_name}</strong></span>
              <span>Manager: <strong className="text-slate-800">{project.manager_name || 'N/A'}</strong></span>
              <span>Timeline: <strong className="text-slate-800">{project.start_date || 'TBD'} → {project.deadline || 'TBD'}</strong></span>
              <span>Status: <strong className="text-amber-800">{project.status}</strong></span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/chat" className="btn-secondary"><MessageSquare size={15} /> Project Chat</Link>
            {!isClient && <Link to="/timeline" className="btn-primary">Open Timeline</Link>}
          </div>
        </div>
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-xs font-medium">
            <span>Overall Progress</span>
            <span>{project.progress || 0}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-stone-200">
            <div className="h-2.5 rounded-full bg-gradient-to-r from-amber-500 to-yellow-500" style={{ width: `${project.progress || 0}%` }} />
          </div>
        </div>
      </div>

      {/* Budget Summary (Hidden from clients BR-014) */}
      {budgetSummary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="card p-4">
            <p className="text-xs text-slate-500">Planned Budget</p>
            <p className="mt-1 text-xl font-bold">{sym}{budgetSummary.planned_budget.toLocaleString()}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-slate-500">Actual Expenses</p>
            <p className="mt-1 text-xl font-bold text-rose-600">{sym}{budgetSummary.actual_expenses.toLocaleString()}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-slate-500">Remaining Budget ({budgetSummary.utilization_pct}% used)</p>
            <p className="mt-1 text-xl font-bold text-emerald-600">{sym}{budgetSummary.remaining_budget.toLocaleString()}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-slate-500">Payments Received</p>
            <p className="mt-1 text-xl font-bold text-indigo-600">{sym}{budgetSummary.total_received.toLocaleString()}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Tasks */}
        <div className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold"><CheckSquare size={17} className="text-amber-700" /> Tasks ({tasks.length})</h2>
            {!isClient && <Link to="/tasks" className="text-xs font-semibold text-amber-800 hover:underline">Manage in Task Board</Link>}
          </div>
          <div className="space-y-2.5 max-h-80 overflow-y-auto">
            {tasks.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-xl border border-stone-200 p-3 text-sm">
                <div>
                  <p className="flex items-center gap-1.5 font-semibold text-stone-900">
                    {t.status === 'Blocked' && <AlertTriangle size={14} className="text-rose-600 shrink-0" />}
                    {t.title}
                  </p>
                  <p className="text-xs text-stone-600">{t.assigned_name || 'Unassigned'} · Due {t.due_date || 'N/A'}</p>
                </div>
                <span className="badge-gold">{t.status}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Milestones */}
        <div className="card p-5 space-y-4">
          <h2 className="flex items-center gap-2 text-base font-bold"><Flag size={17} className="text-amber-700" /> Milestones</h2>
          <div className="space-y-2.5">
            {milestones.map((m) => (
              <div key={m.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">{m.title}</p>
                  <p className="text-xs text-slate-500">Due {m.due_date} · Status: {m.status}</p>
                </div>
                {m.client_approved ? (
                  <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600">
                    <CheckCircle2 size={14} /> Approved
                  </span>
                ) : isClient ? (
                  <button onClick={() => approveMilestone(m.id)} className="btn-primary py-1 px-2.5 text-xs">
                    Approve
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">Awaiting client</span>
                )}
              </div>
            ))}
          </div>
          {isAdminOrMgr && (
            <form onSubmit={addMilestone} className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              <input required placeholder="Milestone title" value={msForm.title} onChange={(e) => setMsForm({ ...msForm, title: e.target.value })} className="input flex-1" />
              <input required type="date" value={msForm.due_date} onChange={(e) => setMsForm({ ...msForm, due_date: e.target.value })} className="input w-36" />
              <button type="submit" className="btn-primary px-3"><Plus size={15} /></button>
            </form>
          )}
        </div>

        {/* Files & Team */}
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold"><FileText size={17} className="text-amber-700" /> Shared Files & Deliverables</h2>
            <label className="btn-secondary cursor-pointer py-1.5 px-3 text-xs">
              <Upload size={14} /> Upload
              <input type="file" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
          <div className="space-y-2">
            {files.map((f) => (
              <a key={f.id} href={f.file_url} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5 text-xs hover:bg-slate-50">
                <span className="font-medium text-indigo-600">{f.file_name}</span>
                <span className="text-slate-400">{f.uploaded_by_name}</span>
              </a>
            ))}
            {!files.length && <p className="text-xs text-slate-500">No files uploaded yet.</p>}
          </div>

          <h3 className="flex items-center gap-2 pt-2 text-sm font-bold"><Users size={15} className="text-amber-700" /> Project Team</h3>
          <div className="flex flex-wrap gap-2">
            {members.map((m) => (
              <span key={m.id} className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                {m.name} ({m.responsibility})
              </span>
            ))}
          </div>
        </div>

        {/* Client Feedback & Revisions (FR-041) */}
        <div className="card p-5 space-y-4">
          <h2 className="text-base font-semibold">Client Feedback & Revision Requests</h2>
          <form onSubmit={submitFeedback} className="space-y-2">
            <div className="flex gap-2">
              <select value={feedbackForm.feedback_type} onChange={(e) => setFeedbackForm({ ...feedbackForm, feedback_type: e.target.value })} className="input w-40 text-xs">
                <option value="Feedback">Feedback</option>
                <option value="Approval">Approval</option>
                <option value="Revision Request">Revision Request</option>
              </select>
              <input
                value={feedbackForm.message}
                onChange={(e) => setFeedbackForm({ ...feedbackForm, message: e.target.value })}
                placeholder="Write feedback or request changes..."
                className="input flex-1 text-xs"
              />
              <button type="submit" className="btn-primary text-xs">Submit</button>
            </div>
          </form>
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {feedback.map((fb) => (
              <div key={fb.id} className="rounded-lg border border-slate-100 p-3 text-xs">
                <div className="flex justify-between font-semibold">
                  <span className="text-indigo-700">{fb.feedback_type}</span>
                  <span className="text-slate-400">{fb.client_name}</span>
                </div>
                <p className="mt-1 text-slate-700">{fb.message}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {!isClient && activities?.length > 0 && (
        <div className="card p-5">
          <h2 className="mb-3 text-base font-semibold">Project Activity Log</h2>
          <div className="space-y-2 text-xs">
            {activities.map((a) => (
              <p key={a.id} className="text-slate-600">
                <strong className="text-slate-800">{a.user_name || 'System'}</strong>: {a.details} <span className="text-slate-400">({a.created_at})</span>
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

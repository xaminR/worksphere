import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

const CATEGORIES = [
  'Employee / Labor Cost',
  'Software and Tools',
  'Marketing',
  'Hosting and Infrastructure',
  'Third-Party Services',
  'Other Expenses',
];

export default function FinanceExpensesPage() {
  const { settings } = useAuthStore();
  const { addToast } = useToastStore();
  const sym = settings?.currency_symbol || '$';

  const [expenses, setExpenses] = useState([]);
  const [projects, setProjects] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [form, setForm] = useState({
    project_id: '', category: CATEGORIES[0], description: '',
    amount: '', expense_date: new Date().toISOString().slice(0, 10), approval_status: 'Approved',
  });

  const load = async () => {
    const [eRes, pRes] = await Promise.all([api.get('/finance/expenses'), api.get('/projects')]);
    setExpenses(eRes.data.expenses || []);
    setProjects(pRes.data.projects || []);
  };

  useEffect(() => { load(); }, []);

  const recordExpense = async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      if (receipt) fd.append('receipt', receipt);
      await api.post(`/finance/projects/${form.project_id}/expenses`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      addToast('Expense recorded');
      setModalOpen(false);
      setReceipt(null);
      load();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to record expense', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Expenses</h1>
          <p className="text-sm text-slate-500">Track project expenses, receipts, and approval status.</p>
        </div>
        <button onClick={() => setModalOpen(true)} className="btn-primary">
          <Plus size={16} /> Record Expense
        </button>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Project</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Description</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {expenses.map((ex) => (
              <tr key={ex.id}>
                <td className="px-4 py-3 font-mono text-xs text-indigo-600">{ex.expense_code}</td>
                <td className="px-4 py-3 font-medium text-slate-900">{ex.project_name}</td>
                <td className="px-4 py-3 text-xs text-slate-600">{ex.category}</td>
                <td className="px-4 py-3 text-slate-700">{ex.description}</td>
                <td className="px-4 py-3 text-xs text-slate-500">{ex.expense_date}</td>
                <td className="px-4 py-3 font-semibold text-rose-600">{sym}{Number(ex.amount).toLocaleString()}</td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">{ex.approval_status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-bold">Record Project Expense</h2>
            <form onSubmit={recordExpense} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Project * (BR-007)</label>
                <select required value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })} className="input">
                  <option value="">Select Project...</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Category</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="input">
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Description *</label>
                <input required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="input" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Amount *</label>
                  <input required type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Date *</label>
                  <input required type="date" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} className="input" />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Receipt Attachment</label>
                <input type="file" onChange={(e) => setReceipt(e.target.files?.[0] || null)} className="text-xs" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">Save Expense</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

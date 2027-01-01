import React, { useEffect, useState } from 'react';
import { AlertTriangle, Edit3 } from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

export default function FinanceBudgetsPage() {
  const { settings } = useAuthStore();
  const { addToast } = useToastStore();
  const sym = settings?.currency_symbol || '$';

  const [budgets, setBudgets] = useState([]);
  const [categories, setCategories] = useState([]);
  const [editingProj, setEditingProj] = useState(null);
  const [items, setItems] = useState([]);

  const load = async () => {
    const { data } = await api.get('/finance/budgets');
    setBudgets(data.budgets || []);
    setCategories(data.categories || []);
  };

  useEffect(() => { load(); }, []);

  const openBudgetPlan = async (proj) => {
    const { data } = await api.get(`/finance/projects/${proj.id}/budget`);
    const mapped = categories.map((cat) => {
      const found = data.items?.find((i) => i.category === cat);
      return { category: cat, planned_amount: found ? found.planned_amount : 0, notes: found?.notes || '' };
    });
    setItems(mapped);
    setEditingProj(proj);
  };

  const saveBudget = async (e) => {
    e.preventDefault();
    await api.put(`/finance/projects/${editingProj.id}/budget`, { items });
    addToast('Project budget updated');
    setEditingProj(null);
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Project Budgets</h1>
        <p className="text-sm text-slate-500">Plan category budgets and monitor utilization and overruns.</p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {budgets.map((b) => (
          <div key={b.id} className="card p-5 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-semibold text-indigo-600">{b.project_code}</span>
                <h2 className="text-base font-bold text-slate-900">{b.name}</h2>
              </div>
              <button onClick={() => openBudgetPlan(b)} className="btn-secondary py-1.5 px-3 text-xs">
                <Edit3 size={14} /> Plan Budget
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-xs">
              <div>
                <p className="text-slate-500">Planned</p>
                <p className="font-bold text-slate-900">{sym}{b.planned_budget.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-slate-500">Actual</p>
                <p className="font-bold text-rose-600">{sym}{b.actual_expenses.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-slate-500">Remaining</p>
                <p className={`font-bold ${b.remaining_budget < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {sym}{b.remaining_budget.toLocaleString()}
                </p>
              </div>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span>Utilization</span>
                <span className="font-semibold">{b.utilization_pct}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100">
                <div
                  className={`h-2 rounded-full ${
                    b.utilization_pct > 100 ? 'bg-rose-600' : b.utilization_pct >= 75 ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, b.utilization_pct)}%` }}
                />
              </div>
            </div>

            {b.utilization_pct >= 75 && (
              <div className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${b.is_overrun ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>
                <AlertTriangle size={14} />
                {b.is_overrun ? 'Budget exceeded!' : 'Budget threshold alert (75%+ consumed)'}
              </div>
            )}
          </div>
        ))}
      </div>

      {editingProj && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-bold">Plan Budget — {editingProj.name}</h2>
            <form onSubmit={saveBudget} className="space-y-3">
              {items.map((item, idx) => (
                <div key={item.category} className="flex items-center justify-between gap-3">
                  <label className="text-xs font-medium text-slate-700 flex-1">{item.category}</label>
                  <input
                    type="number"
                    min="0"
                    value={item.planned_amount}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx].planned_amount = Number(e.target.value);
                      setItems(next);
                    }}
                    className="input w-36 text-right"
                  />
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setEditingProj(null)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">Save Budget</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

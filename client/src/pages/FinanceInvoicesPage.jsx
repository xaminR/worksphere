import React, { useEffect, useState } from 'react';
import { Plus, CreditCard } from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

export default function FinanceInvoicesPage() {
  const { user, settings } = useAuthStore();
  const { addToast } = useToastStore();
  const sym = settings?.currency_symbol || '$';
  const canManage = ['super_admin', 'manager'].includes(user?.role_slug);

  const [invoices, setInvoices] = useState([]);
  const [payments, setPayments] = useState([]);
  const [projects, setProjects] = useState([]);
  const [invModal, setInvModal] = useState(false);
  const [payModal, setPayModal] = useState(null);

  const [invForm, setInvForm] = useState({
    project_id: '', amount: '', issue_date: new Date().toISOString().slice(0, 10), due_date: '', notes: '',
  });
  const [payForm, setPayForm] = useState({
    amount: '', payment_date: new Date().toISOString().slice(0, 10), method: 'Wire Transfer', reference_no: '',
  });

  const load = async () => {
    const res = await api.get('/finance/invoices');
    setInvoices(res.data.invoices || []);
    setPayments(res.data.payments || []);
    if (canManage) {
      const pRes = await api.get('/projects');
      setProjects(pRes.data.projects || []);
    }
  };

  useEffect(() => { load(); }, []);

  const createInvoice = async (e) => {
    e.preventDefault();
    try {
      await api.post('/finance/invoices', invForm);
      addToast('Invoice created');
      setInvModal(false);
      load();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to create invoice', 'error');
    }
  };

  const recordPayment = async (e) => {
    e.preventDefault();
    try {
      await api.post('/finance/payments', { ...payForm, invoice_id: payModal.id });
      addToast('Payment recorded');
      setPayModal(null);
      load();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to record payment', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Invoices & Payments</h1>
          <p className="text-sm text-slate-500">Manage client billing, payment status, and transaction history.</p>
        </div>
        {canManage && (
          <button onClick={() => setInvModal(true)} className="btn-primary">
            <Plus size={16} /> Create Invoice
          </button>
        )}
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="border-b bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Invoice #</th>
              <th className="px-4 py-3">Project / Client</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Paid</th>
              <th className="px-4 py-3">Due Date</th>
              <th className="px-4 py-3">Status</th>
              {canManage && <th className="px-4 py-3 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {invoices.map((inv) => (
              <tr key={inv.id}>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-indigo-600">{inv.invoice_number}</td>
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900">{inv.project_name}</p>
                  <p className="text-xs text-slate-500">{inv.client_company || inv.client_name}</p>
                </td>
                <td className="px-4 py-3 font-semibold">{sym}{Number(inv.amount).toLocaleString()}</td>
                <td className="px-4 py-3 text-emerald-700 font-medium">{sym}{Number(inv.paid_amount).toLocaleString()}</td>
                <td className="px-4 py-3 text-xs text-slate-500">{inv.due_date}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${inv.status === 'Paid' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                    {inv.status}
                  </span>
                </td>
                {canManage && (
                  <td className="px-4 py-3 text-right">
                    {inv.status !== 'Paid' && (
                      <button
                        onClick={() => {
                          setPayModal(inv);
                          setPayForm({ amount: Number(inv.amount) - Number(inv.paid_amount), payment_date: new Date().toISOString().slice(0, 10), method: 'Wire Transfer', reference_no: '' });
                        }}
                        className="btn-secondary py-1 px-2.5 text-xs"
                      >
                        <CreditCard size={13} /> Record Payment
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      <div className="card p-5">
        <h2 className="mb-3 text-base font-semibold">Recent Payments</h2>
        <div className="space-y-2 text-xs">
          {payments.map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3">
              <div>
                <p className="font-semibold text-slate-800">{p.invoice_number} — {p.project_name}</p>
                <p className="text-slate-500">{p.payment_date} · {p.method} · Ref: {p.reference_no || 'N/A'}</p>
              </div>
              <span className="text-sm font-bold text-emerald-600">{sym}{Number(p.amount).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>

      {invModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-bold">Create Invoice</h2>
            <form onSubmit={createInvoice} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Project *</label>
                <select required value={invForm.project_id} onChange={(e) => setInvForm({ ...invForm, project_id: e.target.value })} className="input">
                  <option value="">Select Project...</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Amount *</label>
                <input required type="number" step="0.01" value={invForm.amount} onChange={(e) => setInvForm({ ...invForm, amount: e.target.value })} className="input" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Issue Date *</label>
                  <input required type="date" value={invForm.issue_date} onChange={(e) => setInvForm({ ...invForm, issue_date: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Due Date *</label>
                  <input required type="date" value={invForm.due_date} onChange={(e) => setInvForm({ ...invForm, due_date: e.target.value })} className="input" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setInvModal(false)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">Create Invoice</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {payModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-bold">Record Payment ({payModal.invoice_number})</h2>
            <form onSubmit={recordPayment} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Amount *</label>
                <input required type="number" step="0.01" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Payment Date *</label>
                <input required type="date" value={payForm.payment_date} onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Method</label>
                <input value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })} className="input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Reference Number</label>
                <input value={payForm.reference_no} onChange={(e) => setPayForm({ ...payForm, reference_no: e.target.value })} className="input" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayModal(null)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">Save Payment</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

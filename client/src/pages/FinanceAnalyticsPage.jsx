import React, { useEffect, useState } from 'react';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend
} from 'recharts';
import { Download } from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';

const COLORS = ['#d97706', '#1c1917', '#f59e0b', '#059669', '#92400e'];

export default function FinanceAnalyticsPage() {
  const { settings } = useAuthStore();
  const sym = settings?.currency_symbol || '$';
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get('/finance/overview').then((res) => setData(res.data));
  }, []);

  const exportReport = async (format) => {
    const res = await api.get(`/finance/reports/export?type=profit-loss&format=${format}`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `worksphere-financial-report.${format}`);
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  if (!data) return <div className="p-8 text-sm text-slate-500">Loading financial analytics...</div>;
  const s = data.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Revenue & Financial Analytics</h1>
          <p className="text-sm text-slate-500">Track revenue, expenses, net profit, and export P&L reports.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => exportReport('csv')} className="btn-secondary text-xs"><Download size={14} /> CSV</button>
          <button onClick={() => exportReport('xlsx')} className="btn-secondary text-xs"><Download size={14} /> Excel</button>
          <button onClick={() => exportReport('pdf')} className="btn-primary text-xs"><Download size={14} /> PDF Report</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Total Revenue" value={`${sym}${s.totalRevenue.toLocaleString()}`} color="text-emerald-800" />
        <StatCard label="Total Expenses" value={`${sym}${s.totalExpenses.toLocaleString()}`} color="text-rose-800" />
        <StatCard label="Net Profit" value={`${sym}${s.netProfit.toLocaleString()}`} color="text-amber-900" />
        <StatCard label="Outstanding Payments" value={`${sym}${s.outstandingPayments.toLocaleString()}`} color="text-amber-800" />
        <StatCard label="Total Project Value" value={`${sym}${s.totalProjectValue.toLocaleString()}`} color="text-stone-950" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-4 text-base font-semibold">Monthly Revenue vs Expenses & Profit</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.monthlyChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="revenue" stroke="#10b981" strokeWidth={2} name="Revenue" />
                <Line type="monotone" dataKey="expenses" stroke="#ef4444" strokeWidth={2} name="Expenses" />
                <Line type="monotone" dataKey="profit" stroke="#4f46e5" strokeWidth={2} name="Net Profit" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="mb-4 text-base font-semibold">Revenue by Project</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.revenueByProject}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="received" fill="#10b981" name="Received" />
                <Bar dataKey="expenses" fill="#ef4444" name="Expenses" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5 lg:col-span-2">
          <h2 className="mb-4 text-base font-semibold">Revenue Share by Client</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.revenueByClient} dataKey="received" nameKey="company_name" cx="50%" cy="50%" outerRadius={90} label>
                  {data.revenueByClient.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, color }) {
  return (
    <div className="card-gold p-3.5 sm:p-4">
      <p className="truncate text-xs font-semibold text-stone-600">{label}</p>
      <p className={`mt-1 truncate text-xl sm:text-2xl font-bold ${color}`}>{value}</p>
    </div>
  );
}

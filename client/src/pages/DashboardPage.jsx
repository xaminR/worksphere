import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  AreaChart, Area, Legend
} from 'recharts';
import {
  Target, FolderKanban, Users, DollarSign, TrendingUp, AlertCircle, CheckCircle2, Clock
} from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { formatDate } from '../utils/format';

export default function DashboardPage() {
  const { settings } = useAuthStore();
  const sym = settings?.currency_symbol || '$';
  const [data, setData] = useState(null);
  const [financeChart, setFinanceChart] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get('/dashboard');
        setData(res.data);
        if (['super_admin', 'manager'].includes(res.data.role)) {
          const fin = await api.get('/finance/overview').catch(() => null);
          if (fin?.data?.monthlyChart) setFinanceChart(fin.data.monthlyChart);
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Loading dashboard...</div>;
  }
  if (!data) {
    return <div className="p-8 text-sm text-rose-600">Unable to load dashboard.</div>;
  }

  // Client Dashboard (Section 4.3)
  if (data.role === 'client') {
    const k = data.kpis;
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Client Portal Dashboard</h1>
          <p className="text-sm text-slate-500">Track your active projects, milestones, and deliverables.</p>
        </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Active Projects" value={k.activeProjects} icon={FolderKanban} color="gold" />
          <KpiCard label="Completed Projects" value={k.completedProjects} icon={CheckCircle2} color="emerald" />
          <KpiCard label="Upcoming Milestones" value={k.upcomingMilestones} icon={Clock} color="amber" />
          <KpiCard label="Pending Approvals" value={k.pendingApprovals} icon={AlertCircle} color="rose" />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="card p-5">
            <h2 className="mb-4 text-base font-semibold text-slate-900">My Projects</h2>
            <div className="space-y-3">
              {data.projects.map((p) => (
                <Link key={p.id} to={`/projects/${p.id}`} className="block rounded-xl border border-stone-200 p-3.5 hover:border-amber-400 hover:bg-amber-50/40 transition-all">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-stone-900">{p.name}</span>
                    <span className="badge-gold">{p.status}</span>
                  </div>
                  <div className="mt-2.5 h-2 w-full rounded-full bg-stone-200">
                    <div className="h-2 rounded-full bg-gradient-to-r from-amber-500 to-yellow-500" style={{ width: `${p.progress || 0}%` }} />
                  </div>
                  <div className="mt-1.5 flex justify-between text-xs font-medium text-stone-600">
                    <span>Progress: {p.progress || 0}%</span>
                    <span>Deadline: {formatDate(p.deadline)}</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          <div className="card p-5">
            <h2 className="mb-4 text-base font-bold text-stone-900">Upcoming Milestones</h2>
            <div className="space-y-3">
              {data.milestones.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 p-3.5">
                  <div>
                    <p className="text-sm font-bold text-stone-900">{m.title}</p>
                    <p className="text-xs text-stone-600">{m.project_name} · Due {formatDate(m.due_date)}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${m.client_approved ? 'bg-emerald-100 text-emerald-900' : 'badge-gold'}`}>
                    {m.client_approved ? 'Approved' : m.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Employee Dashboard (Section 4.2)
  if (data.role === 'employee') {
    const k = data.kpis;
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Workspace</h1>
          <p className="text-sm text-slate-500">Your assigned projects, tasks, and upcoming deadlines.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <KpiCard label="Assigned Projects" value={k.assignedProjects} icon={FolderKanban} color="gold" />
          <KpiCard label="Pending Tasks" value={k.pendingTasks} icon={Clock} color="amber" />
          <KpiCard label="Due Today" value={k.dueToday} icon={Target} color="obsidian" />
          <KpiCard label="Overdue Tasks" value={k.overdueTasks} icon={AlertCircle} color="rose" />
          <KpiCard label="Completed Tasks" value={k.completedTasks} icon={CheckCircle2} color="emerald" />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="card p-5">
            <h2 className="mb-4 text-base font-semibold">My Tasks</h2>
            <div className="space-y-2.5">
              {data.tasks.map((t) => (
                <Link key={t.id} to={`/projects/${t.project_id}`} className="flex items-center justify-between rounded-lg border border-slate-100 p-3 hover:bg-slate-50">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{t.title}</p>
                    <p className="text-xs text-slate-500">{t.project_name} · Due {t.due_date || 'N/A'}</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">{t.status}</span>
                </Link>
              ))}
            </div>
          </div>
          <div className="card p-5">
            <h2 className="mb-4 text-base font-semibold">My Assigned Projects</h2>
            <div className="space-y-2.5">
              {data.projects.map((p) => (
                <Link key={p.id} to={`/projects/${p.id}`} className="block rounded-lg border border-slate-100 p-3 hover:bg-slate-50">
                  <div className="flex justify-between">
                    <span className="text-sm font-medium text-slate-900">{p.name}</span>
                    <span className="text-xs text-indigo-600">{p.progress || 0}%</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100">
                    <div className="h-1.5 rounded-full bg-indigo-600" style={{ width: `${p.progress || 0}%` }} />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Admin / Manager Dashboard (Section 4.1)
  const k = data.kpis;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Executive Overview</h1>
          <p className="text-sm text-slate-500">Complete business operations across CRM, delivery, and finance.</p>
        </div>
        <div className="flex gap-2">
          <Link to="/leads" className="btn-secondary">Manage Leads</Link>
          <Link to="/projects" className="btn-primary">View Projects</Link>
        </div>
      </div>

      {/* 10 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard label="Total Leads" value={k.totalLeads} icon={Target} color="gold" />
        <KpiCard label="New Leads" value={k.newLeads} icon={Target} color="obsidian" />
        <KpiCard label="Converted Leads" value={k.convertedLeads} icon={CheckCircle2} color="emerald" />
        <KpiCard label="Active Projects" value={k.activeProjects} icon={FolderKanban} color="gold" />
        <KpiCard label="Completed Projects" value={k.completedProjects} icon={CheckCircle2} color="emerald" />
        <KpiCard label="Total Employees" value={k.totalEmployees} icon={Users} color="obsidian" />
        <KpiCard label="Total Revenue" value={`${sym}${k.totalRevenue.toLocaleString()}`} icon={DollarSign} color="emerald" />
        <KpiCard label="Total Expenses" value={`${sym}${k.totalExpenses.toLocaleString()}`} icon={DollarSign} color="rose" />
        <KpiCard label="Net Profit" value={`${sym}${k.netProfit.toLocaleString()}`} icon={TrendingUp} color="gold" />
        <KpiCard label="Outstanding" value={`${sym}${k.outstandingPayments.toLocaleString()}`} icon={AlertCircle} color="amber" />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card p-4 sm:p-5">
          <h2 className="mb-4 text-base font-bold text-stone-900">Revenue & Expenses</h2>
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={financeChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Area type="monotone" dataKey="revenue" stroke="#d97706" fill="#d9770633" name="Revenue" />
                <Area type="monotone" dataKey="expenses" stroke="#1c1917" fill="#1c191722" name="Expenses" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-4 sm:p-5">
          <h2 className="mb-4 text-base font-bold text-stone-900">Lead Conversion Pipeline</h2>
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.leadPipeline}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#d97706" radius={[6, 6, 0, 0]} name="Leads" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Projects, Deadlines, Workload, Activities */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-4 text-base font-semibold text-slate-900">Recent Projects & Budget Overview</h2>
          <div className="space-y-3">
            {data.recentProjects.map((p) => (
              <Link key={p.id} to={`/projects/${p.id}`} className="block rounded-lg border border-slate-100 p-3 hover:bg-slate-50">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{p.name}</p>
                    <p className="text-xs text-slate-500">{p.client_company} · {p.status}</p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="font-semibold text-slate-800">{sym}{Number(p.actual_expenses).toLocaleString()} / {sym}{Number(p.planned_budget).toLocaleString()}</p>
                    <p className="text-slate-500">{p.progress || 0}% complete</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="mb-4 text-base font-semibold text-slate-900">Upcoming Deadlines</h2>
          <div className="space-y-2.5">
            {data.upcomingDeadlines.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">{t.title}</p>
                  <p className="text-xs text-slate-500">{t.project_name} · {t.assigned_name || 'Unassigned'}</p>
                </div>
                <span className="rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">{t.due_date}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="mb-4 text-base font-semibold text-slate-900">Employee Workload</h2>
          <div className="space-y-2.5">
            {data.employeeWorkload.map((e) => (
              <div key={e.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">{e.name}</p>
                  <p className="text-xs text-slate-500">{e.designation}</p>
                </div>
                <div className="flex gap-3 text-xs">
                  <span className="text-amber-600 font-medium">{e.pending_tasks} pending</span>
                  <span className="text-emerald-600 font-medium">{e.completed_tasks} done</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="mb-4 text-base font-semibold text-slate-900">Recent Activities</h2>
          <div className="space-y-2.5">
            {data.recentActivities.map((a) => (
              <div key={a.id} className="rounded-lg border border-slate-100 p-2.5 text-xs">
                <p className="font-medium text-slate-800">{a.details || a.action}</p>
                <p className="mt-0.5 text-slate-400">{a.user_name || 'System'} · {a.module} · {a.created_at}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ label, value, icon: Icon, color = 'gold' }) {
  const colors = {
    gold: 'bg-amber-200 text-amber-950 border border-amber-400',
    emerald: 'bg-emerald-100 text-emerald-900 border border-emerald-300',
    rose: 'bg-rose-100 text-rose-900 border border-rose-300',
    amber: 'bg-amber-100 text-amber-900 border border-amber-300',
    obsidian: 'bg-stone-950 text-amber-300 border border-amber-500/40',
  };
  return (
    <div className="card-gold p-3.5 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-bold text-stone-700">{label}</span>
        <div className={`shrink-0 rounded-xl p-2 ${colors[color] || colors.gold}`}>
          <Icon size={15} />
        </div>
      </div>
      <p className="mt-2 truncate text-xl sm:text-2xl font-extrabold text-stone-950">{value}</p>
    </div>
  );
}

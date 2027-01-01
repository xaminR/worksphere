import React, { useEffect, useState } from 'react';
import api from '../api/client';
import { useToastStore } from '../store/useToastStore';

export default function RolesPage() {
  const { addToast } = useToastStore();
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [logs, setLogs] = useState([]);

  const load = async () => {
    const [rRes, lRes] = await Promise.all([api.get('/users/roles/all'), api.get('/users/audit/logs')]);
    setRoles(rRes.data.roles || []);
    setPermissions(rRes.data.permissions || []);
    setLogs(lRes.data.logs || []);
  };

  useEffect(() => { load(); }, []);

  const togglePerm = async (role, permId) => {
    if (role.slug === 'super_admin') return;
    const exists = role.permission_ids.includes(permId);
    const nextIds = exists
      ? role.permission_ids.filter((id) => id !== permId)
      : [...role.permission_ids, permId];
    await api.put(`/users/roles/${role.id}/permissions`, { permission_ids: nextIds });
    addToast(`Updated permissions for ${role.name}`);
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Roles, Permissions & Audit Logs</h1>
        <p className="text-sm text-slate-500">Configure granular role-based access control and review system activity.</p>
      </div>

      <div className="card overflow-hidden p-4">
        <div className="overflow-x-auto">
        <table className="w-full min-w-[600px] text-left text-xs">
          <thead className="border-b bg-slate-50 uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2.5">Permission</th>
              {roles.map((r) => <th key={r.id} className="px-3 py-2.5 text-center">{r.name}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {permissions.map((p) => (
              <tr key={p.id}>
                <td className="px-3 py-2.5">
                  <p className="font-semibold text-slate-800">{p.code}</p>
                  <p className="text-slate-500">{p.description}</p>
                </td>
                {roles.map((r) => (
                  <td key={r.id} className="px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      disabled={r.slug === 'super_admin'}
                      checked={r.permission_ids.includes(p.id)}
                      onChange={() => togglePerm(r, p.id)}
                      className="h-4 w-4 accent-indigo-600 cursor-pointer"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      <div className="card p-5">
        <h2 className="mb-3 text-base font-semibold">System Audit Logs</h2>
        <div className="max-h-72 overflow-y-auto space-y-2 text-xs">
          {logs.map((l) => (
            <div key={l.id} className="flex justify-between rounded-lg border border-slate-100 p-2.5">
              <span><strong>{l.user_name || 'System'}</strong> [{l.module}] — {l.details || l.action}</span>
              <span className="text-slate-400">{l.created_at}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

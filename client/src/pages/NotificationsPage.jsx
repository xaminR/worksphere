import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client';

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const navigate = useNavigate();

  const load = async () => {
    const { data } = await api.get('/notifications');
    setNotifications(data.notifications || []);
  };

  useEffect(() => { load(); }, []);

  const markAll = async () => {
    await api.patch('/notifications/read-all');
    load();
  };

  const openNotif = async (n) => {
    if (!n.is_read) await api.patch(`/notifications/${n.id}/read`);
    if (n.link) navigate(n.link);
    else load();
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notification Center</h1>
          <p className="text-sm text-slate-500">Stay updated on assignments, deadlines, budgets, and messages.</p>
        </div>
        <button onClick={markAll} className="btn-secondary text-xs">
          <CheckCheck size={15} /> Mark All Read
        </button>
      </div>

      <div className="card divide-y divide-slate-100">
        {notifications.map((n) => (
          <button
            key={n.id}
            onClick={() => openNotif(n)}
            className={`flex w-full items-start gap-3 p-4 text-left hover:bg-slate-50 ${!n.is_read ? 'bg-indigo-50/40' : ''}`}
          >
            <div className={`mt-0.5 rounded-lg p-2 ${!n.is_read ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-100 text-slate-500'}`}>
              <Bell size={16} />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                <span className="text-[11px] text-slate-400">{n.created_at}</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
            </div>
          </button>
        ))}
        {!notifications.length && (
          <p className="p-8 text-center text-sm text-slate-500">No notifications yet.</p>
        )}
      </div>
    </div>
  );
}

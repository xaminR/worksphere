import React, { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Target, Kanban, Upload, FolderKanban, CheckSquare,
  CalendarRange, UsersRound, UserCheck, Wallet, Receipt, BarChart3, FileText,
  MessageSquare, Bell, Building2, Shield, Settings, Search, Menu, X,
  ChevronLeft, ChevronRight, LogOut, User as UserIcon, Sparkles
} from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

export default function Layout() {
  const { user, logout, settings } = useAuthStore();
  const { toasts, removeToast } = useToastStore();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);

  const role = user?.role_slug;
  const isAdminOrMgr = role === 'super_admin' || role === 'manager';
  const isClient = role === 'client';

  useEffect(() => {
    const fetchNotifs = async () => {
      try {
        const { data } = await api.get('/notifications');
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
      } catch {
        // ignore
      }
    };
    fetchNotifs();
    const timer = setInterval(fetchNotifs, 20000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get(`/dashboard/search?q=${encodeURIComponent(searchQuery)}`);
        setSearchResults(data);
      } catch {
        setSearchResults(null);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const markNotifRead = async (id, link) => {
    await api.patch(`/notifications/${id}/read`);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
    setNotifOpen(false);
    if (link) navigate(link);
  };

  const navGroups = [
    {
      label: 'OVERVIEW',
      items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, show: true }],
    },
    {
      label: 'CRM',
      items: [
        { to: '/leads', label: 'Leads', icon: Target, show: !isClient },
        { to: '/leads/pipeline', label: 'Sales Pipeline', icon: Kanban, show: !isClient },
        { to: '/leads/import-export', label: 'Lead Import / Export', icon: Upload, show: isAdminOrMgr },
      ],
    },
    {
      label: 'MANAGEMENT',
      items: [
        { to: '/projects', label: isClient ? 'My Projects' : 'Projects', icon: FolderKanban, show: true },
        { to: '/tasks', label: 'Tasks', icon: CheckSquare, show: !isClient },
        { to: '/timeline', label: 'Timeline & Calendar', icon: CalendarRange, show: !isClient },
        { to: '/teams', label: 'Teams', icon: UsersRound, show: !isClient },
        { to: '/employees', label: 'Employees', icon: UserCheck, show: isAdminOrMgr },
      ],
    },
    {
      label: 'FINANCE',
      items: [
        { to: '/finance/budgets', label: 'Budgets', icon: Wallet, show: isAdminOrMgr },
        { to: '/finance/expenses', label: 'Expenses', icon: Receipt, show: isAdminOrMgr },
        { to: '/finance/analytics', label: 'Revenue & Analytics', icon: BarChart3, show: isAdminOrMgr },
        { to: '/finance/invoices', label: 'Invoices & Payments', icon: FileText, show: isAdminOrMgr || (isClient && settings?.client_invoices_enabled) },
      ],
    },
    {
      label: 'COMMUNICATION',
      items: [
        { to: '/chat', label: 'Project Chat', icon: MessageSquare, show: true },
        { to: '/notifications', label: 'Notifications', icon: Bell, show: true },
      ],
    },
    {
      label: 'ADMINISTRATION',
      items: [
        { to: '/clients', label: 'Clients', icon: Building2, show: isAdminOrMgr },
        { to: '/settings/roles', label: 'Roles & Permissions', icon: Shield, show: role === 'super_admin' },
        { to: '/settings', label: 'Settings', icon: Settings, show: true },
      ],
    },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const SidebarContent = () => (
    <div className="flex h-full flex-col bg-obsidian-950 text-stone-200 border-r border-amber-500/20">
      <div className="flex h-16 items-center justify-between border-b border-amber-500/15 px-4">
        {!collapsed && (
          <Link to="/" className="flex items-center gap-2.5 font-bold text-white min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-sm font-extrabold text-obsidian-950 shadow-md shadow-amber-500/20">
              W
            </div>
            <span className="truncate text-base tracking-tight text-amber-50">{settings?.company_name || 'WorkSphere'}</span>
          </Link>
        )}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="hidden rounded-lg p-1.5 text-stone-400 hover:bg-stone-800 hover:text-amber-300 lg:block"
          title="Toggle Sidebar"
        >
          {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>
        <button onClick={() => setMobileOpen(false)} className="rounded-lg p-1.5 text-stone-400 hover:text-amber-300 lg:hidden">
          <X size={20} />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((i) => i.show);
          if (!visibleItems.length) return null;
          return (
            <div key={group.label}>
              {!collapsed && (
                <p className="mb-1.5 px-3 text-[10px] font-bold tracking-widest text-amber-300">
                  {group.label}
                </p>
              )}
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = location.pathname === item.to;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all ${
                        active
                          ? 'bg-gradient-to-r from-amber-500 to-yellow-500 text-obsidian-950 font-semibold shadow-md shadow-amber-500/20'
                          : 'text-stone-300 hover:bg-stone-900 hover:text-amber-200'
                      }`}
                    >
                      <Icon size={18} className="shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {!collapsed && (
        <div className="border-t border-amber-500/15 p-3">
          <div className="rounded-xl bg-gradient-to-r from-amber-500/15 to-yellow-500/10 border border-amber-500/25 px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <Sparkles size={13} /> {user?.role_name}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-stone-300">{user?.email}</p>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex h-screen w-full max-w-full overflow-hidden bg-[#faf8f5]">
      {/* Desktop Sidebar */}
      <aside className={`hidden shrink-0 transition-all duration-200 lg:block ${collapsed ? 'w-16' : 'w-64'}`}>
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-obsidian-950/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-64 max-w-[82vw]">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Navbar */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-stone-200 bg-white/95 backdrop-blur px-3 sm:px-5 lg:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3 max-w-xl">
            <button
              onClick={() => setMobileOpen(true)}
              className="shrink-0 rounded-xl p-2 text-stone-700 hover:bg-amber-50 hover:text-amber-700 lg:hidden"
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>
            <div className="relative min-w-0 flex-1 max-w-md">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search leads, projects, tasks..."
                className="w-full rounded-xl border border-stone-200 bg-stone-50 py-1.5 pl-9 pr-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
              {searchResults && (
                <div className="absolute left-0 right-0 top-full z-40 mt-1.5 rounded-2xl border border-stone-200 bg-white p-2 shadow-xl">
                  {searchResults.projects?.map((p) => (
                    <button
                      key={`p-${p.id}`}
                      onClick={() => { setSearchQuery(''); setSearchResults(null); navigate(`/projects/${p.id}`); }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-amber-50"
                    >
                      <span className="truncate font-medium text-stone-900">{p.name}</span>
                      <span className="shrink-0 text-xs font-semibold text-amber-700">Project</span>
                    </button>
                  ))}
                  {searchResults.leads?.map((l) => (
                    <button
                      key={`l-${l.id}`}
                      onClick={() => { setSearchQuery(''); setSearchResults(null); navigate('/leads'); }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-amber-50"
                    >
                      <span className="truncate font-medium text-stone-900">{l.name} ({l.company_name || 'Lead'})</span>
                      <span className="shrink-0 text-xs font-semibold text-emerald-700">Lead</span>
                    </button>
                  ))}
                  {searchResults.tasks?.map((t) => (
                    <button
                      key={`t-${t.id}`}
                      onClick={() => { setSearchQuery(''); setSearchResults(null); navigate(`/projects/${t.project_id}`); }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-amber-50"
                    >
                      <span className="truncate font-medium text-stone-900">{t.title}</span>
                      <span className="shrink-0 text-xs font-semibold text-stone-600">Task</span>
                    </button>
                  ))}
                  {!searchResults.projects?.length && !searchResults.leads?.length && !searchResults.tasks?.length && (
                    <p className="px-3 py-2 text-xs text-stone-500">No matching records</p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {/* Notifications Dropdown */}
            <div className="relative">
              <button
                onClick={() => { setNotifOpen(!notifOpen); setProfileOpen(false); }}
                className="relative rounded-xl p-2 text-stone-700 hover:bg-amber-50 hover:text-amber-700"
                aria-label="Notifications"
              >
                <Bell size={20} />
                {unreadCount > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-obsidian-950 border border-amber-400 text-[10px] font-bold text-amber-300">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="fixed sm:absolute right-2 sm:right-0 top-16 sm:top-full z-40 mt-1 sm:mt-2 w-[calc(100vw-1rem)] sm:w-80 rounded-2xl border border-stone-200 bg-white shadow-xl">
                  <div className="flex items-center justify-between border-b border-stone-100 px-4 py-2.5">
                    <span className="text-sm font-bold text-stone-900">Notifications</span>
                    <Link to="/notifications" onClick={() => setNotifOpen(false)} className="text-xs font-semibold text-amber-700 hover:underline">
                      View all
                    </Link>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-stone-100">
                    {notifications.slice(0, 6).map((n) => (
                      <button
                        key={n.id}
                        onClick={() => markNotifRead(n.id, n.link)}
                        className={`w-full px-4 py-2.5 text-left hover:bg-amber-50/50 ${!n.is_read ? 'bg-amber-50/70' : ''}`}
                      >
                        <p className="text-xs font-semibold text-stone-900">{n.title}</p>
                        <p className="text-xs text-stone-600 line-clamp-2">{n.message}</p>
                      </button>
                    ))}
                    {!notifications.length && (
                      <p className="p-4 text-center text-xs text-stone-500">No notifications</p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                onClick={() => { setProfileOpen(!profileOpen); setNotifOpen(false); }}
                className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-amber-50"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-xs font-bold text-obsidian-950">
                  {user?.name?.charAt(0)?.toUpperCase() || 'U'}
                </div>
                <div className="hidden text-left sm:block">
                  <p className="text-xs font-semibold text-stone-900">{user?.name}</p>
                  <p className="text-[11px] font-semibold text-amber-800">{user?.role_name}</p>
                </div>
              </button>
              {profileOpen && (
                <div className="absolute right-0 z-40 mt-2 w-48 rounded-2xl border border-stone-200 bg-white py-1.5 shadow-xl">
                  <Link
                    to="/settings"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 px-4 py-2 text-sm text-stone-700 hover:bg-amber-50"
                  >
                    <UserIcon size={15} /> Profile & Settings
                  </Link>
                  <button
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-rose-600 hover:bg-rose-50"
                  >
                    <LogOut size={15} /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-5 lg:p-6">
          <div className="mx-auto w-full max-w-[1600px] min-w-0">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-[calc(100vw-2rem)]">
        {toasts.map((t) => (
          <div
            key={t.id}
            onClick={() => removeToast(t.id)}
            className={`cursor-pointer rounded-xl px-4 py-2.5 text-sm font-medium text-white shadow-lg ${
              t.type === 'error' ? 'bg-rose-600' : 'bg-obsidian-950 border border-amber-500/40 text-amber-100'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}

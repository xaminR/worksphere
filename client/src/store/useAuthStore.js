import { create } from 'zustand';
import api from '../api/client';

export const useAuthStore = create((set, get) => ({
  user: null,
  loading: true,
  settings: { company_name: 'WorkSphere Agency', currency_symbol: '$', currency_code: 'USD' },

  init: async () => {
    const token = localStorage.getItem('ws_access_token');
    if (!token) {
      set({ user: null, loading: false });
      return;
    }
    try {
      const [meRes, setRes] = await Promise.all([
        api.get('/auth/me'),
        api.get('/users/settings/company').catch(() => ({ data: { settings: null } })),
      ]);
      set({
        user: meRes.data.user,
        settings: setRes.data.settings || get().settings,
        loading: false,
      });
    } catch {
      localStorage.removeItem('ws_access_token');
      localStorage.removeItem('ws_refresh_token');
      set({ user: null, loading: false });
    }
  },

  login: async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem('ws_access_token', data.accessToken);
    localStorage.setItem('ws_refresh_token', data.refreshToken);
    set({ user: data.user });
    return data.user;
  },

  logout: async () => {
    const refreshToken = localStorage.getItem('ws_refresh_token');
    try {
      await api.post('/auth/logout', { refreshToken });
    } catch {
      // ignore
    }
    localStorage.removeItem('ws_access_token');
    localStorage.removeItem('ws_refresh_token');
    set({ user: null });
  },

  setUser: (user) => set({ user }),
  setSettings: (settings) => set({ settings }),
  hasPermission: (code) => {
    const u = get().user;
    if (!u) return false;
    if (u.role_slug === 'super_admin') return true;
    return u.permissions?.includes(code);
  },
}));

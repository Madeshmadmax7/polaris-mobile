import axios from 'axios';
import * as SecureStore from 'expo-secure-store';

// ── Config ─────────────────────────────────────────────────
// Change this to your server IP when testing on a real device
// export const API_BASE = 'http://10.0.2.2:8000/api'; // Android emulator → localhost
export const API_BASE = 'http://10.254.242.105:8000/api'; // Your PC's LAN IP — phone on same Wi-Fi

const TOKEN_KEY = 'polaris_token';

// ── Axios instance ──────────────────────────────────────────
const api = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

// Attach JWT from secure store to every request
api.interceptors.request.use(async (config) => {
  const token = await SecureStore.getItemAsync(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// ── Token helpers ───────────────────────────────────────────
export const tokenStorage = {
  get: () => SecureStore.getItemAsync(TOKEN_KEY),
  set: (val: string) => SecureStore.setItemAsync(TOKEN_KEY, val),
  clear: () => SecureStore.deleteItemAsync(TOKEN_KEY),
};

// ── Auth ────────────────────────────────────────────────────
export const auth = {
  login: async (email: string, password: string) => {
    // Backend expects JSON body at /auth/login (not OAuth2 form at /auth/token)
    const { data } = await api.post('/auth/login', { email, password });
    return data; // { access_token, user }
  },

  register: async (payload: {
    email: string;
    username: string;
    password: string;
    role?: string;
  }) => {
    const { data } = await api.post('/auth/register', payload);
    return data;
  },

  me: async () => {
    const { data } = await api.get('/auth/me');
    return data;
  },
};

// ── Productivity ────────────────────────────────────────────
export const productivity = {
  getToday: async () => {
    const { data } = await api.get('/productivity/today');
    return data;
  },

  getTrend: async (days: number = 14) => {
    const { data } = await api.get(`/productivity/trend?days=${days}`);
    return data;
  },

  getDashboardStats: async (params?: { start?: string; end?: string }) => {
    const { data } = await api.get('/productivity/dashboard-stats', { params });
    return data;
  },

  getStreak: async () => {
    const { data } = await api.get('/productivity/streak');
    return data;
  },

  getWeeklyReport: async () => {
    const { data } = await api.get('/productivity/weekly-report');
    return data;
  },

  getLearningVelocity: async (days: number = 30) => {
    const { data } = await api.get(`/productivity/learning-velocity?days=${days}`);
    return data;
  },

  getTopicHeatmap: async () => {
    const { data } = await api.get('/productivity/topic-heatmap');
    return data;
  },

  startFocusSession: async (durationMinutes: number, presetLabel: string) => {
    const { data } = await api.post('/productivity/focus-session/start', {
      duration_minutes: durationMinutes,
      preset_label: presetLabel,
    });
    return data;
  },

  stopFocusSession: async () => {
    const { data } = await api.post('/productivity/focus-session/stop');
    return data;
  },
};

// ── Gamification ────────────────────────────────────────────
export const gamification = {
  getProfile: async () => {
    const { data } = await api.get('/gamification/profile');
    return data;
  },
};

// ── Activity Tracking & Shield Sync ─────────────────────────
export interface TrackingLogPayload {
  domain: string;
  duration_seconds: number;
  tab_switches?: number;
  scroll_depth?: number;
  is_active?: boolean;
  page_title?: string;
  timestamp?: string;
  yt_classification?: 'productive' | 'neutral' | 'distracting';
}

export const tracking = {
  logSingle: async (entry: TrackingLogPayload) => {
    const { data } = await api.post('/tracking/log', entry);
    return data;
  },

  logBatch: async (logs: TrackingLogPayload[]) => {
    const { data } = await api.post('/tracking/batch', { logs });
    return data as { ingested: number; total: number };
  },

  getLogs: async (limit = 50) => {
    const { data } = await api.get('/tracking/logs', { params: { limit } });
    return data;
  },

  setCategory: async (
    domain_pattern: string,
    category: 'productive' | 'neutral' | 'distracting'
  ) => {
    const { data } = await api.post('/tracking/categories', {
      domain_pattern,
      category,
    });
    return data;
  },

  getBlockedApps: async () => {
    const { data } = await api.get('/tracking/blocked-apps');
    return data as { blocked_apps: string[]; focus_mode_active: boolean };
  },
};

export default api;

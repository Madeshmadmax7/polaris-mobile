import axios from 'axios';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import PolarisUsage from '../../modules/polaris-usage/src';

// ── Dynamic Backend Config (Zero Hardcoded IPs) ────────────
const BACKEND_URL_KEY = 'polaris_backend_url';
const TOKEN_KEY = 'polaris_token';
const FALLBACK_API_BASE = 'http://127.0.0.1:8000/api'; // Works over USB `adb reverse tcp:8000 tcp:8000`

export type BackendUrlSource = 'saved' | 'env' | 'expo' | 'discovered' | 'default';

type ApiBaseListener = (url: string, source: BackendUrlSource) => void;
const listeners = new Set<ApiBaseListener>();

/**
 * Normalizes flexible user inputs (bare IP, IP:port, tunnel domain, full URL)
 * into a canonical `<scheme>://<host>[:port]/api` endpoint.
 */
export function normalizeBackendUrl(rawInput: string): string {
  const trimmed = rawInput.trim().replace(/\/+$/, '');
  if (!trimmed) return '';

  const hasScheme = /^https?:\/\//i.test(trimmed);
  const isLocalHostOrIp =
    /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(trimmed) ||
    /^(localhost|10\.0\.2\.2)(:\d+)?(\/.*)?$/i.test(trimmed) ||
    /\.local(:\d+)?(\/.*)?$/i.test(trimmed) ||
    /^[^/]+:\d+(\/.*)?$/.test(trimmed);

  const withScheme = hasScheme
    ? trimmed
    : `${isLocalHostOrIp ? 'http://' : 'https://'}${trimmed}`;

  const match = withScheme.match(/^(https?:\/\/)([^/]+)(.*)$/i);
  if (!match) return withScheme;

  const scheme = match[1].toLowerCase();
  let hostPort = match[2];
  let path = (match[3] || '').replace(/\/+$/, '');

  // If HTTP local IP / localhost has no explicit port, default to FastAPI port 8000
  const hostIsDirectIpOrLocal =
    /^\d{1,3}(\.\d{1,3}){3}$/.test(hostPort) ||
    /^(localhost|10\.0\.2\.2)$/i.test(hostPort) ||
    /\.local$/i.test(hostPort);
  if (scheme === 'http://' && !hostPort.includes(':') && hostIsDirectIpOrLocal) {
    hostPort = `${hostPort}:8000`;
  }

  if (!path || path === '/') {
    path = '/api';
  } else if (!path.endsWith('/api')) {
    path = `${path}/api`;
  }

  return `${scheme}${hostPort}${path}`;
}

export function getBackendOrigin(apiUrl: string): string {
  return apiUrl.replace(/\/api\/?$/, '');
}

/**
 * When running under Expo Go / Dev Client, extracts the Metro server's LAN IP
 * automatically so the backend follows laptop IP changes without config edits.
 */
export function getExpoDevServerHost(): string | null {
  const c = Constants as any;
  const hostUri: string | undefined =
    Constants.expoConfig?.hostUri ??
    c?.manifest2?.extra?.expoGo?.debuggerHost ??
    c?.expoGoConfig?.debuggerHost ??
    c?.manifest?.debuggerHost;

  if (!hostUri || typeof hostUri !== 'string') return null;
  const host = hostUri.split(':')[0]?.trim();
  if (!host) return null;

  // Tunnel URLs (exp.direct / ngrok / expo.dev) only proxy Metro, not FastAPI :8000
  const isDirectLanOrLocal =
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host === 'localhost' || host === '10.0.2.2';
  return isDirectLanOrLocal ? host : null;
}

function resolveDefaultBackendUrl(): { url: string; source: BackendUrlSource } {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envUrl) {
    const normalized = normalizeBackendUrl(envUrl);
    if (normalized) return { url: normalized, source: 'env' };
  }

  const expoHost = getExpoDevServerHost();
  if (expoHost) {
    return { url: `http://${expoHost}:8000/api`, source: 'expo' };
  }

  return { url: FALLBACK_API_BASE, source: 'default' };
}

export let API_BASE = resolveDefaultBackendUrl().url;
let currentSource: BackendUrlSource = resolveDefaultBackendUrl().source;
let initPromise: Promise<void> | null = null;

function notifyListeners() {
  listeners.forEach((cb) => cb(API_BASE, currentSource));
}

export function subscribeApiBase(listener: ApiBaseListener): () => void {
  listeners.add(listener);
  listener(API_BASE, currentSource);
  return () => listeners.delete(listener);
}

export function getCurrentApiBase(): { url: string; source: BackendUrlSource } {
  return { url: API_BASE, source: currentSource };
}

export async function ensureApiInitialized(): Promise<{ url: string; source: BackendUrlSource }> {
  if (!initPromise) {
    initPromise = (async () => {
      const stored = await SecureStore.getItemAsync(BACKEND_URL_KEY);
      if (stored && stored.trim()) {
        API_BASE = normalizeBackendUrl(stored);
        currentSource = 'saved';
      } else {
        const resolved = resolveDefaultBackendUrl();
        API_BASE = resolved.url;
        currentSource = resolved.source;
      }
      api.defaults.baseURL = API_BASE;
      notifyListeners();
    })();
  }
  await initPromise;
  return { url: API_BASE, source: currentSource };
}

export async function getStoredBackendUrl(): Promise<string> {
  const { url } = await ensureApiInitialized();
  return url;
}

export async function setStoredBackendUrl(
  rawUrl: string,
  source: BackendUrlSource = 'saved'
): Promise<string> {
  const normalized = normalizeBackendUrl(rawUrl);
  if (!normalized) {
    throw new Error('Please enter a valid server IP or URL.');
  }
  await ensureApiInitialized();
  await SecureStore.setItemAsync(BACKEND_URL_KEY, normalized);
  API_BASE = normalized;
  currentSource = source;
  api.defaults.baseURL = normalized;
  notifyListeners();
  return normalized;
}

export async function resetStoredBackendUrl(): Promise<{ url: string; source: BackendUrlSource }> {
  await SecureStore.deleteItemAsync(BACKEND_URL_KEY);
  const resolved = resolveDefaultBackendUrl();
  API_BASE = resolved.url;
  currentSource = resolved.source;
  api.defaults.baseURL = API_BASE;
  initPromise = Promise.resolve();
  notifyListeners();
  return resolved;
}

export interface ConnectionTestResult {
  ok: boolean;
  url: string;
  latencyMs: number;
  error?: string;
}

export async function testBackendConnection(rawUrl?: string): Promise<ConnectionTestResult> {
  const targetApiUrl = rawUrl ? normalizeBackendUrl(rawUrl) : (await ensureApiInitialized()).url;
  if (!targetApiUrl) {
    return { ok: false, url: '', latencyMs: 0, error: 'Empty server URL.' };
  }
  const origin = getBackendOrigin(targetApiUrl);
  const start = Date.now();
  try {
    const res = await axios.get(`${origin}/health`, {
      timeout: 4000,
      headers: targetApiUrl.includes('ngrok') ? { 'ngrok-skip-browser-warning': 'true' } : undefined,
    });
    const latencyMs = Date.now() - start;
    if (res.status === 200) {
      return { ok: true, url: targetApiUrl, latencyMs };
    }
    return {
      ok: false,
      url: targetApiUrl,
      latencyMs,
      error: `Unexpected status ${res.status}`,
    };
  } catch (err: any) {
    const latencyMs = Date.now() - start;
    if (err?.response) {
      return {
        ok: false,
        url: targetApiUrl,
        latencyMs,
        error: `HTTP ${err.response.status} from server`,
      };
    }
    const msg = String(err?.message || '');
    const timedOut = err?.code === 'ECONNABORTED' || msg.toLowerCase().includes('timeout');
    return {
      ok: false,
      url: targetApiUrl,
      latencyMs,
      error: timedOut
        ? 'Timed out — check Windows Firewall / Private Wi-Fi & backend --host 0.0.0.0'
        : msg || 'Network unreachable',
    };
  }
}

/**
 * Attempts zero-config discovery of a running LifeOS backend:
 * 1) Current Expo Metro host LAN IP (if running in Dev Client / Expo Go)
 * 2) Native Android Wi-Fi / Hotspot subnet scan via PolarisUsage (if built into APK)
 * 3) USB `adb reverse` (127.0.0.1:8000) and Android Emulator (10.0.2.2:8000)
 */
export async function discoverBackendServerUrl(): Promise<string | null> {
  const expoHost = getExpoDevServerHost();
  if (expoHost) {
    const expoCheck = await testBackendConnection(`http://${expoHost}:8000/api`);
    if (expoCheck.ok) return expoCheck.url;
  }

  if (PolarisUsage?.discoverBackendServer) {
    try {
      const nativeFound = await PolarisUsage.discoverBackendServer(8000);
      if (nativeFound) return normalizeBackendUrl(nativeFound);
    } catch {
      // Ignore and continue to direct loopback checks
    }
  }

  for (const fallback of ['http://127.0.0.1:8000/api', 'http://10.0.2.2:8000/api']) {
    const check = await testBackendConnection(fallback);
    if (check.ok) return check.url;
  }

  return null;
}

// ── Axios instance ──────────────────────────────────────────
const api = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

// Ensure saved/resolved backend URL & JWT are always applied before any request executes
api.interceptors.request.use(async (config) => {
  await ensureApiInitialized();
  config.baseURL = API_BASE;
  if (API_BASE.includes('ngrok')) {
    config.headers['ngrok-skip-browser-warning'] = 'true';
  }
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

  me: async (timeoutMs?: number) => {
    const { data } = await api.get('/auth/me', timeoutMs ? { timeout: timeoutMs } : undefined);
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

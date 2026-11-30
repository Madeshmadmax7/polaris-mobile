import AsyncStorage from '@react-native-async-storage/async-storage';
import PolarisUsage, { isPolarisUsageAvailable } from '../../modules/polaris-usage/src';
import { tracking, TrackingLogPayload } from '../api';
import { classifyMobileApp, getAppOverrides } from './appClassifier';

const TRACKING_ENABLED_KEY = 'polaris_tracking_enabled_v1';
const TRACKING_STARTED_MS_KEY = 'polaris_tracking_started_ms_v1';
const LAST_SYNC_KEY = 'polaris_usage_last_sync_ms_v1';
const LAST_SYNC_META_KEY = 'polaris_usage_last_sync_meta_v1';

export interface TrackingState {
  enabled: boolean;
  startedAtMs: number | null;
}

export interface SyncMeta {
  syncedAt: string;
  ingested: number;
  totalSeconds: number;
  appsCount: number;
}

export interface SyncResult {
  status: 'synced' | 'no_data' | 'no_permission' | 'expo_go' | 'disabled' | 'skipped' | 'error';
  ingested: number;
  totalSeconds: number;
  appsCount: number;
  message?: string;
}

export async function getTrackingState(): Promise<TrackingState> {
  try {
    const [enabledRaw, startedRaw] = await Promise.all([
      AsyncStorage.getItem(TRACKING_ENABLED_KEY),
      AsyncStorage.getItem(TRACKING_STARTED_MS_KEY),
    ]);
    const enabled = enabledRaw === 'true';
    const parsedStart = startedRaw ? Number(startedRaw) : NaN;
    return {
      enabled,
      startedAtMs: enabled && !Number.isNaN(parsedStart) && parsedStart > 0 ? parsedStart : null,
    };
  } catch {
    return { enabled: false, startedAtMs: null };
  }
}

export async function enableMobileTracking(): Promise<TrackingState> {
  const nowMs = Date.now();
  await Promise.all([
    AsyncStorage.setItem(TRACKING_ENABLED_KEY, 'true'),
    AsyncStorage.setItem(TRACKING_STARTED_MS_KEY, String(nowMs)),
    // Anchor sync timestamp to NOW so earlier whole-day activity is NEVER pulled retroactively
    AsyncStorage.setItem(LAST_SYNC_KEY, String(nowMs)),
  ]);
  return { enabled: true, startedAtMs: nowMs };
}

export async function disableMobileTracking(): Promise<{
  state: TrackingState;
  finalSync: SyncResult;
}> {
  const current = await getTrackingState();
  let finalSync: SyncResult = {
    status: 'disabled',
    ingested: 0,
    totalSeconds: 0,
    appsCount: 0,
    message: 'Tracking stopped.',
  };

  if (current.enabled) {
    finalSync = await syncMobileUsage({ forceSyncActiveWindow: true });
  }

  await Promise.all([
    AsyncStorage.setItem(TRACKING_ENABLED_KEY, 'false'),
    AsyncStorage.removeItem(TRACKING_STARTED_MS_KEY),
    AsyncStorage.removeItem(LAST_SYNC_KEY),
  ]);

  return {
    state: { enabled: false, startedAtMs: null },
    finalSync,
  };
}

export async function getLastSyncMeta(): Promise<SyncMeta | null> {
  try {
    const raw = await AsyncStorage.getItem(LAST_SYNC_META_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Syncs Android UsageStats ONLY while user tracking toggle is ON, starting strictly
 * from when they enabled tracking (or last sync checkpoint) — never all day by default.
 */
export async function syncMobileUsage(options?: {
  forceSyncActiveWindow?: boolean;
}): Promise<SyncResult> {
  if (!isPolarisUsageAvailable || !PolarisUsage) {
    return {
      status: 'expo_go',
      ingested: 0,
      totalSeconds: 0,
      appsCount: 0,
      message: 'Expo Go does not include the native UsageStats bridge.',
    };
  }

  try {
    const trackingState = await getTrackingState();
    if (!trackingState.enabled) {
      return {
        status: 'disabled',
        ingested: 0,
        totalSeconds: 0,
        appsCount: 0,
        message: 'Tracking is turned off. Turn on tracking to log app usage.',
      };
    }

    const hasPerm = await PolarisUsage.hasUsagePermission();
    if (!hasPerm) {
      return {
        status: 'no_permission',
        ingested: 0,
        totalSeconds: 0,
        appsCount: 0,
        message: 'Usage Access permission not granted.',
      };
    }

    const nowMs = Date.now();
    const savedSync = await AsyncStorage.getItem(LAST_SYNC_KEY);
    const parsedSync = savedSync ? Number(savedSync) : NaN;
    const baseStart = !Number.isNaN(parsedSync) && parsedSync > 0
      ? parsedSync
      : (trackingState.startedAtMs ?? nowMs);

    const startMs = Math.max(baseStart, nowMs - 24 * 60 * 60 * 1000);

    // Avoid redundant calls within 10s unless user tapped Sync or toggled OFF
    if (!options?.forceSyncActiveWindow && nowMs - startMs < 10_000) {
      return {
        status: 'skipped',
        ingested: 0,
        totalSeconds: 0,
        appsCount: 0,
        message: 'Synced just now.',
      };
    }

    const summary = await PolarisUsage.getUsageEventsSummary(startMs, nowMs);
    if (!summary || summary.length === 0) {
      await AsyncStorage.setItem(LAST_SYNC_KEY, String(nowMs));
      return {
        status: 'no_data',
        ingested: 0,
        totalSeconds: 0,
        appsCount: 0,
        message: 'No app activity recorded in this tracking window yet.',
      };
    }

    const overrides = await getAppOverrides();
    const nowIso = new Date(nowMs).toISOString();

    const payloads: TrackingLogPayload[] = summary.map((item) => {
      const cat = classifyMobileApp(
        item.packageName,
        item.appName,
        item.androidCategory,
        overrides
      );
      return {
        domain: `mobile://${item.appName}`,
        duration_seconds: Math.max(1, Math.round(item.totalSeconds)),
        tab_switches: item.launchCount || 1,
        scroll_depth: 0,
        is_active: true,
        page_title: `${item.packageName} (${item.androidCategory})`,
        timestamp: nowIso,
        yt_classification: cat,
      };
    });

    const res = await tracking.logBatch(payloads);
    const totalSeconds = payloads.reduce((acc, p) => acc + p.duration_seconds, 0);

    await AsyncStorage.setItem(LAST_SYNC_KEY, String(nowMs));
    const meta: SyncMeta = {
      syncedAt: nowIso,
      ingested: res.ingested,
      totalSeconds,
      appsCount: payloads.length,
    };
    await AsyncStorage.setItem(LAST_SYNC_META_KEY, JSON.stringify(meta));

    return {
      status: 'synced',
      ingested: res.ingested,
      totalSeconds,
      appsCount: payloads.length,
    };
  } catch (e: any) {
    return {
      status: 'error',
      ingested: 0,
      totalSeconds: 0,
      appsCount: 0,
      message: e?.message || 'Failed to sync phone usage.',
    };
  }
}

/**
 * Logs Focus session progress and away/app-switch distractions (works in both Expo Go & Dev Build).
 */
export async function logFocusSessionActivity(params: {
  durationSeconds: number;
  presetLabel: string;
  awaySeconds?: number;
  appSwitches?: number;
}): Promise<boolean> {
  const { durationSeconds, presetLabel, awaySeconds = 0, appSwitches = 0 } = params;
  const logs: TrackingLogPayload[] = [];
  const nowIso = new Date().toISOString();

  if (durationSeconds >= 10) {
    logs.push({
      domain: 'mobile://Focus Session',
      duration_seconds: Math.round(durationSeconds),
      tab_switches: appSwitches,
      scroll_depth: 1,
      is_active: true,
      page_title: `${presetLabel} Focus Timer`,
      timestamp: nowIso,
      yt_classification: 'productive',
    });
  }

  if (awaySeconds >= 5) {
    logs.push({
      domain: 'mobile://Phone Switch',
      duration_seconds: Math.round(awaySeconds),
      tab_switches: Math.max(1, appSwitches),
      scroll_depth: 0,
      is_active: false,
      page_title: 'Left Polaris during Focus Session',
      timestamp: nowIso,
      yt_classification: 'distracting',
    });
  }

  if (logs.length === 0) return false;
  try {
    await tracking.logBatch(logs);
    return true;
  } catch {
    return false;
  }
}

/**
 * Logs a manual mobile entry (e.g., Study / Reading / Gaming) directly to backend.
 */
export async function logQuickMobileEntry(
  appName: string,
  durationMinutes: number,
  category: 'productive' | 'neutral' | 'distracting'
): Promise<boolean> {
  try {
    await tracking.logBatch([
      {
        domain: `mobile://${appName}`,
        duration_seconds: Math.max(60, Math.round(durationMinutes * 60)),
        tab_switches: 1,
        scroll_depth: 1,
        is_active: true,
        page_title: `Quick Log (${category})`,
        timestamp: new Date().toISOString(),
        yt_classification: category,
      },
    ]);
    return true;
  } catch {
    return false;
  }
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import PolarisUsage, { isPolarisUsageAvailable } from '../../modules/polaris-usage/src';
import { tracking, TrackingLogPayload } from '../api';
import { classifyMobileApp, getAppOverrides } from './appClassifier';

const LAST_SYNC_KEY = 'polaris_usage_last_sync_ms_v1';
const LAST_SYNC_META_KEY = 'polaris_usage_last_sync_meta_v1';

export interface SyncMeta {
  syncedAt: string;
  ingested: number;
  totalSeconds: number;
  appsCount: number;
}

export interface SyncResult {
  status: 'synced' | 'no_data' | 'no_permission' | 'expo_go' | 'skipped' | 'error';
  ingested: number;
  totalSeconds: number;
  appsCount: number;
  message?: string;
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
 * Syncs Android UsageStats deltas to /api/tracking/batch without double counting.
 */
export async function syncMobileUsage(options?: {
  forceToday?: boolean;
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
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    let startMs = startOfToday.getTime();
    if (!options?.forceToday) {
      const savedSync = await AsyncStorage.getItem(LAST_SYNC_KEY);
      if (savedSync) {
        const parsed = Number(savedSync);
        if (!Number.isNaN(parsed) && parsed > 0) {
          startMs = Math.max(parsed, nowMs - 24 * 60 * 60 * 1000);
        }
      }
    }

    // Avoid redundant calls within 10 seconds unless explicitly forced
    if (!options?.forceToday && nowMs - startMs < 10_000) {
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
        message: 'No new app activity since last sync.',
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

import { requireOptionalNativeModule } from 'expo-modules-core';

export interface InstalledAppInfo {
  packageName: string;
  appName: string;
  androidCategory: 'game' | 'social' | 'video' | 'audio' | 'image' | 'news' | 'maps' | 'productivity' | 'other';
}

export interface AppUsageSummary {
  packageName: string;
  appName: string;
  androidCategory: InstalledAppInfo['androidCategory'];
  totalSeconds: number;
  launchCount: number;
}

export interface FocusShieldStatus {
  active: boolean;
  remainingSeconds: number;
  blockedCount: number;
  blockedPackages: string[];
  blockedAttempts: number;
}

interface PolarisUsageNativeModule {
  hasUsagePermission(): Promise<boolean>;
  requestUsagePermission(): Promise<boolean>;
  hasOverlayPermission(): Promise<boolean>;
  requestOverlayPermission(): Promise<boolean>;
  getInstalledApps(): Promise<InstalledAppInfo[]>;
  getUsageEventsSummary(startTimeMs: number, endTimeMs: number): Promise<AppUsageSummary[]>;
  getForegroundApp(): Promise<InstalledAppInfo | null>;
  startFocusShield(blockedPackages: string[], durationMinutes: number, presetLabel: string): Promise<boolean>;
  stopFocusShield(): Promise<boolean>;
  getFocusShieldStatus(): Promise<FocusShieldStatus>;
}

const nativeModule = requireOptionalNativeModule<PolarisUsageNativeModule>('PolarisUsage');

export const isPolarisUsageAvailable = nativeModule !== null;

export default nativeModule;

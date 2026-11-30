import AsyncStorage from '@react-native-async-storage/async-storage';
import { InstalledAppInfo } from '../../modules/polaris-usage/src';

export type AppCategory = 'productive' | 'neutral' | 'distracting';

const OVERRIDES_KEY = 'polaris_mobile_app_overrides_v1';
const BLOCKED_PACKAGES_KEY = 'polaris_mobile_blocked_packages_v1';
const FOCUS_ALLOWED_PACKAGES_KEY = 'polaris_mobile_focus_allowed_packages_v1';

const PRODUCTIVE_KEYWORDS = [
  'duolingo', 'khanacademy', 'coursera', 'udemy', 'edx', 'anki', 'quizlet',
  'sololearn', 'mimo', 'brilliant', 'photomath', 'wolfram', 'github', 'gitlab',
  'termux', 'acode', 'spck', 'replit', 'leetcode', 'geeksforgeeks', 'codechef',
  'notion', 'obsidian', 'todoist', 'ticktick', 'evernote', 'onenote',
  'docs', 'sheets', 'slides', 'office', 'word', 'excel', 'powerpoint',
  'acrobat', 'kindle', 'pocket', 'medium', 'slack', 'teams', 'zoom',
  'classroom', 'chatgpt', 'openai', 'claude', 'perplexity', 'gemini',
  'calendar', 'keep', 'forest', 'focus', 'study',
];

const DISTRACTING_KEYWORDS = [
  // Social & short-form video
  'instagram', 'facebook', 'katana', 'tiktok', 'musically', 'snapchat',
  'twitter', 'reddit', 'threads', 'barcelona', 'pinterest', 'tinder',
  'bumble', 'sharechat', 'moj', 'josh', 'youtube', 'twitch', 'discord',
  // Streaming
  'netflix', 'primevideo', 'hotstar', 'disney', 'jiocinema', 'sonyliv',
  'zee5', 'mxplayer', 'spotify',
  // Games
  'pubg', 'bgmi', 'imobile', 'freefire', 'dts.', 'codm', 'callofduty',
  'roblox', 'supercell', 'clash', 'brawlstars', 'minecraft', 'mojang',
  'hoyoverse', 'mihoyo', 'genshin', 'valorant', 'garena', 'gameloft',
  'candycrush', 'subwaysurf', 'amongus', 'innersloth', 'ludo', 'dream11',
];

const ESSENTIAL_PACKAGE_PATTERNS: RegExp[] = [
  /whatsapp/i,
  /microsoft\.teams/i,
  /dialer/i,
  /incallui/i,
  /telecom/i,
  /\.phone$/i,
  /\.contacts/i,
  /\.camera/i,
  /googlecamera/i,
  /opencamera/i,
  /apps\.messaging/i,
  /android\.messaging/i,
  /android\.mms/i,
  /deskclock/i,
  /clockpackage/i,
  /calculator/i,
];

const ESSENTIAL_NAME_PATTERNS: RegExp[] = [
  /\bwhatsapp\b/i,
  /\bteams\b/i,
  /\bphone\b/i,
  /\bdialer\b/i,
  /\bcamera\b/i,
  /\bcontacts?\b/i,
  /\bmessages?\b/i,
  /\bclock\b/i,
  /\bcalculator\b/i,
];

export function isDefaultEssentialApp(packageName: string, appName: string): boolean {
  if (ESSENTIAL_PACKAGE_PATTERNS.some((rx) => rx.test(packageName))) return true;
  if (ESSENTIAL_NAME_PATTERNS.some((rx) => rx.test(appName))) return true;
  return false;
}

export function classifyMobileApp(
  packageName: string,
  appName: string,
  androidCategory: InstalledAppInfo['androidCategory'] = 'other',
  overrides: Record<string, AppCategory> = {}
): AppCategory {
  if (overrides[packageName]) {
    return overrides[packageName];
  }

  const hay = `${packageName} ${appName}`.toLowerCase();

  if (PRODUCTIVE_KEYWORDS.some((kw) => hay.includes(kw))) {
    return 'productive';
  }

  if (
    androidCategory === 'game' ||
    androidCategory === 'social' ||
    androidCategory === 'video' ||
    DISTRACTING_KEYWORDS.some((kw) => hay.includes(kw))
  ) {
    return 'distracting';
  }

  if (androidCategory === 'productivity') {
    return 'productive';
  }

  return 'neutral';
}

export async function getAppOverrides(): Promise<Record<string, AppCategory>> {
  try {
    const raw = await AsyncStorage.getItem(OVERRIDES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function saveAppOverride(
  packageName: string,
  category: AppCategory
): Promise<Record<string, AppCategory>> {
  const current = await getAppOverrides();
  const next = { ...current, [packageName]: category };
  await AsyncStorage.setItem(OVERRIDES_KEY, JSON.stringify(next));
  return next;
}

// ── Strict Focus Allowlist (accessible apps during Focus Mode) ──

export async function getFocusAllowedPackages(): Promise<string[] | null> {
  try {
    const raw = await AsyncStorage.getItem(FOCUS_ALLOWED_PACKAGES_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function saveFocusAllowedPackages(packages: string[]): Promise<void> {
  await AsyncStorage.setItem(FOCUS_ALLOWED_PACKAGES_KEY, JSON.stringify(packages));
}

export async function resolveEffectiveFocusAllowedPackages(
  installedApps: InstalledAppInfo[]
): Promise<string[]> {
  const saved = await getFocusAllowedPackages();
  if (saved !== null) return saved;

  const defaults = installedApps
    .filter((app) => isDefaultEssentialApp(app.packageName, app.appName))
    .map((app) => app.packageName);

  await saveFocusAllowedPackages(defaults);
  return defaults;
}

export async function resetFocusAllowedPackagesToDefaults(
  installedApps: InstalledAppInfo[]
): Promise<string[]> {
  const defaults = installedApps
    .filter((app) => isDefaultEssentialApp(app.packageName, app.appName))
    .map((app) => app.packageName);
  await saveFocusAllowedPackages(defaults);
  return defaults;
}

// Kept for backward compatibility if referenced anywhere
export async function getBlockedPackages(): Promise<string[] | null> {
  try {
    const raw = await AsyncStorage.getItem(BLOCKED_PACKAGES_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function saveBlockedPackages(packages: string[]): Promise<void> {
  await AsyncStorage.setItem(BLOCKED_PACKAGES_KEY, JSON.stringify(packages));
}

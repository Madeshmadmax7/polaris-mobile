/**
 * ActivityScreen — On-Demand Phone Tracking Switch + Cross-Platform Activity Analytics
 * - Explicit ON/OFF Tracking Toggle (default OFF — does NOT track all day automatically)
 * - Clean Lucide vector icons (zero text emojis)
 * - Properly bounded table & header rows with zero text overlapping
 */
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  AppState,
  Alert,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import {
  Smartphone,
  Globe,
  Monitor,
  ClipboardList,
  RefreshCw,
  SlidersHorizontal,
  Power,
  CheckCircle2,
  AlertCircle,
  Plus,
} from 'lucide-react-native';
import { Colors, Radius, Typography } from '../../theme';
import PolarisText from '../../components/PolarisText';
import PolarisCard from '../../components/PolarisCard';
import StatCard from '../../components/StatCard';
import ShieldAppsModal from '../../components/ShieldAppsModal';
import { productivity } from '../../api';
import { ProductivityTrend } from '../../types';
import PolarisUsage, { isPolarisUsageAvailable } from '../../../modules/polaris-usage/src';
import {
  disableMobileTracking,
  enableMobileTracking,
  getLastSyncMeta,
  getTrackingState,
  logQuickMobileEntry,
  syncMobileUsage,
  SyncMeta,
  TrackingState,
} from '../../services/usageTracker';

const DAY_OPTIONS = [7, 14, 30, 60];

function MiniBar({ value, max, category }: { value: number; max: number; category: string }) {
  const pct = max > 0 ? Math.max((value / max) * 100, 2) : 0;
  const barColor =
    category === 'productive'
      ? Colors.text
      : category === 'neutral'
      ? Colors.zinc600
      : Colors.zinc800;
  return (
    <View style={styles.barTrack}>
      <View style={[styles.barFill, { width: `${pct}%` as any, backgroundColor: barColor }]} />
    </View>
  );
}

function DomainRow({
  domain,
  seconds,
  category,
  maxSeconds,
  kind,
}: {
  domain: string;
  seconds: number;
  category: string;
  maxSeconds: number;
  kind: 'web' | 'desktop' | 'mobile';
}) {
  const label =
    kind === 'desktop'
      ? domain.replace('desktop://', '').replace(/\.exe$/i, '')
      : kind === 'mobile'
      ? domain.replace('mobile://', '')
      : domain;
  const mins = seconds / 60;
  return (
    <View style={styles.domainRow}>
      <View style={styles.domainRowTop}>
        <PolarisText style={styles.domainLabel} numberOfLines={1}>
          {label}
        </PolarisText>
        <PolarisText variant="micro" dim style={{ flexShrink: 0 }}>
          {Math.round(mins)}m ·{' '}
          <PolarisText
            variant="micro"
            style={{
              color:
                category === 'productive'
                  ? Colors.greenBright
                  : category === 'distracting'
                  ? Colors.red
                  : Colors.textDim,
            }}
          >
            {category}
          </PolarisText>
        </PolarisText>
      </View>
      <MiniBar value={seconds} max={maxSeconds} category={category} />
    </View>
  );
}

export default function ActivityScreen() {
  const [days, setDays] = useState(14);
  const [trend, setTrend] = useState<ProductivityTrend | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [trackingState, setTrackingState] = useState<TrackingState>({
    enabled: false,
    startedAtMs: null,
  });
  const [togglingTracking, setTogglingTracking] = useState(false);
  const [hasUsagePerm, setHasUsagePerm] = useState(false);
  const [hasOverlayPerm, setHasOverlayPerm] = useState(false);
  const [syncingUsage, setSyncingUsage] = useState(false);
  const [syncMeta, setSyncMeta] = useState<SyncMeta | null>(null);
  const [shieldModalOpen, setShieldModalOpen] = useState(false);

  const checkNativeStatus = useCallback(async () => {
    const [meta, state] = await Promise.all([getLastSyncMeta(), getTrackingState()]);
    setSyncMeta(meta);
    setTrackingState(state);

    if (!isPolarisUsageAvailable || !PolarisUsage) return;
    try {
      const [usage, overlay] = await Promise.all([
        PolarisUsage.hasUsagePermission(),
        PolarisUsage.hasOverlayPermission(),
      ]);
      setHasUsagePerm(usage);
      setHasOverlayPerm(overlay);
    } catch {}
  }, []);

  const load = useCallback(
    async (silent = false, alsoSyncPhone = true) => {
      if (!silent) setLoading(true);
      try {
        // syncMobileUsage internally checks if user enabled tracking
        if (alsoSyncPhone && isPolarisUsageAvailable) {
          await syncMobileUsage();
        }
        const [data] = await Promise.all([
          productivity.getTrend(days),
          checkNativeStatus(),
        ]);
        setTrend(data);
      } catch {
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [days, checkNativeStatus]
  );

  useEffect(() => {
    load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      checkNativeStatus();
    }, [checkNativeStatus])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        load(true, true);
      }
    });
    return () => sub.remove();
  }, [load]);

  const handleToggleTracking = async (next: boolean) => {
    if (togglingTracking) return;
    setTogglingTracking(true);
    try {
      if (next) {
        if (isPolarisUsageAvailable && PolarisUsage) {
          const perm = await PolarisUsage.hasUsagePermission();
          if (!perm) {
            Alert.alert(
              'Usage Access Required',
              'Grant Usage Access in Android Settings first, then toggle Tracking ON.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Open Settings', onPress: () => PolarisUsage?.requestUsagePermission() },
              ]
            );
            return;
          }
        }
        const updated = await enableMobileTracking();
        setTrackingState(updated);
      } else {
        const { state, finalSync } = await disableMobileTracking();
        setTrackingState(state);
        await checkNativeStatus();
        await load(true, false);
        if (finalSync.status === 'synced') {
          Alert.alert(
            'Tracking Stopped',
            `Logged ${finalSync.appsCount} apps (${Math.round(finalSync.totalSeconds / 60)}m) from this active session.`
          );
        }
      }
    } finally {
      setTogglingTracking(false);
    }
  };

  const handleManualSync = async () => {
    if (!trackingState.enabled) {
      Alert.alert(
        'Tracking is Off',
        'Turn ON App Usage Tracking above before syncing activity.'
      );
      return;
    }
    setSyncingUsage(true);
    try {
      const res = await syncMobileUsage({ forceSyncActiveWindow: true });
      await checkNativeStatus();
      await load(true, false);
      if (res.status === 'synced') {
        Alert.alert(
          'Session Synced',
          `Logged ${res.appsCount} apps (${Math.round(res.totalSeconds / 60)}m).`
        );
      } else if (res.message) {
        Alert.alert('Phone Sync', res.message);
      }
    } finally {
      setSyncingUsage(false);
    }
  };

  const handleQuickLog = async (
    label: string,
    mins: number,
    category: 'productive' | 'neutral' | 'distracting'
  ) => {
    const ok = await logQuickMobileEntry(label, mins, category);
    if (ok) {
      await load(true, false);
      Alert.alert('Logged', `Added ${mins}m of ${label} (${category}).`);
    } else {
      Alert.alert('Sync Failed', 'Could not reach Polaris server.');
    }
  };

  const scores = trend?.scores || [];
  const webMap: Record<string, { domain: string; seconds: number; category: string }> = {};
  const desktopMap: Record<string, { domain: string; seconds: number; category: string }> = {};
  const mobileMap: Record<string, { domain: string; seconds: number; category: string }> = {};

  scores.forEach((s) => {
    (s.top_domains || []).forEach((d) => {
      const isDesktop = d.domain?.startsWith('desktop://');
      const isMobile = d.domain?.startsWith('mobile://');
      const map = isDesktop ? desktopMap : isMobile ? mobileMap : webMap;
      if (!map[d.domain]) {
        map[d.domain] = { domain: d.domain, seconds: 0, category: d.category };
      }
      map[d.domain].seconds += d.seconds;
    });
  });

  const webList = Object.values(webMap).sort((a, b) => b.seconds - a.seconds).slice(0, 8);
  const desktopList = Object.values(desktopMap).sort((a, b) => b.seconds - a.seconds).slice(0, 8);
  const mobileList = Object.values(mobileMap).sort((a, b) => b.seconds - a.seconds).slice(0, 10);

  const avgScore = Math.round(trend?.average_score || 0);
  const peakScore = Math.round(Math.max(...scores.map((s) => s.productivity_score), 0));
  const avgFocus = Math.round(
    (scores.reduce((a, s) => a + s.focus_factor, 0) / Math.max(scores.length, 1)) * 100
  );

  const trackingSinceStr = trackingState.startedAtMs
    ? new Date(trackingState.startedAtMs).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  if (loading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.loader}>
          <ActivityIndicator color={Colors.textFaint} />
          <PolarisText variant="micro" dim style={{ marginTop: 12 }}>
            Loading Activity Baseline
          </PolarisText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load(true, true);
            }}
            tintColor={Colors.textFaint}
          />
        }
      >
        {/* Header */}
        <View style={styles.headerBlock}>
          <View style={styles.headerLeft}>
            <View style={styles.headerDot} />
            <PolarisText variant="micro" dim>
              Telemetry / Activity
            </PolarisText>
          </View>
          <PolarisText variant="h1" style={{ marginTop: 6 }}>
            Productivity <PolarisText style={styles.titleBold}>Log</PolarisText>
          </PolarisText>
          <PolarisText variant="caption" dim style={{ marginTop: 4 }}>
            Control mobile app tracking and monitor cross-device focus.
          </PolarisText>
        </View>

        {/* On-Demand Tracking & Focus Permissions Card */}
        <PolarisCard style={styles.phoneCard} padding={18}>
          <View style={styles.trackingHeaderRow}>
            <View style={styles.trackingIconBox}>
              <Power
                size={18}
                color={trackingState.enabled ? Colors.greenBright : Colors.textDim}
              />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.titleStatusRow}>
                <PolarisText variant="label">App Tracking</PolarisText>
                <View
                  style={[
                    styles.statusPill,
                    trackingState.enabled && styles.statusPillActive,
                  ]}
                >
                  <PolarisText
                    variant="micro"
                    style={{
                      color: trackingState.enabled ? Colors.greenBright : Colors.textDim,
                      fontSize: 9,
                      letterSpacing: 0.6,
                    }}
                  >
                    {trackingState.enabled ? 'ON' : 'OFF'}
                  </PolarisText>
                </View>
              </View>
              <PolarisText variant="caption" dim style={{ marginTop: 3 }}>
                {trackingState.enabled
                  ? `Active since ${trackingSinceStr ?? 'now'} — recording foreground apps`
                  : 'Paused — whole-day tracking is disabled until turned ON'}
              </PolarisText>
            </View>
            <Switch
              value={trackingState.enabled}
              onValueChange={handleToggleTracking}
              disabled={togglingTracking}
              trackColor={{ false: Colors.zinc800, true: `${Colors.green}75` }}
              thumbColor={trackingState.enabled ? Colors.greenBright : Colors.zinc600}
            />
          </View>

          {isPolarisUsageAvailable ? (
            <View style={styles.controlsArea}>
              <View style={styles.permRow}>
                <TouchableOpacity
                  style={[styles.permBtn, hasUsagePerm && styles.permBtnOk]}
                  onPress={() => PolarisUsage?.requestUsagePermission()}
                >
                  {hasUsagePerm ? (
                    <CheckCircle2 size={14} color={Colors.greenBright} />
                  ) : (
                    <AlertCircle size={14} color={Colors.orange} />
                  )}
                  <PolarisText variant="caption" style={styles.permBtnText} numberOfLines={1}>
                    Usage Access
                  </PolarisText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.permBtn, hasOverlayPerm && styles.permBtnOk]}
                  onPress={() => PolarisUsage?.requestOverlayPermission()}
                >
                  {hasOverlayPerm ? (
                    <CheckCircle2 size={14} color={Colors.greenBright} />
                  ) : (
                    <AlertCircle size={14} color={Colors.orange} />
                  )}
                  <PolarisText variant="caption" style={styles.permBtnText} numberOfLines={1}>
                    App Overlay
                  </PolarisText>
                </TouchableOpacity>
              </View>

              <View style={styles.permRow}>
                <TouchableOpacity
                  style={[
                    styles.syncBtn,
                    (!trackingState.enabled || !hasUsagePerm) && styles.syncBtnDisabled,
                  ]}
                  onPress={handleManualSync}
                  disabled={syncingUsage}
                >
                  <RefreshCw size={14} color={Colors.bg} />
                  <PolarisText
                    variant="micro"
                    style={{ color: Colors.bg, letterSpacing: 0.8 }}
                    numberOfLines={1}
                  >
                    {syncingUsage ? 'Syncing...' : 'Sync Session'}
                  </PolarisText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.permBtn}
                  onPress={() => setShieldModalOpen(true)}
                >
                  <SlidersHorizontal size={14} color={Colors.text} />
                  <PolarisText variant="caption" style={styles.permBtnText} numberOfLines={1}>
                    Allowed Apps
                  </PolarisText>
                </TouchableOpacity>
              </View>

              {syncMeta && (
                <PolarisText variant="caption" faint style={{ marginTop: 4 }}>
                  Last session sync: {syncMeta.appsCount} apps ·{' '}
                  {Math.round(syncMeta.totalSeconds / 60)}m logged
                </PolarisText>
              )}
            </View>
          ) : (
            <View style={{ marginTop: 14, gap: 10 }}>
              <PolarisText variant="caption" faint>
                Quick-log mobile activity while using Expo Go, or use the Android APK for automated tracking:
              </PolarisText>
              <View style={styles.quickLogRow}>
                <TouchableOpacity
                  style={styles.quickChip}
                  onPress={() => handleQuickLog('Mobile Study', 25, 'productive')}
                >
                  <Plus size={12} color={Colors.greenBright} />
                  <PolarisText variant="micro" style={{ color: Colors.greenBright }}>
                    25m Study
                  </PolarisText>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickChip}
                  onPress={() => handleQuickLog('Reading', 15, 'productive')}
                >
                  <Plus size={12} color={Colors.text} />
                  <PolarisText variant="micro" style={{ color: Colors.text }}>
                    15m Read
                  </PolarisText>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickChip}
                  onPress={() => handleQuickLog('Mobile Game', 20, 'distracting')}
                >
                  <Plus size={12} color={Colors.red} />
                  <PolarisText variant="micro" style={{ color: Colors.red }}>
                    20m Game
                  </PolarisText>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </PolarisCard>

        {/* Day range selector */}
        <View style={styles.rangeSelector}>
          {DAY_OPTIONS.map((d) => (
            <TouchableOpacity
              key={d}
              style={[styles.rangeBtn, days === d && styles.rangeBtnActive]}
              onPress={() => setDays(d)}
            >
              <PolarisText
                variant="micro"
                style={{
                  color: days === d ? Colors.bg : Colors.textDim,
                  letterSpacing: 0.6,
                }}
              >
                {d}D
              </PolarisText>
            </TouchableOpacity>
          ))}
        </View>

        {/* Stat cards */}
        <View style={styles.statsGrid}>
          <StatCard label="Avg Velocity" value={avgScore} />
          <StatCard label="Peak Score" value={peakScore} />
        </View>
        <View style={[styles.statsGrid, { marginBottom: 16 }]}>
          <StatCard
            label="Momentum"
            value={trend?.trend || 'Stable'}
            badge="Live"
          />
          <StatCard label="Focus Factor" value={`${avgFocus}%`} />
        </View>

        {/* Score trend bar chart */}
        {scores.length > 0 && (
          <PolarisCard style={styles.chartCard} padding={20}>
            <PolarisText variant="h3" style={{ marginBottom: 2 }}>
              Daily Score Trend
            </PolarisText>
            <PolarisText variant="micro" dim style={{ marginBottom: 18 }}>
              Last {Math.min(scores.length, 14)} Days
            </PolarisText>
            <View style={styles.barChart}>
              {scores.slice(-14).map((s, i) => {
                const h = Math.max(6, (s.productivity_score / 100) * 96);
                return (
                  <View key={i} style={styles.barWrapper}>
                    <View style={[styles.barColumn, { height: h }]} />
                    {i % 3 === 0 ? (
                      <PolarisText style={styles.barLabel}>
                        {s.date.slice(5)}
                      </PolarisText>
                    ) : (
                      <PolarisText style={styles.barLabel}> </PolarisText>
                    )}
                  </View>
                );
              })}
            </View>
          </PolarisCard>
        )}

        {/* Mobile App Activity */}
        {mobileList.length > 0 && (
          <PolarisCard style={styles.sectionCard} padding={0}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <View style={styles.sectionTitleRow}>
                  <Smartphone size={16} color={Colors.text} />
                  <PolarisText variant="h3">Mobile Activity</PolarisText>
                </View>
                <PolarisText variant="caption" dim style={{ marginTop: 2 }}>
                  Tracked phone apps & focus sessions
                </PolarisText>
              </View>
              <View style={styles.nodeBadge}>
                <PolarisText variant="micro" dim style={{ letterSpacing: 0.6 }}>
                  Top {mobileList.length}
                </PolarisText>
              </View>
            </View>
            <View style={styles.domainList}>
              {mobileList.map((d, i) => (
                <DomainRow
                  key={i}
                  domain={d.domain}
                  seconds={d.seconds}
                  category={d.category}
                  maxSeconds={mobileList[0]?.seconds || 1}
                  kind="mobile"
                />
              ))}
            </View>
          </PolarisCard>
        )}

        {/* Web Domain Activity */}
        {webList.length > 0 && (
          <PolarisCard style={styles.sectionCard} padding={0}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <View style={styles.sectionTitleRow}>
                  <Globe size={16} color={Colors.text} />
                  <PolarisText variant="h3">Web Activity</PolarisText>
                </View>
                <PolarisText variant="caption" dim style={{ marginTop: 2 }}>
                  Browser domains synced from extension
                </PolarisText>
              </View>
              <View style={styles.nodeBadge}>
                <PolarisText variant="micro" dim style={{ letterSpacing: 0.6 }}>
                  Top {webList.length}
                </PolarisText>
              </View>
            </View>
            <View style={styles.domainList}>
              {webList.map((d, i) => (
                <DomainRow
                  key={i}
                  domain={d.domain}
                  seconds={d.seconds}
                  category={d.category}
                  maxSeconds={webList[0]?.seconds || 1}
                  kind="web"
                />
              ))}
            </View>
          </PolarisCard>
        )}

        {/* Desktop Activity */}
        {desktopList.length > 0 && (
          <PolarisCard style={styles.sectionCard} padding={0}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <View style={styles.sectionTitleRow}>
                  <Monitor size={16} color={Colors.text} />
                  <PolarisText variant="h3">Desktop Activity</PolarisText>
                </View>
                <PolarisText variant="caption" dim style={{ marginTop: 2 }}>
                  PC applications & editors
                </PolarisText>
              </View>
              <View style={styles.nodeBadge}>
                <PolarisText variant="micro" dim style={{ letterSpacing: 0.6 }}>
                  Top {desktopList.length}
                </PolarisText>
              </View>
            </View>
            <View style={styles.domainList}>
              {desktopList.map((d, i) => (
                <DomainRow
                  key={i}
                  domain={d.domain}
                  seconds={d.seconds}
                  category={d.category}
                  maxSeconds={desktopList[0]?.seconds || 1}
                  kind="desktop"
                />
              ))}
            </View>
          </PolarisCard>
        )}

        {/* Operational Log Table (clean non-overlapping columns) */}
        {scores.length > 0 && (
          <PolarisCard style={styles.sectionCard} padding={0}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <View style={styles.sectionTitleRow}>
                  <ClipboardList size={16} color={Colors.text} />
                  <PolarisText variant="h3">Operational Log</PolarisText>
                </View>
                <PolarisText variant="caption" dim style={{ marginTop: 2 }}>
                  Daily productivity breakdown
                </PolarisText>
              </View>
            </View>
            <View style={[styles.tableRow, styles.tableHeader]}>
              <PolarisText variant="micro" dim style={styles.colDate}>
                Date
              </PolarisText>
              <PolarisText variant="micro" dim style={styles.colCenter}>
                Score
              </PolarisText>
              <PolarisText variant="micro" dim style={styles.colNumHeader}>
                Focus
              </PolarisText>
              <PolarisText variant="micro" dim style={styles.colNumHeader}>
                Prod
              </PolarisText>
              <PolarisText variant="micro" dim style={styles.colNumHeader}>
                Leak
              </PolarisText>
            </View>
            {scores
              .slice()
              .reverse()
              .slice(0, 10)
              .map((s, i) => (
                <View
                  key={i}
                  style={[styles.tableRow, i % 2 === 1 && styles.tableRowAlt]}
                >
                  <PolarisText style={[styles.colDate, styles.tableCellDate]}>
                    {s.date.slice(5)}
                  </PolarisText>
                  <View style={styles.colCenter}>
                    <View
                      style={[
                        styles.scoreBadge,
                        s.productivity_score > 60
                          ? styles.scoreBadgeHigh
                          : s.productivity_score > 30
                          ? styles.scoreBadgeMid
                          : styles.scoreBadgeLow,
                      ]}
                    >
                      <PolarisText
                        style={[
                          styles.scoreBadgeText,
                          s.productivity_score > 60 && { color: Colors.bg },
                        ]}
                      >
                        {Math.round(s.productivity_score)}
                      </PolarisText>
                    </View>
                  </View>
                  <PolarisText style={[styles.colNumHeader, styles.tableCellNum]}>
                    {Math.round(s.focus_factor * 100)}%
                  </PolarisText>
                  <PolarisText style={[styles.colNumHeader, styles.tableCellNum]}>
                    {Math.round(s.productive_minutes)}m
                  </PolarisText>
                  <PolarisText
                    style={[
                      styles.colNumHeader,
                      styles.tableCellNum,
                      { color: Colors.textDim },
                    ]}
                  >
                    {Math.round(s.distracting_minutes)}m
                  </PolarisText>
                </View>
              ))}
          </PolarisCard>
        )}
      </ScrollView>

      <ShieldAppsModal
        visible={shieldModalOpen}
        onClose={() => setShieldModalOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  scroll: { flex: 1 },
  container: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 32,
  },
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  headerBlock: { marginBottom: 20 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: Colors.textDim },
  titleBold: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: Typography.xxxl,
    color: Colors.text,
  },

  // Tracking Card
  phoneCard: { marginBottom: 20 },
  trackingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  trackingIconBox: {
    width: 38,
    height: 38,
    borderRadius: Radius.md,
    backgroundColor: Colors.white05,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Colors.white05,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statusPillActive: {
    borderColor: 'rgba(34,197,94,0.4)',
    backgroundColor: 'rgba(34,197,94,0.1)',
  },
  controlsArea: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
    gap: 8,
  },
  permRow: {
    flexDirection: 'row',
    gap: 8,
  },
  permBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white05,
  },
  permBtnOk: {
    borderColor: 'rgba(34,197,94,0.3)',
    backgroundColor: 'rgba(34,197,94,0.06)',
  },
  permBtnText: {
    color: Colors.text,
    fontSize: 11,
  },
  syncBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncBtnDisabled: {
    opacity: 0.45,
  },
  quickLogRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickChip: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 9,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white05,
  },

  // Range selector
  rangeSelector: {
    flexDirection: 'row',
    backgroundColor: Colors.white05,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    padding: 4,
    marginBottom: 16,
    alignSelf: 'flex-start',
  },
  rangeBtn: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: Radius.full,
  },
  rangeBtnActive: { backgroundColor: Colors.text },

  // Stats
  statsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },

  // Chart
  chartCard: { marginBottom: 14 },
  barChart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 116,
    gap: 4,
  },
  barWrapper: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  barColumn: {
    width: '78%',
    backgroundColor: Colors.text,
    borderRadius: 3,
    minHeight: 6,
  },
  barLabel: {
    fontSize: 8,
    lineHeight: 11,
    color: Colors.textDim,
    marginTop: 5,
    fontFamily: 'Outfit_700Bold',
  },

  // Sections
  sectionCard: { marginBottom: 14, overflow: 'hidden' },
  sectionHeader: {
    padding: 18,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.white05,
  },
  sectionHeaderLeft: {
    flex: 1,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  nodeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    backgroundColor: Colors.bgCard,
    flexShrink: 0,
  },

  // Domain list
  domainList: { padding: 18, gap: 14 },
  domainRow: { gap: 6 },
  domainRowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  domainLabel: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 13,
    color: Colors.text,
    flex: 1,
  },
  barTrack: {
    height: 4,
    backgroundColor: Colors.white05,
    borderRadius: 4,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 4,
  },

  // Table
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
    paddingHorizontal: 16,
    paddingVertical: 11,
    alignItems: 'center',
    gap: 6,
  },
  tableHeader: {
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  tableRowAlt: { backgroundColor: Colors.white05 },
  colDate: { flex: 1.1 },
  colCenter: { flex: 1, alignItems: 'center' },
  colNumHeader: { flex: 1, textAlign: 'right', letterSpacing: 0.4 },
  tableCellDate: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
    color: Colors.text,
  },
  tableCellNum: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
    color: Colors.text,
  },
  scoreBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    backgroundColor: Colors.bgCard,
  },
  scoreBadgeHigh: {
    backgroundColor: Colors.text,
    borderColor: Colors.text,
  },
  scoreBadgeMid: {
    borderColor: Colors.border,
    backgroundColor: Colors.bgAlt,
  },
  scoreBadgeLow: {
    borderColor: 'transparent',
    backgroundColor: Colors.bgCard,
  },
  scoreBadgeText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
    color: Colors.text,
    letterSpacing: 0.3,
  },
});

/**
 * ActivityScreen — Productivity tracking dashboard + Phone UsageStats & Focus Shield control.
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, Radius, Typography } from '../../theme';
import PolarisText from '../../components/PolarisText';
import PolarisCard from '../../components/PolarisCard';
import StatCard from '../../components/StatCard';
import ShieldAppsModal from '../../components/ShieldAppsModal';
import { productivity } from '../../api';
import { ProductivityTrend } from '../../types';
import PolarisUsage, { isPolarisUsageAvailable } from '../../../modules/polaris-usage/src';
import {
  getLastSyncMeta,
  logQuickMobileEntry,
  syncMobileUsage,
  SyncMeta,
} from '../../services/usageTracker';

const DAY_OPTIONS = [7, 14, 30, 60];

function MiniBar({ value, max, category }: { value: number; max: number; category: string }) {
  const pct = max > 0 ? Math.max((value / max) * 100, 2) : 0;
  const barColor =
    category === 'productive'
      ? Colors.text
      : category === 'neutral'
      ? Colors.zinc700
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
        <PolarisText variant="micro" dim>
          {Math.round(mins)}M ·{' '}
          <PolarisText
            variant="micro"
            style={{ color: category === 'productive' ? Colors.text : Colors.textFaint }}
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

  // Native UsageStats & Shield status
  const [hasUsagePerm, setHasUsagePerm] = useState(false);
  const [hasOverlayPerm, setHasOverlayPerm] = useState(false);
  const [syncingUsage, setSyncingUsage] = useState(false);
  const [syncMeta, setSyncMeta] = useState<SyncMeta | null>(null);
  const [shieldModalOpen, setShieldModalOpen] = useState(false);

  const checkNativeStatus = useCallback(async () => {
    const meta = await getLastSyncMeta();
    setSyncMeta(meta);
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

  // Re-check permissions and sync when returning from Android Settings or other apps
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        load(true, true);
      }
    });
    return () => sub.remove();
  }, [load]);

  const handleManualSync = async () => {
    setSyncingUsage(true);
    try {
      const res = await syncMobileUsage({ forceToday: true });
      await checkNativeStatus();
      await load(true, false);
      if (res.status === 'synced') {
        Alert.alert(
          'Phone Usage Synced',
          `Logged ${res.appsCount} apps (${Math.round(res.totalSeconds / 60)}m total).`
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

  // Aggregate domain data by platform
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

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loader}>
          <ActivityIndicator color={Colors.textFaint} />
          <PolarisText variant="micro" dim style={{ marginTop: 16 }}>
            Compiling Analytical Baseline
          </PolarisText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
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
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={styles.headerDot} />
            <PolarisText variant="micro" dim tracking="widest">
              Neural / Intelligence / Baseline
            </PolarisText>
          </View>
        </View>
        <PolarisText variant="h1" style={styles.title}>
          Productivity <PolarisText style={styles.titleBold}>Performance</PolarisText>
        </PolarisText>
        <PolarisText variant="caption" dim style={styles.subtitle}>
          Real-time analytical mapping across Web, Desktop & Android apps.
        </PolarisText>

        {/* Phone Tracking & Focus Shield Control Card */}
        <PolarisCard style={styles.phoneCard} padding={18}>
          <View style={styles.phoneCardTop}>
            <View>
              <PolarisText variant="h3">📱 Phone Tracker & Shield</PolarisText>
              <PolarisText variant="micro" dim style={{ marginTop: 2 }}>
                {isPolarisUsageAvailable
                  ? hasUsagePerm && hasOverlayPerm
                    ? 'Native Android Usage + Blocker Active'
                    : 'Permissions Needed for Auto Tracking'
                  : 'Expo Go Mode · Dev Build Needed for Auto App Read'}
              </PolarisText>
            </View>
            <View
              style={[
                styles.statusPill,
                isPolarisUsageAvailable && hasUsagePerm && styles.statusPillActive,
              ]}
            >
              <PolarisText
                variant="micro"
                style={{
                  color:
                    isPolarisUsageAvailable && hasUsagePerm
                      ? Colors.greenBright
                      : Colors.textFaint,
                  fontSize: 9,
                }}
              >
                {isPolarisUsageAvailable ? (hasUsagePerm ? 'READY' : 'SETUP') : 'EXPO GO'}
              </PolarisText>
            </View>
          </View>

          {isPolarisUsageAvailable ? (
            <>
              <View style={styles.permRow}>
                <TouchableOpacity
                  style={[styles.permBtn, hasUsagePerm && styles.permBtnOk]}
                  onPress={() => PolarisUsage?.requestUsagePermission()}
                >
                  <PolarisText variant="micro" style={{ color: Colors.text, fontSize: 10 }}>
                    {hasUsagePerm ? '✓ Usage Access' : 'Grant Usage Access'}
                  </PolarisText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.permBtn, hasOverlayPerm && styles.permBtnOk]}
                  onPress={() => PolarisUsage?.requestOverlayPermission()}
                >
                  <PolarisText variant="micro" style={{ color: Colors.text, fontSize: 10 }}>
                    {hasOverlayPerm ? '✓ Overlay Shield' : 'Grant Draw Over Apps'}
                  </PolarisText>
                </TouchableOpacity>
              </View>

              <View style={styles.permRow}>
                <TouchableOpacity
                  style={styles.syncBtn}
                  onPress={handleManualSync}
                  disabled={syncingUsage || !hasUsagePerm}
                >
                  <PolarisText variant="micro" style={{ color: Colors.bg }}>
                    {syncingUsage ? 'Syncing...' : '↻ Sync Phone Usage'}
                  </PolarisText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.permBtn}
                  onPress={() => setShieldModalOpen(true)}
                >
                  <PolarisText variant="micro" style={{ color: Colors.text, fontSize: 10 }}>
                    ⚙ Apps & Shield
                  </PolarisText>
                </TouchableOpacity>
              </View>

              {syncMeta && (
                <PolarisText variant="micro" faint style={{ marginTop: 8 }}>
                  Last sync: {syncMeta.appsCount} apps ·{' '}
                  {Math.round(syncMeta.totalSeconds / 60)}m logged
                </PolarisText>
              )}
            </>
          ) : (
            <View style={{ marginTop: 12, gap: 8 }}>
              <PolarisText variant="caption" faint>
                Quick-log mobile activity while using Expo Go, or install the Polaris
                Android Dev Build APK for automatic background app & game detection:
              </PolarisText>
              <View style={styles.quickLogRow}>
                <TouchableOpacity
                  style={styles.quickChip}
                  onPress={() => handleQuickLog('Mobile Study', 25, 'productive')}
                >
                  <PolarisText variant="micro" style={{ color: Colors.greenBright, fontSize: 10 }}>
                    +25m Study
                  </PolarisText>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickChip}
                  onPress={() => handleQuickLog('Reading', 15, 'productive')}
                >
                  <PolarisText variant="micro" style={{ color: Colors.text, fontSize: 10 }}>
                    +15m Reading
                  </PolarisText>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickChip}
                  onPress={() => handleQuickLog('Mobile Game', 20, 'distracting')}
                >
                  <PolarisText variant="micro" style={{ color: Colors.red, fontSize: 10 }}>
                    +20m Game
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
                  color: days === d ? Colors.bg : Colors.textFaint,
                  letterSpacing: 1,
                }}
              >
                {d}D
              </PolarisText>
            </TouchableOpacity>
          ))}
        </View>

        {/* Stat cards */}
        <View style={styles.statsGrid}>
          <StatCard label="Aggregate Velocity" value={avgScore} />
          <StatCard label="Peak Performance" value={peakScore} />
        </View>
        <View style={styles.statsGrid}>
          <StatCard
            label="Neural Momentum"
            value={trend?.trend || 'Stable'}
            badge="Stream"
          />
          <StatCard label="Resonance Frequency" value={`${avgFocus}%`} />
        </View>

        {/* Score trend */}
        {scores.length > 0 && (
          <PolarisCard style={styles.chartCard} padding={24}>
            <PolarisText variant="h3" style={{ marginBottom: 4 }}>
              Neural Intensity Mapping
            </PolarisText>
            <PolarisText variant="micro" dim style={{ marginBottom: 20 }}>
              Productivity Index
            </PolarisText>
            <View style={styles.barChart}>
              {scores.slice(-14).map((s, i) => {
                const h = Math.max(4, (s.productivity_score / 100) * 100);
                return (
                  <View key={i} style={styles.barWrapper}>
                    <View style={[styles.barColumn, { height: h }]} />
                    {i % 3 === 0 && (
                      <PolarisText style={styles.barLabel}>
                        {s.date.slice(5)}
                      </PolarisText>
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
              <View>
                <PolarisText variant="h3">📱 Mobile Activity</PolarisText>
                <PolarisText variant="micro" dim style={{ marginTop: 2 }}>
                  Phone apps, games & focus sessions
                </PolarisText>
              </View>
              <View style={styles.nodeBadge}>
                <PolarisText variant="micro" dim>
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
              <View>
                <PolarisText variant="h3">🌐 Web Activity</PolarisText>
                <PolarisText variant="micro" dim style={{ marginTop: 2 }}>
                  Aggregated influence mapping by domain
                </PolarisText>
              </View>
              <View style={styles.nodeBadge}>
                <PolarisText variant="micro" dim>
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
              <View>
                <PolarisText variant="h3">🖥 Desktop Activity</PolarisText>
                <PolarisText variant="micro" dim style={{ marginTop: 2 }}>
                  Native app usage
                </PolarisText>
              </View>
              <View style={styles.nodeBadge}>
                <PolarisText variant="micro" dim>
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

        {/* Detailed Log Table */}
        {scores.length > 0 && (
          <PolarisCard style={styles.sectionCard} padding={0}>
            <View style={styles.sectionHeader}>
              <PolarisText variant="h3">📋 Operational Log</PolarisText>
              <PolarisText variant="micro" dim>
                Historical audit
              </PolarisText>
            </View>
            <View style={[styles.tableRow, styles.tableHeader]}>
              {['Date', 'Score', 'Focus', 'Productive', 'Leakage'].map((h) => (
                <PolarisText key={h} variant="micro" dim style={styles.tableCell}>
                  {h}
                </PolarisText>
              ))}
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
                  <PolarisText style={[styles.tableCell, styles.tableCellDate]}>
                    {s.date.slice(5)}
                  </PolarisText>
                  <View style={styles.tableCell}>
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
                  <PolarisText style={[styles.tableCell, styles.tableCellNum]}>
                    {Math.round(s.focus_factor * 100)}%
                  </PolarisText>
                  <PolarisText style={[styles.tableCell, styles.tableCellNum]}>
                    {Math.round(s.productive_minutes)}m
                  </PolarisText>
                  <PolarisText
                    style={[
                      styles.tableCell,
                      styles.tableCellNum,
                      { color: Colors.textFaint },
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
    paddingBottom: 48,
  },
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: Colors.textFaint },
  title: { marginBottom: 4 },
  titleBold: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: Typography.xxxl,
    color: Colors.text,
  },
  subtitle: { marginBottom: 16, maxWidth: 320 },

  // Phone tracker card
  phoneCard: { marginBottom: 20 },
  phoneCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Colors.white05,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statusPillActive: {
    borderColor: 'rgba(34,197,94,0.35)',
    backgroundColor: 'rgba(34,197,94,0.08)',
  },
  permRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  permBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white05,
    alignItems: 'center',
  },
  permBtnOk: {
    borderColor: 'rgba(34,197,94,0.3)',
    backgroundColor: 'rgba(34,197,94,0.06)',
  },
  syncBtn: {
    flex: 1.2,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLogRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white05,
    alignItems: 'center',
  },

  // Range selector
  rangeSelector: {
    flexDirection: 'row',
    backgroundColor: Colors.white05,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    padding: 4,
    marginBottom: 20,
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
  chartCard: { marginBottom: 12 },
  barChart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 100,
    gap: 4,
  },
  barWrapper: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  barColumn: {
    width: '80%',
    backgroundColor: Colors.text,
    borderRadius: 3,
    minHeight: 4,
  },
  barLabel: {
    fontSize: 7,
    color: Colors.textFaint,
    marginTop: 4,
    fontFamily: 'Outfit_700Bold',
  },

  // Sections
  sectionCard: { marginBottom: 12, overflow: 'hidden' },
  sectionHeader: {
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.white05,
  },
  nodeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    backgroundColor: Colors.white05,
  },

  // Domain list
  domainList: { padding: 20, gap: 16 },
  domainRow: { gap: 6 },
  domainRowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  domainLabel: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 13,
    color: Colors.text,
    flex: 1,
    marginRight: 8,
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
    paddingVertical: 12,
    alignItems: 'center',
  },
  tableHeader: {
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  tableRowAlt: { backgroundColor: Colors.white05 },
  tableCell: { flex: 1 },
  tableCellDate: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
    color: Colors.text,
  },
  tableCellNum: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
    color: Colors.text,
    textAlign: 'right',
  },
  scoreBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
    alignSelf: 'flex-start',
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
    letterSpacing: 0.5,
  },
});

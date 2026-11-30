/**
 * AnalyticsScreen — XP, rank, focus heatmap, streak, weekly report.
 * Uses lucide-react-native vector icons and responsive non-overlapping card grids.
 */
import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Flame,
  Trophy,
  Calendar,
  CheckCircle2,
  Clock,
  ChevronUp,
  ChevronDown,
  TrendingUp,
  TrendingDown,
} from 'lucide-react-native';
import { Colors } from '../../theme';
import PolarisText from '../../components/PolarisText';
import PolarisCard from '../../components/PolarisCard';
import { productivity, gamification } from '../../api';
import { StreakData, WeeklyReport } from '../../types';

// ── Heatmap ─────────────────────────────────────────────────
const WEEKS = 26;
const DAYS = 7;

function getHeatColor(minutes: number) {
  if (!minutes || minutes === 0) return Colors.border;
  if (minutes <= 10) return '#064e3b';
  if (minutes <= 60) return '#059669';
  return '#34d399';
}

function FocusHeatmap({ data }: { data: Record<string, number> }) {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const todayStr = today.toISOString().slice(0, 10);
  const dow = today.getDay();
  const daysFromMon = dow === 0 ? 6 : dow - 1;
  const thisMonday = new Date(today);
  thisMonday.setDate(today.getDate() - daysFromMon);
  const gridStart = new Date(thisMonday);
  gridStart.setDate(thisMonday.getDate() - (WEEKS - 1) * 7);

  const grid: { date: string; minutes: number; isFuture: boolean }[][] = [];
  const cur = new Date(gridStart);
  for (let w = 0; w < WEEKS; w++) {
    const week = [];
    for (let d = 0; d < DAYS; d++) {
      const str = cur.toISOString().slice(0, 10);
      week.push({
        date: str,
        minutes: data[str] || 0,
        isFuture: str > todayStr,
      });
      cur.setDate(cur.getDate() + 1);
    }
    grid.push(week);
  }

  const totalMinutes = Object.values(data).reduce((a, b) => a + b, 0);
  const activeDays = Object.values(data).filter((v) => v > 0).length;

  return (
    <View style={hmStyles.container}>
      <View style={hmStyles.statsRow}>
        <View style={hmStyles.stat}>
          <PolarisText style={hmStyles.statVal} color={Colors.greenBright}>
            {Math.round(totalMinutes / 60)}h
          </PolarisText>
          <PolarisText variant="micro" dim>Total</PolarisText>
        </View>
        <View style={hmStyles.stat}>
          <PolarisText style={hmStyles.statVal} color={Colors.greenBright}>
            {activeDays}
          </PolarisText>
          <PolarisText variant="micro" dim>Active Days</PolarisText>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={hmStyles.grid}>
          {grid.map((week, wi) => (
            <View key={wi} style={hmStyles.weekCol}>
              {week.map((day) => (
                <View
                  key={day.date}
                  style={[
                    hmStyles.cell,
                    {
                      backgroundColor: day.isFuture
                        ? 'rgba(255,255,255,0.02)'
                        : getHeatColor(day.minutes),
                      opacity: day.isFuture ? 0.3 : 1,
                    },
                  ]}
                />
              ))}
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={hmStyles.legend}>
        <PolarisText variant="micro" faint>Less</PolarisText>
        {[Colors.border, '#064e3b', '#059669', '#34d399'].map((c, i) => (
          <View key={i} style={[hmStyles.legendCell, { backgroundColor: c }]} />
        ))}
        <PolarisText variant="micro" faint>More</PolarisText>
      </View>
    </View>
  );
}

const hmStyles = StyleSheet.create({
  container: { gap: 12 },
  statsRow: { flexDirection: 'row', gap: 24 },
  stat: { alignItems: 'flex-start', gap: 2 },
  statVal: { fontFamily: 'Outfit_800ExtraBold', fontSize: 18, lineHeight: 24, color: Colors.greenBright },
  grid: { flexDirection: 'row', gap: 3 },
  weekCol: { flexDirection: 'column', gap: 3 },
  cell: { width: 12, height: 12, borderRadius: 2 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end' },
  legendCell: { width: 10, height: 10, borderRadius: 2 },
});

function getRank(xp: number) {
  const ranks = [
    { title: 'Initiate', min: 0, color: '#71717a' },
    { title: 'Apprentice', min: 500, color: '#a3a3a3' },
    { title: 'Scholar', min: 1500, color: '#3b82f6' },
    { title: 'Expert', min: 3000, color: '#8b5cf6' },
    { title: 'Master', min: 6000, color: '#f59e0b' },
    { title: 'Legend', min: 10000, color: '#ef4444' },
  ];
  for (let i = ranks.length - 1; i >= 0; i--) {
    if (xp >= ranks[i].min) return ranks[i];
  }
  return ranks[0];
}

export default function AnalyticsScreen() {
  const [profile, setProfile] = useState<any>(null);
  const [streak, setStreak] = useState<StreakData | null>(null);
  const [weekly, setWeekly] = useState<WeeklyReport | null>(null);
  const [focusHistory, setFocusHistory] = useState<Record<string, number>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [weeklyExpanded, setWeeklyExpanded] = useState(false);

  const load = async () => {
    try {
      const [prof, str, wk, trend] = await Promise.allSettled([
        gamification.getProfile(),
        productivity.getStreak(),
        productivity.getWeeklyReport(),
        productivity.getTrend(365),
      ]);

      if (prof.status === 'fulfilled') setProfile(prof.value);
      if (str.status === 'fulfilled') setStreak(str.value);
      if (wk.status === 'fulfilled') setWeekly(wk.value);
      if (trend.status === 'fulfilled') {
        const history: Record<string, number> = {};
        (trend.value?.scores || []).forEach((s: any) => {
          if (s.total_active_minutes > 0) history[s.date] = Math.round(s.total_active_minutes);
        });
        setFocusHistory(history);
      }
    } catch {}
    setRefreshing(false);
  };

  useEffect(() => { load(); }, []);

  const totalXP = profile?.total_xp ?? 0;
  const level = profile?.level ?? 1;
  const rank = useMemo(() => getRank(totalXP), [totalXP]);
  const xpToNext = profile?.xp_to_next_level ?? 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); load(); }}
            tintColor={Colors.textFaint}
          />
        }
      >
        <View style={styles.headerBlock}>
          <View style={styles.headerTag}>
            <View style={styles.headerDot} />
            <PolarisText variant="micro" dim>Progress / Mastery</PolarisText>
          </View>
          <PolarisText variant="h1" style={styles.title}>Analytics</PolarisText>
          <PolarisText variant="caption" dim>
            Track focus patterns, growth, and mastery progress.
          </PolarisText>
        </View>

        {/* XP / Level / Rank Row */}
        <View style={styles.xpRow}>
          <PolarisCard style={styles.xpCard} padding={18}>
            <PolarisText variant="micro" dim>Total XP</PolarisText>
            <PolarisText style={styles.xpValue} numberOfLines={1} adjustsFontSizeToFit>
              {totalXP.toLocaleString()}
            </PolarisText>
            <View style={styles.xpBarTrack}>
              <View
                style={[
                  styles.xpBarFill,
                  {
                    width: `${profile?.level_progress_pct ?? 0}%` as any,
                    backgroundColor: rank.color,
                  },
                ]}
              />
            </View>
            <PolarisText variant="caption" faint numberOfLines={1}>
              {xpToNext} XP to next level
            </PolarisText>
          </PolarisCard>

          <View style={styles.lvlRankCol}>
            <PolarisCard padding={14} style={styles.lvlCard}>
              <PolarisText variant="micro" dim>Level</PolarisText>
              <PolarisText style={styles.lvlValue}>{level}</PolarisText>
            </PolarisCard>
            <PolarisCard
              padding={14}
              style={[styles.lvlCard, { borderColor: `${rank.color}35` }]}
            >
              <PolarisText variant="micro" dim>Rank</PolarisText>
              <PolarisText
                style={[styles.rankValue, { color: rank.color }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {rank.title}
              </PolarisText>
            </PolarisCard>
          </View>
        </View>

        {/* Focus Heatmap */}
        <View style={styles.section}>
          <PolarisText variant="micro" dim style={styles.sectionTitle}>
            Focus Calendar
          </PolarisText>
          <PolarisCard variant="ghost" padding={18}>
            <FocusHeatmap data={focusHistory} />
          </PolarisCard>
        </View>

        {/* Streak */}
        {streak && (
          <View style={styles.section}>
            <PolarisText variant="micro" dim style={styles.sectionTitle}>
              Learning Streak
            </PolarisText>
            <View style={styles.streakRow}>
              <PolarisCard
                style={[
                  styles.streakCard,
                  streak.current_streak > 0 && { borderColor: 'rgba(251,146,60,0.4)' },
                ]}
                padding={14}
              >
                <Flame
                  size={22}
                  color={streak.current_streak > 0 ? Colors.orange : Colors.textDim}
                />
                <PolarisText
                  style={[
                    styles.streakNum,
                    { color: streak.current_streak > 0 ? Colors.orange : Colors.text },
                  ]}
                >
                  {streak.current_streak}
                </PolarisText>
                <PolarisText variant="micro" dim numberOfLines={1}>Streak</PolarisText>
                <View style={styles.streakSubRow}>
                  {streak.today_active ? (
                    <CheckCircle2 size={10} color={Colors.greenBright} />
                  ) : (
                    <Clock size={10} color={Colors.textFaint} />
                  )}
                  <PolarisText
                    variant="micro"
                    style={{
                      fontSize: 8,
                      letterSpacing: 0.4,
                      color: streak.today_active ? Colors.greenBright : Colors.textFaint,
                    }}
                  >
                    {streak.today_active ? 'Today' : 'Pending'}
                  </PolarisText>
                </View>
              </PolarisCard>

              <PolarisCard style={styles.streakCard} padding={14}>
                <Trophy size={22} color={Colors.textMuted} />
                <PolarisText style={styles.streakNum}>{streak.longest_streak}</PolarisText>
                <PolarisText variant="micro" dim numberOfLines={1}>Best</PolarisText>
              </PolarisCard>

              <PolarisCard style={styles.streakCard} padding={14}>
                <Calendar size={22} color={Colors.textMuted} />
                <PolarisText style={styles.streakNum}>{streak.total_active_days}</PolarisText>
                <PolarisText variant="micro" dim numberOfLines={1}>Days</PolarisText>
              </PolarisCard>
            </View>
          </View>
        )}

        {/* Weekly Report */}
        {weekly && (
          <View style={styles.section}>
            <PolarisText variant="micro" dim style={styles.sectionTitle}>
              Weekly Report
            </PolarisText>
            <TouchableOpacity
              onPress={() => setWeeklyExpanded((e) => !e)}
              activeOpacity={0.85}
            >
              <PolarisCard padding={18}>
                <View style={styles.weeklyRow}>
                  <WeeklyStat
                    value={`${weekly.this_week.productive_minutes}m`}
                    label="Productive"
                    change={weekly.vs_last_week.productive_minutes_change}
                  />
                  <WeeklyStat
                    value={weekly.this_week.chapters_completed}
                    label="Chapters"
                    change={weekly.vs_last_week.chapters_change}
                  />
                  <WeeklyStat
                    value={weekly.this_week.active_days}
                    label="Active Days"
                  />
                </View>
                <View style={styles.expandToggle}>
                  {weeklyExpanded ? (
                    <ChevronUp size={14} color={Colors.textDim} />
                  ) : (
                    <ChevronDown size={14} color={Colors.textDim} />
                  )}
                  <PolarisText variant="micro" dim>
                    {weeklyExpanded ? 'Less' : 'Details'}
                  </PolarisText>
                </View>
                {weeklyExpanded && weekly.this_week.top_topics.length > 0 && (
                  <View style={styles.topTopics}>
                    <PolarisText variant="micro" dim style={{ marginBottom: 8 }}>
                      Top Topics
                    </PolarisText>
                    {weekly.this_week.top_topics.map((t, i) => (
                      <View key={i} style={styles.topicRow}>
                        <PolarisText style={styles.topicTitle} numberOfLines={1}>
                          {t.title}
                        </PolarisText>
                        <PolarisText variant="micro" dim>
                          {Math.round(t.seconds / 60)}m
                        </PolarisText>
                      </View>
                    ))}
                  </View>
                )}
              </PolarisCard>
            </TouchableOpacity>
          </View>
        )}

        {/* XP Guide */}
        <View style={styles.section}>
          <PolarisText variant="micro" dim style={styles.sectionTitle}>
            XP Guide
          </PolarisText>
          <View style={styles.xpGuideGrid}>
            <PolarisCard variant="ghost" padding={16} style={styles.xpGuideCard}>
              <View style={styles.guideHeader}>
                <TrendingUp size={14} color={Colors.greenBright} />
                <PolarisText variant="micro" style={{ color: Colors.greenBright }}>
                  How to Earn
                </PolarisText>
              </View>
              {[
                ['Watch video (90%+)', '+10 XP'],
                ['Complete focus session', '+20 XP'],
                ['Pass a quiz', '+15 XP'],
                ['Stay in focus time', '+5 XP'],
              ].map(([action, xp]) => (
                <View key={action} style={styles.xpRule}>
                  <PolarisText style={styles.xpAction}>{action}</PolarisText>
                  <PolarisText style={[styles.xpAmount, { color: Colors.greenBright }]}>{xp}</PolarisText>
                </View>
              ))}
            </PolarisCard>
            <PolarisCard variant="ghost" padding={16} style={styles.xpGuideCard}>
              <View style={styles.guideHeader}>
                <TrendingDown size={14} color={Colors.red} />
                <PolarisText variant="micro" style={{ color: Colors.red }}>
                  What to Avoid
                </PolarisText>
              </View>
              {[
                ['Watch distraction video', '-10 XP'],
                ['Rapid switch (<30s)', '-5 XP'],
                ['Skipped >50%', '-3 XP'],
              ].map(([action, xp]) => (
                <View key={action} style={styles.xpRule}>
                  <PolarisText style={styles.xpAction}>{action}</PolarisText>
                  <PolarisText style={[styles.xpAmount, { color: Colors.red }]}>{xp}</PolarisText>
                </View>
              ))}
            </PolarisCard>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function WeeklyStat({
  value,
  label,
  change,
}: {
  value: string | number;
  label: string;
  change?: number | null;
}) {
  return (
    <View style={wStyles.stat}>
      <PolarisText style={wStyles.value}>{value}</PolarisText>
      <PolarisText variant="micro" dim numberOfLines={1}>{label}</PolarisText>
      {change != null && (
        <View style={wStyles.changeRow}>
          {change >= 0 ? (
            <TrendingUp size={10} color={Colors.greenBright} />
          ) : (
            <TrendingDown size={10} color={Colors.red} />
          )}
          <PolarisText
            style={[wStyles.change, { color: change >= 0 ? Colors.greenBright : Colors.red }]}
          >
            {Math.abs(change)}%
          </PolarisText>
        </View>
      )}
    </View>
  );
}

const wStyles = StyleSheet.create({
  stat: { alignItems: 'center', flex: 1, gap: 2 },
  value: { fontFamily: 'Outfit_800ExtraBold', fontSize: 20, lineHeight: 26, color: Colors.text },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  change: { fontSize: 10, fontFamily: 'Outfit_700Bold' },
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  scroll: { flex: 1 },
  container: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 36,
  },
  headerBlock: { marginBottom: 20 },
  headerTag: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: Colors.textDim },
  title: { marginTop: 6, marginBottom: 4 },
  section: { marginBottom: 24 },
  sectionTitle: { marginBottom: 10 },

  // XP Row
  xpRow: { flexDirection: 'row', gap: 10, marginBottom: 24 },
  xpCard: { flex: 1.5, justifyContent: 'space-between' },
  xpValue: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 28,
    lineHeight: 34,
    color: Colors.text,
    letterSpacing: -0.8,
    marginVertical: 6,
  },
  xpBarTrack: {
    height: 4,
    backgroundColor: Colors.border,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 8,
  },
  xpBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  lvlRankCol: { flex: 1, gap: 10 },
  lvlCard: { flex: 1, justifyContent: 'center' },
  lvlValue: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 24,
    lineHeight: 30,
    color: Colors.text,
    marginTop: 4,
  },
  rankValue: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 15,
    lineHeight: 20,
    marginTop: 4,
  },

  // Streak
  streakRow: { flexDirection: 'row', gap: 8 },
  streakCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  streakNum: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 24,
    lineHeight: 28,
    color: Colors.text,
  },
  streakSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },

  // Weekly
  weeklyRow: { flexDirection: 'row' },
  expandToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 14,
  },
  topTopics: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
  topicRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  topicTitle: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    color: Colors.text,
    flex: 1,
    marginRight: 8,
  },

  // XP Guide
  xpGuideGrid: { gap: 10 },
  xpGuideCard: { gap: 0 },
  guideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  xpRule: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  xpAction: {
    flex: 1,
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    color: Colors.textMuted,
  },
  xpAmount: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
  },
});

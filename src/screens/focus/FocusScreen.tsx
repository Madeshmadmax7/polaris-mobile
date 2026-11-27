/**
 * FocusScreen — Full Pomodoro Focus Timer + Native Android Focus Shield
 * - Animated circular SVG progress ring
 * - Preset selector (25m / 50m / 90m / 5m)
 * - Triggers backend focus-session/start & stop (PC extension + desktop sync)
 * - Activates native PolarisFocusService shield overlay over blocked Android apps
 * - Tracks AppState switches / away time & logs completed/stopped sessions
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Animated,
  AppState,
  AppStateStatus,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { Colors, Radius, Typography } from '../../theme';
import PolarisText from '../../components/PolarisText';
import PolarisCard from '../../components/PolarisCard';
import ShieldAppsModal from '../../components/ShieldAppsModal';
import { productivity } from '../../api';
import { FOCUS_PRESETS } from '../../types';
import PolarisUsage, { isPolarisUsageAvailable } from '../../../modules/polaris-usage/src';
import { resolveEffectiveBlockedPackages } from '../../services/appClassifier';
import { logFocusSessionActivity } from '../../services/usageTracker';

const CIRCLE_RADIUS = 90;
const CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;

export default function FocusScreen() {
  const [selectedPreset, setSelectedPreset] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState(FOCUS_PRESETS[0].seconds);
  const [totalTime, setTotalTime] = useState(FOCUS_PRESETS[0].seconds);
  const [isRunning, setIsRunning] = useState(false);
  const [blockingActive, setBlockingActive] = useState(false);
  const [nativeShieldActive, setNativeShieldActive] = useState(false);
  const [blockedCount, setBlockedCount] = useState(0);
  const [hasUsagePerm, setHasUsagePerm] = useState(false);
  const [hasOverlayPerm, setHasOverlayPerm] = useState(false);
  const [shieldModalOpen, setShieldModalOpen] = useState(false);
  const [sessionsCompleted, setSessionsCompleted] = useState(0);
  const [isComplete, setIsComplete] = useState(false);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const sessionStartTimeRef = useRef<number | null>(null);
  const awayStartRef = useRef<number | null>(null);
  const awaySecondsRef = useRef(0);
  const appSwitchesRef = useRef(0);

  const refreshShieldPermissions = useCallback(async () => {
    if (!isPolarisUsageAvailable || !PolarisUsage) return;
    try {
      const [usage, overlay, apps] = await Promise.all([
        PolarisUsage.hasUsagePermission(),
        PolarisUsage.hasOverlayPermission(),
        PolarisUsage.getInstalledApps(),
      ]);
      setHasUsagePerm(usage);
      setHasOverlayPerm(overlay);
      const blocked = await resolveEffectiveBlockedPackages(apps);
      setBlockedCount(blocked.length);
    } catch {}
  }, []);

  useEffect(() => {
    refreshShieldPermissions();
  }, [refreshShieldPermissions]);

  // Monitor AppState: track away switches during focus + re-check permissions on resume
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        refreshShieldPermissions();
        if (isRunning && awayStartRef.current) {
          const delta = Math.round((Date.now() - awayStartRef.current) / 1000);
          if (delta > 0) awaySecondsRef.current += delta;
          awayStartRef.current = null;
        }
      } else if (isRunning && (nextState === 'background' || nextState === 'inactive')) {
        if (!awayStartRef.current) {
          awayStartRef.current = Date.now();
          appSwitchesRef.current += 1;
        }
      }
    });
    return () => sub.remove();
  }, [isRunning, refreshShieldPermissions]);

  // Pulsing dot animation while running
  useEffect(() => {
    if (isRunning) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.6, duration: 900, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
        ])
      ).start();
    } else {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(1);
    }
  }, [isRunning]);

  const notifyStart = useCallback(
    async (mins: number) => {
      sessionStartTimeRef.current = Date.now();
      awayStartRef.current = null;
      awaySecondsRef.current = 0;
      appSwitchesRef.current = 0;

      // 1. Trigger native Android Focus Shield if built with polaris-usage + permissions
      if (isPolarisUsageAvailable && PolarisUsage) {
        try {
          const [usage, overlay] = await Promise.all([
            PolarisUsage.hasUsagePermission(),
            PolarisUsage.hasOverlayPermission(),
          ]);
          if (usage && overlay) {
            const apps = await PolarisUsage.getInstalledApps();
            const blocked = await resolveEffectiveBlockedPackages(apps);
            setBlockedCount(blocked.length);
            if (blocked.length > 0) {
              await PolarisUsage.startFocusShield(
                blocked,
                mins,
                FOCUS_PRESETS[selectedPreset].label
              );
              setNativeShieldActive(true);
            }
          }
        } catch {}
      }

      // 2. Notify Polaris backend (PC extension + desktop agent)
      try {
        await productivity.startFocusSession(mins, FOCUS_PRESETS[selectedPreset].label);
        setBlockingActive(true);
      } catch {}
    },
    [selectedPreset]
  );

  const notifyStop = useCallback(
    async (completed = false) => {
      if (isPolarisUsageAvailable && PolarisUsage) {
        try {
          await PolarisUsage.stopFocusShield();
        } catch {}
      }
      setNativeShieldActive(false);

      // Flush Focus Session & AppState away switches to /api/tracking/batch
      if (sessionStartTimeRef.current) {
        const elapsed = completed
          ? FOCUS_PRESETS[selectedPreset].seconds
          : Math.round((Date.now() - sessionStartTimeRef.current) / 1000);
        sessionStartTimeRef.current = null;

        logFocusSessionActivity({
          durationSeconds: Math.max(elapsed - awaySecondsRef.current, 0),
          presetLabel: FOCUS_PRESETS[selectedPreset].description,
          awaySeconds: awaySecondsRef.current,
          appSwitches: appSwitchesRef.current,
        }).catch(() => {});
      }

      try {
        await productivity.stopFocusSession();
      } catch {}
      setBlockingActive(false);
    },
    [selectedPreset]
  );

  // Countdown
  useEffect(() => {
    if (isRunning && timeRemaining > 0) {
      intervalRef.current = setInterval(() => {
        setTimeRemaining((prev) => {
          if (prev <= 1) {
            clearInterval(intervalRef.current!);
            setIsRunning(false);
            setIsComplete(true);
            setSessionsCompleted((s) => s + 1);
            notifyStop(true);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isRunning, timeRemaining, notifyStop]);

  const selectPreset = (idx: number) => {
    if (isRunning) notifyStop(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedPreset(idx);
    setTimeRemaining(FOCUS_PRESETS[idx].seconds);
    setTotalTime(FOCUS_PRESETS[idx].seconds);
    setIsRunning(false);
    setIsComplete(false);
  };

  const toggleTimer = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (isComplete) {
      setTimeRemaining(FOCUS_PRESETS[selectedPreset].seconds);
      setTotalTime(FOCUS_PRESETS[selectedPreset].seconds);
      setIsComplete(false);
      setIsRunning(true);
      notifyStart(Math.ceil(FOCUS_PRESETS[selectedPreset].seconds / 60));
      return;
    }
    const next = !isRunning;
    setIsRunning(next);
    if (next) {
      notifyStart(Math.ceil(FOCUS_PRESETS[selectedPreset].seconds / 60));
    } else {
      notifyStop(false);
    }
  };

  const resetTimer = () => {
    if (isRunning) notifyStop(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (intervalRef.current) clearInterval(intervalRef.current);
    setIsRunning(false);
    setIsComplete(false);
    setTimeRemaining(FOCUS_PRESETS[selectedPreset].seconds);
    setTotalTime(FOCUS_PRESETS[selectedPreset].seconds);
  };

  const minutes = Math.floor(timeRemaining / 60);
  const seconds = timeRemaining % 60;
  const progress = totalTime > 0 ? (totalTime - timeRemaining) / totalTime : 0;
  const strokeDashoffset = CIRCUMFERENCE * (1 - progress);
  const ringColor = isComplete ? Colors.green : isRunning ? Colors.text : Colors.zinc700;

  const shieldReady = isPolarisUsageAvailable && hasUsagePerm && hasOverlayPerm;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerDot} />
          <PolarisText variant="micro" dim tracking="widest">
            Focus / Timer / Protocol
          </PolarisText>
        </View>
        <PolarisText variant="h1" style={styles.title}>
          Focus <PolarisText style={styles.titleBold}>Session</PolarisText>
        </PolarisText>
        <PolarisText variant="caption" dim style={styles.subtitle}>
          Deep work mode with real-time distraction blocking across PC & phone.
        </PolarisText>

        {/* Circular Timer */}
        <View style={styles.timerContainer}>
          <Svg width={220} height={220} style={styles.svg}>
            <Circle
              cx={110}
              cy={110}
              r={CIRCLE_RADIUS}
              fill="none"
              stroke={Colors.white05}
              strokeWidth={6}
            />
            <Circle
              cx={110}
              cy={110}
              r={CIRCLE_RADIUS}
              fill="none"
              stroke={ringColor}
              strokeWidth={6}
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={strokeDashoffset}
              rotation="-90"
              origin="110, 110"
            />
          </Svg>

          <View style={styles.timerInner}>
            {isComplete ? (
              <PolarisText style={[styles.checkmark, { color: Colors.green }]}>
                ✓
              </PolarisText>
            ) : (
              <>
                <PolarisText style={styles.timerDigits}>
                  {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
                </PolarisText>
                <PolarisText variant="micro" dim>
                  {FOCUS_PRESETS[selectedPreset].description}
                </PolarisText>
              </>
            )}
          </View>

          {isRunning && (
            <Animated.View
              style={[
                styles.pulseRing,
                { transform: [{ scale: pulseAnim }], borderColor: `${Colors.green}30` },
              ]}
            />
          )}
        </View>

        {/* Status dot */}
        <View style={styles.statusRow}>
          <Animated.View
            style={[
              styles.statusDot,
              {
                backgroundColor: isRunning
                  ? Colors.green
                  : blockingActive
                  ? '#fbbf24'
                  : Colors.zinc800,
                transform: [{ scale: isRunning ? pulseAnim : 1 }],
              },
            ]}
          />
          <PolarisText
            variant="micro"
            style={{ color: isRunning ? Colors.green : Colors.textFaint }}
          >
            {isRunning ? 'Focusing' : isComplete ? 'Complete' : 'Idle'}
          </PolarisText>
        </View>

        {/* Preset Selector */}
        <View style={styles.presetsContainer}>
          <PolarisCard variant="ghost" padding={6} style={styles.presetsCard}>
            <View style={styles.presets}>
              {FOCUS_PRESETS.map((preset, idx) => (
                <TouchableOpacity
                  key={idx}
                  onPress={() => selectPreset(idx)}
                  disabled={isRunning}
                  style={[
                    styles.presetBtn,
                    selectedPreset === idx && styles.presetBtnActive,
                    isRunning && selectedPreset !== idx && styles.presetBtnDisabled,
                  ]}
                >
                  <PolarisText
                    variant="micro"
                    style={{
                      color: selectedPreset === idx ? Colors.text : Colors.textFaint,
                      letterSpacing: 1,
                    }}
                  >
                    {preset.label}
                  </PolarisText>
                </TouchableOpacity>
              ))}
            </View>
          </PolarisCard>
        </View>

        {/* Controls */}
        <View style={styles.controls}>
          <TouchableOpacity style={styles.resetBtn} onPress={resetTimer}>
            <PolarisText style={{ color: Colors.textFaint, fontSize: 18 }}>↺</PolarisText>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.mainBtn, isRunning && styles.mainBtnRunning]}
            onPress={toggleTimer}
          >
            <PolarisText
              style={[
                styles.mainBtnText,
                { color: isRunning ? Colors.text : Colors.bg },
              ]}
            >
              {isComplete ? 'Again' : isRunning ? '⏸  Pause' : '▶  Start'}
            </PolarisText>
          </TouchableOpacity>
        </View>

        {/* Blocking Status */}
        <View
          style={[
            styles.blockingBadge,
            (blockingActive || nativeShieldActive) && styles.blockingBadgeActive,
          ]}
        >
          <PolarisText
            variant="micro"
            style={{
              color: blockingActive || nativeShieldActive ? Colors.green : Colors.textFaint,
              letterSpacing: 1,
            }}
          >
            {nativeShieldActive
              ? `🛡  Phone (${blockedCount} apps) + PC Blocked`
              : blockingActive
              ? '🛡  PC Sites Blocked'
              : '⊘  No Active Blocking'}
          </PolarisText>
        </View>

        {/* Phone Shield Controls */}
        <TouchableOpacity
          style={styles.shieldBtn}
          onPress={() => {
            if (isPolarisUsageAvailable && !hasUsagePerm) {
              PolarisUsage?.requestUsagePermission();
            } else if (isPolarisUsageAvailable && !hasOverlayPerm) {
              PolarisUsage?.requestOverlayPermission();
            } else {
              setShieldModalOpen(true);
            }
          }}
        >
          <PolarisText variant="micro" dim style={{ letterSpacing: 1 }}>
            {!isPolarisUsageAvailable
              ? '⚙  App Blocking Requires Dev Build APK'
              : !hasUsagePerm
              ? '🔓  Grant Usage Access for Phone Shield'
              : !hasOverlayPerm
              ? '🔓  Grant Overlay Permission for Blocking'
              : `🛡  Configure Phone Shield (${blockedCount} apps) →`}
          </PolarisText>
        </TouchableOpacity>

        {shieldReady && (
          <View style={styles.sessionCount}>
            <PolarisText variant="micro" faint>
              Android Usage + Shield active
            </PolarisText>
          </View>
        )}

        {/* Session Counter */}
        {sessionsCompleted > 0 && (
          <View style={styles.sessionCount}>
            <PolarisText variant="micro" faint>
              ☕  {sessionsCompleted} session{sessionsCompleted !== 1 ? 's' : ''} today
            </PolarisText>
          </View>
        )}

        {/* Info Cards */}
        <View style={styles.infoGrid}>
          {[
            { label: 'Sprint Focus', duration: '25 min', note: 'Pomodoro standard' },
            { label: 'Deep Work', duration: '50 min', note: 'High output block' },
            { label: 'Ultra Focus', duration: '90 min', note: 'Full flow state' },
            { label: 'Quick Break', duration: '5 min', note: 'Reset & recharge' },
          ].map((item, i) => (
            <PolarisCard key={i} variant="ghost" padding={16} style={styles.infoCard}>
              <PolarisText variant="micro" dim>
                {item.label}
              </PolarisText>
              <PolarisText style={styles.infoDuration}>{item.duration}</PolarisText>
              <PolarisText variant="caption" faint>
                {item.note}
              </PolarisText>
            </PolarisCard>
          ))}
        </View>
      </ScrollView>

      <ShieldAppsModal
        visible={shieldModalOpen}
        onClose={() => setShieldModalOpen(false)}
        onSaved={(count) => setBlockedCount(count)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  scroll: { flex: 1 },
  container: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 48,
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    marginBottom: 12,
  },
  headerDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.textFaint,
  },
  title: {
    alignSelf: 'flex-start',
    marginBottom: 4,
  },
  titleBold: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: Typography.xxxl,
    color: Colors.text,
  },
  subtitle: {
    alignSelf: 'flex-start',
    marginBottom: 32,
    maxWidth: 300,
  },
  timerContainer: {
    width: 220,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    position: 'relative',
  },
  svg: { position: 'absolute' },
  timerInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  timerDigits: {
    fontFamily: 'Outfit_300Light',
    fontSize: 42,
    color: Colors.text,
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  checkmark: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 36,
  },
  pulseRing: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    borderWidth: 1,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 28,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  presetsContainer: { width: '100%', marginBottom: 24 },
  presetsCard: { width: '100%' },
  presets: {
    flexDirection: 'row',
    gap: 4,
  },
  presetBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.full,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  presetBtnActive: {
    backgroundColor: Colors.white10,
    borderColor: Colors.border,
  },
  presetBtnDisabled: { opacity: 0.3 },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
    width: '100%',
  },
  resetBtn: {
    width: 48,
    height: 48,
    borderRadius: Radius.md,
    backgroundColor: Colors.white05,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainBtn: {
    flex: 1,
    height: 48,
    borderRadius: Radius.md,
    backgroundColor: Colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainBtnRunning: {
    backgroundColor: Colors.white10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  mainBtnText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  blockingBadge: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.white05,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    marginBottom: 8,
    width: '100%',
    alignItems: 'center',
  },
  blockingBadgeActive: {
    backgroundColor: 'rgba(34,197,94,0.06)',
    borderColor: 'rgba(34,197,94,0.15)',
  },
  shieldBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bgCard,
    marginBottom: 12,
    width: '100%',
    alignItems: 'center',
  },
  sessionCount: {
    marginBottom: 16,
    marginTop: 2,
  },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    width: '100%',
    marginTop: 8,
  },
  infoCard: {
    minWidth: '47%',
    flex: 1,
    gap: 4,
  },
  infoDuration: {
    fontFamily: 'Outfit_300Light',
    fontSize: 22,
    color: Colors.text,
    letterSpacing: -0.5,
  },
});

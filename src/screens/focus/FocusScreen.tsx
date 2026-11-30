/**
 * FocusScreen — Strict Focus Timer + Persistent Android Allowlist Shield
 * - Restores active Focus Shield timer from native SharedPreferences even after app swipe-close
 * - Strict Allowlist Mode: Only WhatsApp, Teams, Phone, Camera + chosen essential apps stay accessible;
 *   all other apps stay locked until the timer expires
 * - Uses crisp lucide-react-native icons and zero-overlap layout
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
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import {
  Check,
  RotateCcw,
  Play,
  Square,
  ShieldCheck,
  ShieldOff,
  Lock,
  SlidersHorizontal,
  Coffee,
  ChevronRight,
  AlertCircle,
} from 'lucide-react-native';
import { Colors, Radius, Typography } from '../../theme';
import PolarisText from '../../components/PolarisText';
import PolarisCard from '../../components/PolarisCard';
import ShieldAppsModal from '../../components/ShieldAppsModal';
import { productivity } from '../../api';
import { FOCUS_PRESETS } from '../../types';
import PolarisUsage, { isPolarisUsageAvailable } from '../../../modules/polaris-usage/src';
import { resolveEffectiveFocusAllowedPackages } from '../../services/appClassifier';
import { logFocusSessionActivity } from '../../services/usageTracker';

const CIRCLE_RADIUS = 88;
const CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;

export default function FocusScreen() {
  const [selectedPreset, setSelectedPreset] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState(FOCUS_PRESETS[0].seconds);
  const [totalTime, setTotalTime] = useState(FOCUS_PRESETS[0].seconds);
  const [isRunning, setIsRunning] = useState(false);
  const [blockingActive, setBlockingActive] = useState(false);
  const [nativeShieldActive, setNativeShieldActive] = useState(false);
  const [allowedCount, setAllowedCount] = useState(0);
  const [allowedPreview, setAllowedPreview] = useState<string>('WhatsApp · Teams · Phone · Camera');
  const [hasUsagePerm, setHasUsagePerm] = useState(false);
  const [hasOverlayPerm, setHasOverlayPerm] = useState(false);
  const [shieldModalOpen, setShieldModalOpen] = useState(false);
  const [sessionsCompleted, setSessionsCompleted] = useState(0);
  const [isComplete, setIsComplete] = useState(false);
  const [blockedAttempts, setBlockedAttempts] = useState(0);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const endTimeMsRef = useRef<number | null>(null);
  const nativeShieldActiveRef = useRef(false);
  const sessionStartTimeRef = useRef<number | null>(null);
  const awayStartRef = useRef<number | null>(null);
  const awaySecondsRef = useRef(0);
  const appSwitchesRef = useRef(0);

  const syncWithNativeShield = useCallback(async () => {
    if (!isPolarisUsageAvailable || !PolarisUsage) return;
    try {
      const [usage, overlay, apps, status] = await Promise.all([
        PolarisUsage.hasUsagePermission(),
        PolarisUsage.hasOverlayPermission(),
        PolarisUsage.getInstalledApps(),
        PolarisUsage.getFocusShieldStatus(),
      ]);

      setHasUsagePerm(usage);
      setHasOverlayPerm(overlay);

      const allowedPkgs = await resolveEffectiveFocusAllowedPackages(apps);
      setAllowedCount(allowedPkgs.length);

      const allowedNames = apps
        .filter((a) => allowedPkgs.includes(a.packageName))
        .slice(0, 4)
        .map((a) => a.appName);
      if (allowedNames.length > 0) {
        const extra = allowedPkgs.length > allowedNames.length ? ` +${allowedPkgs.length - allowedNames.length}` : '';
        setAllowedPreview(`${allowedNames.join(' · ')}${extra}`);
      } else {
        setAllowedPreview('Only Polaris & Phone Calls');
      }

      // Restore live Focus Shield session if still active in native service (e.g. after app swipe-close)
      if (status.active && status.remainingSeconds > 0) {
        endTimeMsRef.current = status.endTimeMs > 0
          ? status.endTimeMs
          : Date.now() + status.remainingSeconds * 1000;
        sessionStartTimeRef.current = status.startTimeMs > 0 ? status.startTimeMs : Date.now();
        nativeShieldActiveRef.current = true;
        setTotalTime(Math.max(status.totalSeconds || FOCUS_PRESETS[0].seconds, status.remainingSeconds));
        setTimeRemaining(status.remainingSeconds);
        setIsRunning(true);
        setIsComplete(false);
        setNativeShieldActive(true);
        setBlockingActive(true);
        setBlockedAttempts(status.blockedAttempts || 0);
      } else {
        setBlockedAttempts(status.blockedAttempts || 0);
        if (nativeShieldActiveRef.current && !status.active) {
          // Native timer expired while app was closed/backgrounded
          nativeShieldActiveRef.current = false;
          setNativeShieldActive(false);
          setBlockingActive(false);
          setIsRunning(false);
          endTimeMsRef.current = null;
          setTimeRemaining(0);
          setIsComplete(true);
        }
      }
    } catch {}
  }, []);

  useFocusEffect(
    useCallback(() => {
      syncWithNativeShield();
    }, [syncWithNativeShield])
  );

  // Monitor AppState: restore native countdown + track switches during focus
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        syncWithNativeShield();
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
  }, [isRunning, syncWithNativeShield]);

  // Pulsing status animation while running
  useEffect(() => {
    if (isRunning) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.35, duration: 900, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
        ])
      ).start();
    } else {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(1);
    }
  }, [isRunning, pulseAnim]);

  const notifyStart = useCallback(
    async (mins: number) => {
      const now = Date.now();
      sessionStartTimeRef.current = now;
      endTimeMsRef.current = now + mins * 60_000;
      awayStartRef.current = null;
      awaySecondsRef.current = 0;
      appSwitchesRef.current = 0;

      // 1. Trigger native Android Strict Allowlist Shield
      if (isPolarisUsageAvailable && PolarisUsage) {
        try {
          const [usage, overlay] = await Promise.all([
            PolarisUsage.hasUsagePermission(),
            PolarisUsage.hasOverlayPermission(),
          ]);
          if (usage && overlay) {
            const apps = await PolarisUsage.getInstalledApps();
            const allowedPkgs = await resolveEffectiveFocusAllowedPackages(apps);
            setAllowedCount(allowedPkgs.length);
            await PolarisUsage.startFocusShield(
              allowedPkgs,
              mins,
              FOCUS_PRESETS[selectedPreset].label,
              'allowlist'
            );
            nativeShieldActiveRef.current = true;
            setNativeShieldActive(true);
          } else {
            Alert.alert(
              'Permissions Needed for App Lock',
              'Grant Usage Access and Draw Over Apps permissions so Focus Mode can lock non-essential apps even if Polaris is swiped closed.'
            );
          }
        } catch {}
      }

      // 2. Notify Polaris backend
      try {
        await productivity.startFocusSession(mins, FOCUS_PRESETS[selectedPreset].label);
        setBlockingActive(true);
      } catch {}
    },
    [selectedPreset]
  );

  const notifyStop = useCallback(
    async (completed = false) => {
      endTimeMsRef.current = null;
      if (isPolarisUsageAvailable && PolarisUsage) {
        try {
          await PolarisUsage.stopFocusShield();
        } catch {}
      }
      nativeShieldActiveRef.current = false;
      setNativeShieldActive(false);

      if (sessionStartTimeRef.current) {
        const elapsed = completed
          ? Math.max(totalTime, 60)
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
    [selectedPreset, totalTime]
  );

  // Wall-clock accurate countdown
  useEffect(() => {
    if (!isRunning) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      return;
    }

    if (!endTimeMsRef.current) {
      endTimeMsRef.current = Date.now() + timeRemaining * 1000;
    }

    intervalRef.current = setInterval(() => {
      const target = endTimeMsRef.current;
      if (!target) return;
      const secsLeft = Math.ceil((target - Date.now()) / 1000);
      if (secsLeft <= 0) {
        clearInterval(intervalRef.current!);
        setTimeRemaining(0);
        setIsRunning(false);
        setIsComplete(true);
        setSessionsCompleted((s) => s + 1);
        notifyStop(true);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else {
        setTimeRemaining(secsLeft);
      }
    }, 500);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isRunning, notifyStop]);

  const selectPreset = (idx: number) => {
    if (isRunning) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedPreset(idx);
    setTimeRemaining(FOCUS_PRESETS[idx].seconds);
    setTotalTime(FOCUS_PRESETS[idx].seconds);
    setIsComplete(false);
  };

  const confirmEarlyStop = (onConfirm: () => void) => {
    Alert.alert(
      'End Focus Session Early?',
      'Strict Focus Mode is locking non-essential apps. Ending now will unlock all phone apps.',
      [
        { text: 'Keep Focusing', style: 'cancel' },
        { text: 'End & Unlock', style: 'destructive', onPress: onConfirm },
      ]
    );
  };

  const handleMainButton = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (isComplete) {
      const secs = FOCUS_PRESETS[selectedPreset].seconds;
      setTimeRemaining(secs);
      setTotalTime(secs);
      setIsComplete(false);
      setIsRunning(true);
      notifyStart(Math.ceil(secs / 60));
      return;
    }

    if (isRunning) {
      confirmEarlyStop(() => {
        setIsRunning(false);
        notifyStop(false);
        const secs = FOCUS_PRESETS[selectedPreset].seconds;
        setTimeRemaining(secs);
        setTotalTime(secs);
      });
    } else {
      setIsRunning(true);
      notifyStart(Math.ceil(timeRemaining / 60));
    }
  };

  const handleReset = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (isRunning) {
      confirmEarlyStop(() => {
        setIsRunning(false);
        notifyStop(false);
        const secs = FOCUS_PRESETS[selectedPreset].seconds;
        setTimeRemaining(secs);
        setTotalTime(secs);
        setIsComplete(false);
      });
      return;
    }
    setIsComplete(false);
    setTimeRemaining(FOCUS_PRESETS[selectedPreset].seconds);
    setTotalTime(FOCUS_PRESETS[selectedPreset].seconds);
  };

  const minutes = Math.floor(timeRemaining / 60);
  const seconds = timeRemaining % 60;
  const progress = totalTime > 0 ? Math.min(Math.max((totalTime - timeRemaining) / totalTime, 0), 1) : 0;
  const strokeDashoffset = CIRCUMFERENCE * (1 - progress);
  const ringColor = isComplete ? Colors.green : isRunning ? Colors.text : Colors.zinc700;
  const shieldReady = isPolarisUsageAvailable && hasUsagePerm && hasOverlayPerm;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.headerBlock}>
          <View style={styles.headerTag}>
            <View style={styles.headerDot} />
            <PolarisText variant="micro" dim>
              Focus / Protocol
            </PolarisText>
          </View>
          <PolarisText variant="h1" style={{ marginTop: 6 }}>
            Focus <PolarisText style={styles.titleBold}>Session</PolarisText>
          </PolarisText>
          <PolarisText variant="caption" dim style={{ marginTop: 4 }}>
            Only essential apps remain accessible until your timer completes.
          </PolarisText>
        </View>

        {/* Circular Timer */}
        <View style={styles.timerContainer}>
          {isRunning && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.pulseRing,
                { transform: [{ scale: pulseAnim }], borderColor: `${Colors.green}35` },
              ]}
            />
          )}

          <Svg width={212} height={212} style={styles.svg}>
            <Circle
              cx={106}
              cy={106}
              r={CIRCLE_RADIUS}
              fill="none"
              stroke={Colors.white05}
              strokeWidth={6}
            />
            <Circle
              cx={106}
              cy={106}
              r={CIRCLE_RADIUS}
              fill="none"
              stroke={ringColor}
              strokeWidth={6}
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={strokeDashoffset}
              rotation="-90"
              origin="106, 106"
            />
          </Svg>

          <View style={styles.timerInner}>
            {isComplete ? (
              <Check size={40} color={Colors.greenBright} strokeWidth={2.5} />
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
        </View>

        {/* Live Status Row */}
        <View style={styles.statusRow}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: isRunning
                  ? Colors.greenBright
                  : isComplete
                  ? Colors.green
                  : Colors.zinc700,
              },
            ]}
          />
          <PolarisText
            variant="micro"
            style={{ color: isRunning ? Colors.greenBright : Colors.textDim }}
          >
            {isRunning
              ? nativeShieldActive
                ? 'Strict Shield Active · Runs Even If Swiped'
                : 'Focus Timer Running'
              : isComplete
              ? 'Session Complete'
              : 'Ready to Focus'}
          </PolarisText>
        </View>

        {/* Preset Selector */}
        <PolarisCard variant="ghost" padding={5} style={styles.presetsCard}>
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
                    color: selectedPreset === idx ? Colors.text : Colors.textDim,
                  }}
                >
                  {preset.label}
                </PolarisText>
              </TouchableOpacity>
            ))}
          </View>
        </PolarisCard>

        {/* Controls */}
        <View style={styles.controls}>
          <TouchableOpacity style={styles.resetBtn} onPress={handleReset}>
            <RotateCcw size={18} color={Colors.textMuted} strokeWidth={1.9} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.mainBtn, isRunning && styles.mainBtnRunning]}
            onPress={handleMainButton}
          >
            {isComplete ? (
              <View style={styles.btnInner}>
                <RotateCcw size={15} color={Colors.bg} strokeWidth={2.2} />
                <PolarisText style={[styles.mainBtnText, { color: Colors.bg }]}>
                  Start Again
                </PolarisText>
              </View>
            ) : isRunning ? (
              <View style={styles.btnInner}>
                <Square size={14} color={Colors.red} fill={Colors.red} />
                <PolarisText style={[styles.mainBtnText, { color: Colors.text }]}>
                  End Focus
                </PolarisText>
              </View>
            ) : (
              <View style={styles.btnInner}>
                <Play size={15} color={Colors.bg} fill={Colors.bg} />
                <PolarisText style={[styles.mainBtnText, { color: Colors.bg }]}>
                  Start Strict Focus
                </PolarisText>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Shield Status Pill */}
        <View
          style={[
            styles.blockingBadge,
            (blockingActive || nativeShieldActive) && styles.blockingBadgeActive,
          ]}
        >
          {blockingActive || nativeShieldActive ? (
            <ShieldCheck size={16} color={Colors.greenBright} />
          ) : (
            <ShieldOff size={16} color={Colors.textDim} />
          )}
          <PolarisText
            variant="micro"
            style={{
              flex: 1,
              color: blockingActive || nativeShieldActive ? Colors.greenBright : Colors.textDim,
            }}
            numberOfLines={2}
          >
            {nativeShieldActive
              ? `Strict Allowlist Active · ${allowedCount} essential apps allowed · ${blockedAttempts} blocked`
              : blockingActive
              ? 'PC Sites Blocked'
              : 'All Phone Apps Unlocked'}
          </PolarisText>
        </View>

        {/* Strict Allowlist Configuration Card */}
        <TouchableOpacity
          style={styles.allowCard}
          activeOpacity={0.8}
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
          <View style={styles.allowCardLeft}>
            <View style={styles.allowIconBox}>
              {!shieldReady && isPolarisUsageAvailable ? (
                <AlertCircle size={18} color={Colors.orange} />
              ) : (
                <SlidersHorizontal size={18} color={Colors.text} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <PolarisText variant="label" numberOfLines={1}>
                {!isPolarisUsageAvailable
                  ? 'Strict App Lock (Dev/Release APK)'
                  : !hasUsagePerm
                  ? 'Grant Usage Access Permission'
                  : !hasOverlayPerm
                  ? 'Grant Overlay Permission'
                  : `Allowed During Focus (${allowedCount})`}
              </PolarisText>
              <PolarisText variant="caption" dim numberOfLines={1} style={{ marginTop: 2 }}>
                {!isPolarisUsageAvailable
                  ? 'Install Android APK to lock non-essential apps'
                  : !hasUsagePerm
                  ? 'Required to detect foreground apps'
                  : !hasOverlayPerm
                  ? 'Required to display lock screen over apps'
                  : allowedPreview}
              </PolarisText>
            </View>
          </View>
          <ChevronRight size={18} color={Colors.textDim} />
        </TouchableOpacity>

        {sessionsCompleted > 0 && (
          <View style={styles.sessionCount}>
            <Coffee size={14} color={Colors.textDim} />
            <PolarisText variant="micro" dim>
              {sessionsCompleted} session{sessionsCompleted !== 1 ? 's' : ''} completed today
            </PolarisText>
          </View>
        )}

        {/* Preset Guide (Clean 2x2 non-wrapping rows) */}
        <View style={styles.infoGrid}>
          <View style={styles.infoRow}>
            <PolarisCard variant="ghost" padding={14} style={styles.infoCard}>
              <View style={styles.infoCardTop}>
                <PolarisText variant="micro" dim>Sprint</PolarisText>
                <Lock size={12} color={Colors.textDim} />
              </View>
              <PolarisText style={styles.infoDuration}>25 min</PolarisText>
              <PolarisText variant="caption" faint>Pomodoro block</PolarisText>
            </PolarisCard>
            <PolarisCard variant="ghost" padding={14} style={styles.infoCard}>
              <View style={styles.infoCardTop}>
                <PolarisText variant="micro" dim>Deep Work</PolarisText>
                <Lock size={12} color={Colors.textDim} />
              </View>
              <PolarisText style={styles.infoDuration}>50 min</PolarisText>
              <PolarisText variant="caption" faint>Extended focus</PolarisText>
            </PolarisCard>
          </View>
          <View style={styles.infoRow}>
            <PolarisCard variant="ghost" padding={14} style={styles.infoCard}>
              <View style={styles.infoCardTop}>
                <PolarisText variant="micro" dim>Ultra Focus</PolarisText>
                <Lock size={12} color={Colors.textDim} />
              </View>
              <PolarisText style={styles.infoDuration}>90 min</PolarisText>
              <PolarisText variant="caption" faint>Full flow state</PolarisText>
            </PolarisCard>
            <PolarisCard variant="ghost" padding={14} style={styles.infoCard}>
              <View style={styles.infoCardTop}>
                <PolarisText variant="micro" dim>Quick Test</PolarisText>
                <Lock size={12} color={Colors.textDim} />
              </View>
              <PolarisText style={styles.infoDuration}>5 min</PolarisText>
              <PolarisText variant="caption" faint>Short burst</PolarisText>
            </PolarisCard>
          </View>
        </View>
      </ScrollView>

      <ShieldAppsModal
        visible={shieldModalOpen}
        onClose={() => setShieldModalOpen(false)}
        onSaved={() => syncWithNativeShield()}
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
  headerBlock: {
    width: '100%',
    marginBottom: 24,
  },
  headerTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: Colors.textDim,
  },
  titleBold: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: Typography.xxxl,
    color: Colors.text,
  },
  timerContainer: {
    width: 212,
    height: 212,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    position: 'relative',
  },
  svg: { position: 'absolute' },
  pulseRing: {
    position: 'absolute',
    width: 212,
    height: 212,
    borderRadius: 106,
    borderWidth: 1,
  },
  timerInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 16,
  },
  timerDigits: {
    fontFamily: 'Outfit_300Light',
    fontSize: 42,
    lineHeight: 48,
    color: Colors.text,
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 20,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  presetsCard: {
    width: '100%',
    marginBottom: 16,
  },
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
  presetBtnDisabled: { opacity: 0.35 },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
    width: '100%',
  },
  resetBtn: {
    width: 50,
    height: 50,
    borderRadius: Radius.md,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainBtn: {
    flex: 1,
    height: 50,
    borderRadius: Radius.md,
    backgroundColor: Colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainBtnRunning: {
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  btnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mainBtnText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  blockingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.white05,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    marginBottom: 10,
    width: '100%',
  },
  blockingBadgeActive: {
    backgroundColor: 'rgba(34,197,94,0.08)',
    borderColor: 'rgba(34,197,94,0.25)',
  },
  allowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bgCard,
    marginBottom: 14,
    width: '100%',
  },
  allowCardLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  allowIconBox: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    backgroundColor: Colors.white05,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionCount: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 14,
  },
  infoGrid: {
    width: '100%',
    gap: 10,
    marginTop: 4,
  },
  infoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  infoCard: {
    flex: 1,
    gap: 4,
  },
  infoCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoDuration: {
    fontFamily: 'Outfit_300Light',
    fontSize: 22,
    lineHeight: 28,
    color: Colors.text,
  },
});

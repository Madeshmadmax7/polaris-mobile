/**
 * Profile screen — user info, phone tracking toggle, permissions status, & logout.
 */
import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Power, Server, ShieldCheck, LogOut, SlidersHorizontal } from 'lucide-react-native';
import { Colors, Radius } from '../../src/theme';
import PolarisText from '../../src/components/PolarisText';
import PolarisCard from '../../src/components/PolarisCard';
import ServerConfigModal from '../../src/components/ServerConfigModal';
import { useAuth } from '../../src/context/AuthContext';
import { getCurrentApiBase, subscribeApiBase } from '../../src/api';
import { router, useFocusEffect } from 'expo-router';
import {
  disableMobileTracking,
  enableMobileTracking,
  getTrackingState,
} from '../../src/services/usageTracker';
import PolarisUsage, { isPolarisUsageAvailable } from '../../modules/polaris-usage/src';

export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const [trackingOn, setTrackingOn] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => getCurrentApiBase().url);
  const [serverModalVisible, setServerModalVisible] = useState(false);

  useEffect(() => {
    return subscribeApiBase((url) => setServerUrl(url));
  }, []);

  const loadState = useCallback(async () => {
    const st = await getTrackingState();
    setTrackingOn(st.enabled);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadState();
    }, [loadState])
  );

  const toggleTracking = async (next: boolean) => {
    if (toggling) return;
    setToggling(true);
    try {
      if (next) {
        if (isPolarisUsageAvailable && PolarisUsage) {
          const perm = await PolarisUsage.hasUsagePermission();
          if (!perm) {
            Alert.alert(
              'Usage Access Needed',
              'Grant Usage Access in Android Settings before starting phone tracking.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Open Settings', onPress: () => PolarisUsage?.requestUsagePermission() },
              ]
            );
            return;
          }
        }
        await enableMobileTracking();
        setTrackingOn(true);
      } else {
        const { finalSync } = await disableMobileTracking();
        setTrackingOn(false);
        if (finalSync.status === 'synced') {
          Alert.alert(
            'Tracking Stopped',
            `Synced ${finalSync.appsCount} apps (${Math.round(finalSync.totalSeconds / 60)}m) from this session.`
          );
        }
      }
    } finally {
      setToggling(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await logout();
          router.replace('/auth/login');
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerBlock}>
          <PolarisText variant="h1">Profile</PolarisText>
          <PolarisText variant="caption" dim style={{ marginTop: 4 }}>
            Account & telemetry preferences
          </PolarisText>
        </View>

        <View style={styles.avatarSection}>
          <View style={styles.avatar}>
            <PolarisText style={styles.avatarText}>
              {user?.username?.slice(0, 2).toUpperCase() ?? 'PL'}
            </PolarisText>
          </View>
          <PolarisText variant="h2" style={styles.name}>
            {user?.username}
          </PolarisText>
          <PolarisText variant="caption" dim>
            {user?.email}
          </PolarisText>
        </View>

        {/* On-Demand Tracking Switch */}
        <PolarisCard style={styles.card} padding={18}>
          <View style={styles.toggleRow}>
            <View style={styles.iconPill}>
              <Power size={16} color={trackingOn ? Colors.greenBright : Colors.textDim} />
            </View>
            <View style={{ flex: 1 }}>
              <PolarisText variant="label">Phone Activity Tracking</PolarisText>
              <PolarisText variant="caption" dim style={{ marginTop: 2 }}>
                {trackingOn
                  ? 'Active — logging foreground apps'
                  : 'Off — no background activity recorded'}
              </PolarisText>
            </View>
            <Switch
              value={trackingOn}
              onValueChange={toggleTracking}
              disabled={toggling}
              trackColor={{ false: Colors.zinc800, true: `${Colors.green}70` }}
              thumbColor={trackingOn ? Colors.greenBright : Colors.zinc600}
            />
          </View>
        </PolarisCard>

        {/* Info Card */}
        <PolarisCard style={styles.card} padding={18}>
          <View style={styles.infoRow}>
            <PolarisText variant="micro" dim>Role</PolarisText>
            <View style={styles.roleBadge}>
              <PolarisText variant="micro" style={{ color: Colors.bg, fontSize: 9 }}>
                {user?.role?.toUpperCase()}
              </PolarisText>
            </View>
          </View>
          <View style={styles.infoRow}>
            <PolarisText variant="micro" dim>Member Since</PolarisText>
            <PolarisText style={styles.infoValue}>
              {user?.created_at?.slice(0, 10) ?? '—'}
            </PolarisText>
          </View>
          <View style={[styles.infoRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={14} color={Colors.textDim} />
              <PolarisText variant="micro" dim>Mode</PolarisText>
            </View>
            <PolarisText style={styles.infoValue}>
              {isPolarisUsageAvailable ? 'Native APK' : 'Expo Go'}
            </PolarisText>
          </View>
        </PolarisCard>

        {/* Server Card */}
        <PolarisCard variant="ghost" padding={16} style={styles.card}>
          <View style={styles.serverHeaderRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Server size={14} color={Colors.textDim} />
              <PolarisText variant="micro" dim>Backend Endpoint</PolarisText>
            </View>
            <TouchableOpacity
              style={styles.editServerBtn}
              onPress={() => setServerModalVisible(true)}
            >
              <SlidersHorizontal size={12} color={Colors.text} />
              <PolarisText variant="micro" style={{ fontSize: 9, letterSpacing: 0.6 }}>
                Change
              </PolarisText>
            </TouchableOpacity>
          </View>
          <PolarisText variant="caption" muted numberOfLines={1}>
            {serverUrl}
          </PolarisText>
        </PolarisCard>

        {/* Logout */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <LogOut size={16} color={Colors.textMuted} />
          <PolarisText style={styles.logoutText}>Sign Out</PolarisText>
        </TouchableOpacity>
      </ScrollView>

      <ServerConfigModal
        visible={serverModalVisible}
        onClose={() => setServerModalVisible(false)}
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
    paddingBottom: 36,
  },
  headerBlock: {
    marginBottom: 24,
  },
  avatarSection: {
    alignItems: 'center',
    marginBottom: 24,
  },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  avatarText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 22,
    lineHeight: 28,
    color: Colors.text,
    letterSpacing: 1.5,
  },
  name: { marginBottom: 4 },
  card: {
    width: '100%',
    marginBottom: 12,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconPill: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    backgroundColor: Colors.white05,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  roleBadge: {
    backgroundColor: Colors.text,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  infoValue: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 13,
    color: Colors.text,
  },
  logoutBtn: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 14,
    marginTop: 8,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serverHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  editServerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Colors.white10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  logoutText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
    color: Colors.textMuted,
    letterSpacing: 0.8,
  },
});

/**
 * Profile screen — user info + logout.
 */
import React from 'react';
import { View, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, Radius, Spacing } from '../../src/theme';
import PolarisText from '../../src/components/PolarisText';
import PolarisCard from '../../src/components/PolarisCard';
import { useAuth } from '../../src/context/AuthContext';
import { router } from 'expo-router';

export default function ProfileScreen() {
  const { user, logout } = useAuth();

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure?', [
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
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        {/* Header */}
        <PolarisText variant="h1" style={{ marginBottom: 4 }}>Profile</PolarisText>
        <PolarisText variant="caption" dim style={{ marginBottom: 32 }}>
          Account & settings
        </PolarisText>

        {/* Avatar placeholder */}
        <View style={styles.avatar}>
          <PolarisText style={styles.avatarText}>
            {user?.username?.slice(0, 2).toUpperCase() ?? 'PL'}
          </PolarisText>
        </View>
        <PolarisText variant="h2" style={styles.name}>{user?.username}</PolarisText>
        <PolarisText variant="caption" dim style={styles.email}>{user?.email}</PolarisText>

        {/* Info Card */}
        <PolarisCard style={styles.infoCard} padding={20}>
          <View style={styles.infoRow}>
            <PolarisText variant="micro" dim>Role</PolarisText>
            <View style={styles.roleBadge}>
              <PolarisText variant="micro" style={{ color: Colors.bg }}>
                {user?.role?.toUpperCase()}
              </PolarisText>
            </View>
          </View>
          <View style={[styles.infoRow, { borderBottomWidth: 0 }]}>
            <PolarisText variant="micro" dim>Member Since</PolarisText>
            <PolarisText style={styles.infoValue}>
              {user?.created_at?.slice(0, 10) ?? '—'}
            </PolarisText>
          </View>
        </PolarisCard>

        {/* API Config note */}
        <PolarisCard variant="ghost" padding={16} style={styles.noteCard}>
          <PolarisText variant="micro" dim style={{ marginBottom: 4 }}>
            Backend Connection
          </PolarisText>
          <PolarisText variant="caption" faint>
            Configured to connect to your local Polaris server.{'\n'}
            Edit <PolarisText style={{ color: Colors.textMuted }}>src/api/index.ts</PolarisText> to set your IP.
          </PolarisText>
        </PolarisCard>

        {/* Logout */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <PolarisText style={styles.logoutText}>Sign Out</PolarisText>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  container: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 20,
    alignItems: 'center',
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  avatarText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 24,
    color: Colors.text,
    letterSpacing: 2,
  },
  name: { marginBottom: 4 },
  email: { marginBottom: 32 },
  infoCard: { width: '100%', marginBottom: 12 },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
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
  noteCard: { width: '100%', marginBottom: 32 },
  logoutBtn: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  logoutText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
    color: Colors.textMuted,
    letterSpacing: 1,
  },
});

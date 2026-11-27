/**
 * Tab navigator — bottom nav with 3 tabs:
 *   Focus | Activity | Analytics
 * Polaris monochrome style: black bg, white active, zinc inactive.
 */
import { Tabs, Redirect } from 'expo-router';
import { useEffect } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, AppState } from 'react-native';
import { Colors } from '../../src/theme';
import { useAuth } from '../../src/context/AuthContext';
import { syncMobileUsage } from '../../src/services/usageTracker';

function TabIcon({
  label,
  emoji,
  focused,
}: {
  label: string;
  emoji: string;
  focused: boolean;
}) {
  return (
    <View style={[tabStyles.iconWrap, focused && tabStyles.iconWrapActive]}>
      <Text style={tabStyles.emoji}>{emoji}</Text>
      <Text
        style={[
          tabStyles.label,
          { color: focused ? Colors.text : Colors.textFaint },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const tabStyles = StyleSheet.create({
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingTop: 4,
  },
  iconWrapActive: {},
  emoji: { fontSize: 20 },
  label: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 8,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
});

export default function TabLayout() {
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!user) return;
    syncMobileUsage().catch(() => {});
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncMobileUsage().catch(() => {});
    });
    return () => sub.remove();
  }, [user]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={Colors.textFaint} />
      </View>
    );
  }

  if (!user) return <Redirect href="/auth/login" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: Colors.bgAlt,
          borderTopColor: Colors.border,
          borderTopWidth: 1,
          height: 72,
          paddingBottom: 8,
          paddingTop: 4,
        },
        tabBarShowLabel: false,
        tabBarActiveTintColor: Colors.text,
        tabBarInactiveTintColor: Colors.textFaint,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Focus',
          tabBarIcon: ({ focused }) => (
            <TabIcon label="Focus" emoji="⏱" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          title: 'Activity',
          tabBarIcon: ({ focused }) => (
            <TabIcon label="Activity" emoji="📊" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="analytics"
        options={{
          title: 'Analytics',
          tabBarIcon: ({ focused }) => (
            <TabIcon label="Analytics" emoji="🔥" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ focused }) => (
            <TabIcon label="Profile" emoji="👤" focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}

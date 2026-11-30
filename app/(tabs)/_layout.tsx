/**
 * Tab navigator — bottom nav with 4 tabs:
 *   Focus | Activity | Analytics | Profile
 * Uses lucide-react-native vector icons and safe-area bottom insets so tabs never overlap nav bar.
 */
import { Tabs, Redirect } from 'expo-router';
import { useEffect } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, AppState } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Timer, Activity, Flame, User } from 'lucide-react-native';
import { Colors } from '../../src/theme';
import { useAuth } from '../../src/context/AuthContext';
import { syncMobileUsage } from '../../src/services/usageTracker';

function TabIcon({
  label,
  Icon,
  focused,
}: {
  label: string;
  Icon: typeof Timer;
  focused: boolean;
}) {
  const color = focused ? Colors.text : Colors.textDim;
  return (
    <View style={tabStyles.iconWrap}>
      <Icon size={20} color={color} strokeWidth={focused ? 2.2 : 1.7} />
      <Text
        numberOfLines={1}
        style={[
          tabStyles.label,
          { color },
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
    gap: 4,
    minWidth: 68,
    paddingTop: 2,
  },
  label: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
    lineHeight: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
});

export default function TabLayout() {
  const { user, loading } = useAuth();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!user) return;
    // syncMobileUsage internally checks if user explicitly turned tracking ON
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

  const bottomPadding = Math.max(insets.bottom, 10);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: Colors.bgAlt,
          borderTopColor: Colors.border,
          borderTopWidth: 1,
          height: 56 + bottomPadding,
          paddingBottom: bottomPadding,
          paddingTop: 8,
        },
        tabBarShowLabel: false,
        tabBarActiveTintColor: Colors.text,
        tabBarInactiveTintColor: Colors.textDim,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Focus',
          tabBarIcon: ({ focused }) => (
            <TabIcon label="Focus" Icon={Timer} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          title: 'Activity',
          tabBarIcon: ({ focused }) => (
            <TabIcon label="Activity" Icon={Activity} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="analytics"
        options={{
          title: 'Analytics',
          tabBarIcon: ({ focused }) => (
            <TabIcon label="Analytics" Icon={Flame} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ focused }) => (
            <TabIcon label="Profile" Icon={User} focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}

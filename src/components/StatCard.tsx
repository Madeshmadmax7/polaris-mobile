/**
 * StatCard — metric tile matching the web AnalyticCard component.
 */
import React, { ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import { Colors, Radius, Shadow, Spacing } from '../theme';
import PolarisText from './PolarisText';

interface Props {
  label: string;
  value: string | number;
  icon?: ReactNode;
  badge?: string;
}

export default function StatCard({ label, value, icon, badge }: Props) {
  const valStr = String(value);
  return (
    <View style={styles.card}>
      {(icon || badge) && (
        <View style={styles.top}>
          {icon ? <View style={styles.iconBox}>{icon}</View> : <View />}
          {badge && (
            <View style={styles.badge}>
              <PolarisText style={styles.badgeText} numberOfLines={1}>
                {badge}
              </PolarisText>
            </View>
          )}
        </View>
      )}
      <PolarisText variant="micro" dim style={styles.label} numberOfLines={2}>
        {label}
      </PolarisText>
      <PolarisText
        style={[
          styles.value,
          valStr.length > 7 && { fontSize: 20, lineHeight: 26 },
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {valStr}
      </PolarisText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    flex: 1,
    justifyContent: 'space-between',
    overflow: 'hidden',
    ...Shadow.card,
  },
  top: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
    gap: 6,
  },
  iconBox: {
    padding: 8,
    backgroundColor: Colors.white05,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: Colors.text,
    borderRadius: Radius.full,
  },
  badgeText: {
    fontSize: 8,
    lineHeight: 11,
    fontFamily: 'Outfit_700Bold',
    color: Colors.bg,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  label: {
    marginBottom: 6,
  },
  value: {
    fontFamily: 'Outfit_300Light',
    fontSize: 28,
    lineHeight: 34,
    color: Colors.text,
    letterSpacing: -0.5,
  },
});

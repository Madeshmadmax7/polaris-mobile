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
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        {icon && <View style={styles.iconBox}>{icon}</View>}
        {badge && (
          <View style={styles.badge}>
            <PolarisText style={styles.badgeText}>{badge}</PolarisText>
          </View>
        )}
      </View>
      <PolarisText variant="micro" dim style={styles.label}>
        {label}
      </PolarisText>
      <PolarisText
        style={[
          styles.value,
          String(value).length > 8 && { fontSize: 22 },
        ]}
      >
        {String(value)}
      </PolarisText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.xxl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xxl,
    flex: 1,
    minWidth: 140,
    overflow: 'hidden',
    ...Shadow.card,
  },
  top: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.lg,
  },
  iconBox: {
    padding: 10,
    backgroundColor: Colors.white05,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: Colors.text,
    borderRadius: Radius.full,
  },
  badgeText: {
    fontSize: 8,
    fontFamily: 'Outfit_700Bold',
    color: Colors.bg,
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  label: {
    marginBottom: 6,
  },
  value: {
    fontFamily: 'Outfit_300Light',
    fontSize: 36,
    color: Colors.text,
    letterSpacing: -1,
  },
});

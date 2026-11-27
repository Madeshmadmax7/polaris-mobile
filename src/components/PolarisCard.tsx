/**
 * PolarisCard — dark glass card matching the web's bg-zinc-900 cards.
 */
import React, { ReactNode } from 'react';
import { View, ViewProps, StyleSheet } from 'react-native';
import { Colors, Radius, Shadow } from '../theme';

interface Props extends ViewProps {
  children: ReactNode;
  variant?: 'default' | 'elevated' | 'ghost';
  padding?: number;
}

export default function PolarisCard({
  children,
  variant = 'default',
  padding = 24,
  style,
  ...rest
}: Props) {
  return (
    <View
      style={[
        styles.base,
        variant === 'elevated' && styles.elevated,
        variant === 'ghost' && styles.ghost,
        { padding },
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadow.card,
  },
  elevated: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.xxl,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadow.elevated,
  },
  ghost: {
    backgroundColor: Colors.glassBg,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
});

/**
 * PolarisText — Outfit font with Polaris design tokens baked in.
 */
import React from 'react';
import { Text, TextProps, StyleSheet } from 'react-native';
import { Colors, Typography } from '../theme';

interface Props extends TextProps {
  variant?:
    | 'display'
    | 'h1'
    | 'h2'
    | 'h3'
    | 'body'
    | 'caption'
    | 'micro'
    | 'label';
  color?: string;
  muted?: boolean;
  dim?: boolean;
  faint?: boolean;
  uppercase?: boolean;
  tracking?: 'widest' | 'wider' | 'wide';
}

export default function PolarisText({
  variant = 'body',
  color,
  muted,
  dim,
  faint,
  uppercase,
  tracking,
  style,
  ...rest
}: Props) {
  const resolvedColor = color
    ?? (muted ? Colors.textMuted : dim ? Colors.textDim : faint ? Colors.textFaint : Colors.text);

  const variantStyle = styles[variant];
  const trackingStyle = tracking
    ? { letterSpacing: Typography[tracking] }
    : {};

  return (
    <Text
      style={[
        variantStyle,
        { color: resolvedColor },
        uppercase && { textTransform: 'uppercase' },
        trackingStyle,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  display: {
    fontFamily: 'Outfit_300Light',
    fontSize: Typography.display,
    letterSpacing: -1,
    color: Colors.text,
  },
  h1: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: Typography.xxxl,
    letterSpacing: -0.5,
    color: Colors.text,
  },
  h2: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: Typography.xxl,
    letterSpacing: -0.3,
    color: Colors.text,
  },
  h3: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: Typography.xl,
    letterSpacing: -0.2,
    color: Colors.text,
  },
  body: {
    fontFamily: 'Outfit_400Regular',
    fontSize: Typography.base,
    color: Colors.text,
  },
  caption: {
    fontFamily: 'Outfit_400Regular',
    fontSize: Typography.sm,
    color: Colors.textMuted,
  },
  micro: {
    fontFamily: 'Outfit_700Bold',
    fontSize: Typography.xs,
    letterSpacing: Typography.wider,
    textTransform: 'uppercase',
    color: Colors.textDim,
  },
  label: {
    fontFamily: 'Outfit_500Medium',
    fontSize: Typography.md,
    color: Colors.text,
  },
});

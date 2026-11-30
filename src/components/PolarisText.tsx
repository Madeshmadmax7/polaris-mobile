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
    lineHeight: 42,
    letterSpacing: -1,
    color: Colors.text,
  },
  h1: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: Typography.xxxl,
    lineHeight: 34,
    letterSpacing: -0.5,
    color: Colors.text,
  },
  h2: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: Typography.xxl,
    lineHeight: 30,
    letterSpacing: -0.3,
    color: Colors.text,
  },
  h3: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: Typography.lg,
    lineHeight: 22,
    letterSpacing: -0.2,
    color: Colors.text,
  },
  body: {
    fontFamily: 'Outfit_400Regular',
    fontSize: Typography.base,
    lineHeight: 20,
    color: Colors.text,
  },
  caption: {
    fontFamily: 'Outfit_400Regular',
    fontSize: Typography.sm,
    lineHeight: 17,
    color: Colors.textMuted,
  },
  micro: {
    fontFamily: 'Outfit_700Bold',
    fontSize: Typography.xs,
    lineHeight: 14,
    letterSpacing: Typography.wider,
    textTransform: 'uppercase',
    color: Colors.textDim,
  },
  label: {
    fontFamily: 'Outfit_500Medium',
    fontSize: Typography.md,
    lineHeight: 20,
    color: Colors.text,
  },
});

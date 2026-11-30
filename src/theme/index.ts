// Polaris Design System — mirrors the web app's CSS variables exactly
// Dark-first, monochromatic black/white/zinc palette with Outfit font

export const Colors = {
  // Core backgrounds
  bg: '#000000',
  bgAlt: '#0a0a0a',
  bgCard: '#111111',
  bgHover: '#1a1a1a',

  // Text
  text: '#ffffff',
  textMuted: '#a1a1aa',
  textDim: '#71717a',
  textFaint: '#3f3f46',

  // Borders
  border: 'rgba(255,255,255,0.08)',
  borderLight: 'rgba(255,255,255,0.04)',

  // Glass
  glassBg: 'rgba(255,255,255,0.03)',

  // Zinc shades (from Tailwind)
  zinc900: '#18181b',
  zinc800: '#27272a',
  zinc700: '#3f3f46',
  zinc600: '#52525b',
  zinc500: '#71717a',
  zinc400: '#a1a1aa',

  // Status / accent
  green: '#22c55e',
  greenDim: '#064e3b',
  greenMid: '#059669',
  greenBright: '#34d399',
  orange: '#fb923c',
  red: '#ef4444',
  blue: '#3b82f6',

  // Transparent overlays
  white05: 'rgba(255,255,255,0.05)',
  white10: 'rgba(255,255,255,0.10)',
  white20: 'rgba(255,255,255,0.20)',
  black40: 'rgba(0,0,0,0.40)',
  black60: 'rgba(0,0,0,0.60)',
};

export const Typography = {
  fontOutfit: 'Outfit_400Regular',
  fontOutfitMedium: 'Outfit_500Medium',
  fontOutfitSemiBold: 'Outfit_600SemiBold',
  fontOutfitBold: 'Outfit_700Bold',
  fontOutfitExtraBold: 'Outfit_800ExtraBold',

  // Type scale
  xs: 10,
  sm: 12,
  base: 14,
  md: 15,
  lg: 17,
  xl: 20,
  xxl: 24,
  xxxl: 28,
  display: 36,

  // Tracking (calibrated for mobile widths so micro text never overflows)
  widest: 2.0,
  wider: 1.2,
  wide: 0.8,
  normal: -0.3,
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  section: 48,
};

export const Radius = {
  sm: 10,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  full: 999,
};

export const Shadow = {
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.6,
    shadowRadius: 20,
    elevation: 12,
  },
  elevated: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.5,
    shadowRadius: 40,
    elevation: 20,
  },
};

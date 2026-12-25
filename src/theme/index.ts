export const colors = {
  bg: '#0B0B0D',
  surface: '#16161A',
  surface2: '#1F1F25',
  border: '#2A2A32',
  primary: '#E11D2E',
  primaryDark: '#9F1220',
  primarySoft: 'rgba(225,29,46,0.14)',
  text: '#F5F5F7',
  textMuted: '#9A9AA5',
  textFaint: '#5E5E69',
  success: '#22C55E',
  successSoft: 'rgba(34,197,94,0.14)', // money in / "got"
  danger: '#FF5A4D',
  dangerSoft: 'rgba(255,90,77,0.14)', // money out / "gave"
  warning: '#F59E0B',
  white: '#FFFFFF',
  black: '#000000',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 };

export const fonts = {
  regular: 'Cairo_400Regular',
  semibold: 'Cairo_600SemiBold',
  bold: 'Cairo_700Bold',
};

export type FontWeightName = keyof typeof fonts;

import React from 'react';
import { StyleSheet, Text, TextProps, TextStyle } from 'react-native';
import { colors, fonts } from '../../theme';

export type AppTextProps = TextProps & {
  variant?: 'h1' | 'h2' | 'title' | 'body' | 'caption';
  color?: string;
  weight?: 'regular' | 'semibold' | 'bold';
  center?: boolean;
};

const VARIANTS: Record<NonNullable<AppTextProps['variant']>, { size: number; weight: keyof typeof fonts }> = {
  h1: { size: 28, weight: 'bold' },
  h2: { size: 22, weight: 'bold' },
  title: { size: 17, weight: 'semibold' },
  body: { size: 15, weight: 'regular' },
  caption: { size: 12, weight: 'regular' },
};

/** Cairo needs generous line height or Arabic diacritics get clipped. */
export const lineHeightFor = (size: number) => Math.round(size * 1.65);

function familyFromFontWeight(w: TextStyle['fontWeight']): keyof typeof fonts | undefined {
  if (w == null) return undefined;
  if (w === 'bold') return 'bold';
  if (w === 'normal') return 'regular';
  const n = typeof w === 'number' ? w : parseInt(String(w), 10);
  if (!Number.isFinite(n)) return undefined;
  if (n >= 700) return 'bold';
  if (n >= 500) return 'semibold';
  return 'regular';
}

export function AppText({ variant = 'body', color, weight, center, style, ...rest }: AppTextProps) {
  const v = VARIANTS[variant];
  // Custom fonts ignore fontWeight on Android, so map it to the right Cairo family.
  const { fontWeight, ...flat } = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const fontSize = flat.fontSize ?? v.size;
  const family = fonts[weight ?? familyFromFontWeight(fontWeight) ?? v.weight];
  return (
    <Text
      {...rest}
      style={[
        {
          color: color ?? colors.text,
          fontFamily: family,
          fontSize,
          lineHeight: lineHeightFor(fontSize),
        },
        center && styles.center,
        flat,
        flat.fontFamily ? null : { fontFamily: family },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
});

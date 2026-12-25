import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, G, Line, Path, Polygon, Rect } from 'react-native-svg';
import { AppText } from '../../components/ui';
import { colors, radius, spacing } from '../../theme';

export type CardInfo = { businessName: string; ownerName: string; phone: string; address: string };

export const CARD_TEMPLATE_COUNT = 6;
export const CARD_RATIO = 0.6;

// Patterns are drawn on a 300 x 180 canvas and stretched to cover the card.
const VB_W = 300;
const VB_H = 180;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

type Template = {
  gradient: [string, string];
  onRed?: boolean;
  pattern: () => React.ReactNode;
};

const templates: Template[] = [
  // 0 — rings radiating from a corner
  {
    gradient: [colors.surface2, colors.bg],
    pattern: () => (
      <G>
        {range(7).map((i) => (
          <Circle
            key={i}
            cx={20}
            cy={10}
            r={22 + i * 20}
            fill="none"
            stroke={colors.primary}
            strokeWidth={i % 2 ? 1 : 3}
            opacity={0.75 - i * 0.09}
          />
        ))}
        <Circle cx={20} cy={10} r={12} fill={colors.primary} />
      </G>
    ),
  },
  // 1 — red card with diagonal ribbons
  {
    gradient: [colors.primary, colors.primaryDark],
    onRed: true,
    pattern: () => (
      <G>
        {range(9).map((i) => (
          <Line
            key={i}
            x1={-40 + i * 26}
            y1={VB_H}
            x2={50 + i * 26}
            y2={0}
            stroke={i % 3 === 0 ? colors.black : colors.white}
            strokeWidth={i % 3 === 0 ? 10 : 2}
            opacity={i % 3 === 0 ? 0.16 : 0.14}
          />
        ))}
      </G>
    ),
  },
  // 2 — dot matrix with a red base band
  {
    gradient: [colors.surface, colors.black],
    pattern: () => (
      <G>
        {range(6).map((row) =>
          range(8).map((col) => (
            <Circle
              key={`${row}-${col}`}
              cx={14 + col * 16}
              cy={14 + row * 16}
              r={(row + col) % 3 === 0 ? 3.2 : 1.8}
              fill={(row + col) % 3 === 0 ? colors.primary : colors.textFaint}
              opacity={1 - col * 0.11}
            />
          ))
        )}
        <Rect x={0} y={VB_H - 10} width={VB_W} height={10} fill={colors.primary} />
        <Rect x={0} y={VB_H - 16} width={VB_W * 0.45} height={3} fill={colors.primaryDark} />
      </G>
    ),
  },
  // 3 — triangle mosaic
  {
    gradient: [colors.bg, colors.surface2],
    pattern: () => (
      <G>
        {range(5).map((row) =>
          range(4 - Math.min(row, 3)).map((col) => {
            const s = 36;
            const x = col * s;
            const y = row * s;
            const up = (row + col) % 2 === 0;
            const fill = [colors.primary, colors.primaryDark, colors.surface2][(row * 2 + col) % 3];
            return (
              <Polygon
                key={`${row}-${col}`}
                points={up ? `${x},${y} ${x + s},${y} ${x},${y + s}` : `${x + s},${y} ${x + s},${y + s} ${x},${y + s}`}
                fill={fill}
                opacity={0.9 - col * 0.18}
              />
            );
          })
        )}
      </G>
    ),
  },
  // 4 — diamond lattice
  {
    gradient: [colors.black, colors.surface],
    pattern: () => (
      <G>
        {range(14).map((i) => (
          <G key={i} opacity={0.5}>
            <Line x1={-180 + i * 36} y1={0} x2={i * 36} y2={VB_H} stroke={colors.primary} strokeWidth={0.8} />
            <Line x1={i * 36} y1={0} x2={-180 + i * 36} y2={VB_H} stroke={colors.primaryDark} strokeWidth={0.8} />
          </G>
        ))}
        <Polygon points="36,54 54,90 36,126 18,90" fill={colors.primary} />
        <Polygon points="36,70 46,90 36,110 26,90" fill={colors.bg} />
      </G>
    ),
  },
  // 5 — layered waves
  {
    gradient: [colors.surface, colors.bg],
    pattern: () => (
      <G>
        <Path d={`M0 120 C 60 80, 120 160, 180 115 S 270 90, 300 120 L300 180 L0 180 Z`} fill={colors.primaryDark} opacity={0.55} />
        <Path d={`M0 142 C 70 110, 130 175, 200 138 S 280 125, 300 146 L300 180 L0 180 Z`} fill={colors.primary} opacity={0.85} />
        <Path d={`M0 100 C 60 60, 120 140, 180 95 S 270 70, 300 100`} fill="none" stroke={colors.primary} strokeWidth={1} opacity={0.5} />
        <Circle cx={40} cy={36} r={18} fill="none" stroke={colors.primary} strokeWidth={2} />
        <Circle cx={40} cy={36} r={7} fill={colors.primary} />
      </G>
    ),
  },
];

type Props = { template: number; width: number; info: CardInfo };

/** A single business card. Pure view, so it can be captured with view-shot. */
export function BusinessCard({ template, width, info }: Props) {
  const t = templates[((template % templates.length) + templates.length) % templates.length];
  const height = Math.round(width * CARD_RATIO);
  const muted = t.onRed ? colors.white : colors.textMuted;
  const accent = t.onRed ? colors.white : colors.primary;

  const line = (icon: keyof typeof Ionicons.glyphMap, value: string, placeholder: string) => (
    <View style={styles.line}>
      <Ionicons name={icon} size={14} color={accent} />
      <AppText variant="caption" color={muted} numberOfLines={1} style={styles.lineText}>
        {value || placeholder}
      </AppText>
    </View>
  );

  return (
    <View style={[styles.card, { width, height }]}>
      <LinearGradient colors={t.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Svg
        width={width}
        height={height}
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
      >
        {t.pattern()}
      </Svg>
      <View style={styles.content}>
        <View>
          <AppText variant="h2" weight="bold" color={colors.white} numberOfLines={1}>
            {info.businessName || 'اسم النشاط'}
          </AppText>
          <AppText weight="semibold" color={muted} numberOfLines={1}>
            {info.ownerName || 'اسم صاحب النشاط'}
          </AppText>
        </View>
        <View style={styles.lines}>
          {line('call', info.phone, 'رقم الهاتف')}
          {line('location', info.address, 'العنوان')}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  // The art sits on the physical left of the canvas; in RTL the text starts on the right.
  content: { flex: 1, padding: spacing.lg, paddingEnd: '38%', justifyContent: 'space-between' },
  lines: { gap: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  lineText: { flex: 1 },
});

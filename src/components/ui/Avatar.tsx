import React from 'react';
import { View } from 'react-native';
import { colors, fonts } from '../../theme';
import { AppText } from './AppText';

export type AvatarProps = { name: string; size?: number };

const PALETTE = [colors.primary, colors.warning, colors.success, colors.danger, '#D946EF', '#F97316'];

export function Avatar({ name, size = 44 }: AvatarProps) {
  const trimmed = (name ?? '').trim();
  let hash = 0;
  for (let i = 0; i < trimmed.length; i++) hash = (hash * 31 + trimmed.charCodeAt(i)) >>> 0;
  const tint = PALETTE[hash % PALETTE.length];
  const initial = trimmed ? Array.from(trimmed)[0].toUpperCase() : '؟';
  const fontSize = Math.round(size * 0.42);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: `${tint}26`,
        borderWidth: 1,
        borderColor: `${tint}55`,
      }}
    >
      <AppText style={{ fontFamily: fonts.bold, fontSize, lineHeight: Math.round(fontSize * 1.5) }} color={tint}>
        {initial}
      </AppText>
    </View>
  );
}

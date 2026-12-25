import React, { useEffect, useRef, useState } from 'react';
import { colors } from '../../theme';
import { formatMoney } from '../../utils/format';
import { useSettingsStore } from '../../store/settings';
import { AppText } from './AppText';

export type MoneyTextProps = {
  amount: number;
  type?: 'in' | 'out' | 'neutral';
  animated?: boolean;
  size?: number;
  weight?: 'regular' | 'semibold' | 'bold';
};

const DURATION = 550;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export function MoneyText({ amount, type = 'neutral', animated = false, size = 16, weight = 'bold' }: MoneyTextProps) {
  // re-render when the currency changes
  useSettingsStore((s) => s.currency);
  const target = Number.isFinite(amount) ? amount : 0;
  const [shown, setShown] = useState(animated ? 0 : target);
  const shownRef = useRef(shown);
  shownRef.current = shown;

  useEffect(() => {
    if (!animated) return;
    const from = shownRef.current;
    if (from === target) return;
    const start = Date.now();
    let frame = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / DURATION);
      setShown(t >= 1 ? target : from + (target - from) * easeOutCubic(t));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, animated]);

  const value = animated ? shown : target;
  // while counting, hide the decimals unless the final value has them
  const display = animated && value !== target && Number.isInteger(target) ? Math.round(value) : value;
  const color = type === 'in' ? colors.success : type === 'out' ? colors.danger : colors.text;

  return (
    <AppText weight={weight} color={color} numberOfLines={1} style={{ fontSize: size }}>
      {formatMoney(display)}
    </AppText>
  );
}

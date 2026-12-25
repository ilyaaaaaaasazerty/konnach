import * as Haptics from 'expo-haptics';
import { useSettingsStore } from '../store/settings';

const MONTHS = [
  'جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان',
  'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);

/** "1 250.50" — space thousands separator, decimals only when needed. */
export function formatNumber(n: number): string {
  const v = Number.isFinite(n) ? n : 0;
  const rounded = Math.round(Math.abs(v) * 100) / 100;
  const fixed = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  const [int, dec] = fixed.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const sign = v < 0 && rounded !== 0 ? '-' : '';
  return `${sign}${grouped}${dec ? `.${dec}` : ''}`;
}

export function formatMoney(n: number, withCurrency = true): string {
  const num = formatNumber(n);
  if (!withCurrency) return num;
  const currency = useSettingsStore.getState().currency || 'دج';
  // LRM keeps the minus sign attached to the digits inside RTL text.
  return `‎${num} ${currency}`;
}

export function formatDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatTime(ms: number): string {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function endOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

export function uid(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Converts Arabic-Indic / Persian digits and separators to a plain Latin numeric string. */
export function normalizeDigits(s: string): string {
  return String(s ?? '')
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[٫,،]/g, '.');
}

export function parseAmount(s: string): number {
  const cleaned = normalizeDigits(s).replace(/[^0-9.\-]/g, '');
  if (!cleaned) return 0;
  // keep only the first dot
  const firstDot = cleaned.indexOf('.');
  const normalized =
    firstDot === -1
      ? cleaned
      : cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
  const n = parseFloat(normalized);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function haptic(kind: 'light' | 'medium' | 'success' | 'error' = 'light'): void {
  if (!useSettingsStore.getState().hapticsEnabled) return;
  try {
    let p: Promise<void>;
    if (kind === 'success') p = Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else if (kind === 'error') p = Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    else
      p = Haptics.impactAsync(
        kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
      );
    p.catch(() => {});
  } catch {
    // haptics unavailable — ignore
  }
}

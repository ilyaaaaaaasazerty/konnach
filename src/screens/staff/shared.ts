import { colors } from '../../theme';
import type { AttendanceStatus } from '../../store/staff';
import { formatDate } from '../../utils/format';

export const STATUS_ORDER: AttendanceStatus[] = ['present', 'half', 'absent'];

export const STATUS_META: Record<AttendanceStatus, { label: string; color: string; soft: string }> = {
  present: { label: 'حاضر', color: colors.success, soft: colors.successSoft },
  half: { label: 'نصف يوم', color: colors.warning, soft: 'rgba(245,158,11,0.16)' },
  absent: { label: 'غائب', color: colors.danger, soft: colors.dangerSoft },
};

export const SALARY_TYPE_LABEL = { monthly: 'شهري', daily: 'يومي' } as const;

/** "ديسمبر 2026" — derived from the shared date formatter so month names stay consistent. */
export function monthLabel(year: number, month: number): string {
  const full = formatDate(new Date(year, month, 1, 12).getTime());
  const stripped = full.replace(/^\s*\d+\s*/, '').trim();
  return stripped || full;
}

import React, { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid, DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '../../theme';
import { formatDate } from '../../utils/format';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

export type DateFieldProps = {
  value: number;
  onChange: (ms: number) => void;
  label?: string;
};

export function DateField({ value, onChange, label }: DateFieldProps) {
  const [open, setOpen] = useState(false);

  const handle = (event: DateTimePickerEvent, date?: Date) => {
    setOpen(false);
    if (event.type !== 'set' || !date) return;
    // keep the time of day of the previous value, change only the calendar day
    const prev = new Date(value);
    const next = new Date(date);
    next.setHours(prev.getHours(), prev.getMinutes(), prev.getSeconds(), prev.getMilliseconds());
    onChange(next.getTime());
  };

  const show = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: new Date(value),
        mode: 'date',
        onChange: handle,
        positiveButton: { label: 'تأكيد', textColor: colors.primary },
        negativeButton: { label: 'إلغاء', textColor: colors.textMuted },
      });
    } else {
      setOpen(true);
    }
  };

  return (
    <View style={styles.wrap}>
      {label ? (
        <AppText variant="caption" color={colors.textMuted} style={styles.label}>
          {label}
        </AppText>
      ) : null}
      <PressableScale onPress={show} scaleTo={0.98} style={styles.field} accessibilityRole="button">
        <Ionicons name="calendar-outline" size={20} color={colors.primary} />
        <AppText style={styles.text}>{formatDate(value)}</AppText>
        <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
      </PressableScale>
      {open && Platform.OS !== 'android' ? (
        <DateTimePicker value={new Date(value)} mode="date" themeVariant="dark" onChange={handle} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.md },
  label: { marginBottom: spacing.xs, marginStart: spacing.xs },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
  },
  text: { flex: 1, marginStart: spacing.md },
});

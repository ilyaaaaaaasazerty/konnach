import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { playCashFlow } from '../../components/CashFlowAnimation';
import {
  AmountInput,
  Button,
  confirm,
  DateField,
  Header,
  IconButton,
  Input,
  Screen,
  SegmentedControl,
  toast,
} from '../../components/ui';
import { useCashStore } from '../../store/cash';
import { colors, spacing } from '../../theme';
import { haptic, parseAmount } from '../../utils/format';

type Params = { type?: 'in' | 'out'; id?: string; date?: number };

const TYPE_OPTIONS = [
  { key: 'in', label: 'دخل' },
  { key: 'out', label: 'خرج' },
];

/** Keeps the hour/minute of `timeSource` but on the calendar day of `day`. */
function withTimeOf(day: number, timeSource: number): number {
  const d = new Date(day);
  const t = new Date(timeSource);
  d.setHours(t.getHours(), t.getMinutes(), t.getSeconds(), 0);
  return d.getTime();
}

export default function CashEntryFormScreen() {
  const navigation = useNavigation<any>();
  const params: Params = useRoute<any>().params ?? {};
  const existing = useCashStore((s) => (params.id ? s.entries.find((e) => e.id === params.id) : undefined));
  const addEntry = useCashStore((s) => s.addEntry);
  const updateEntry = useCashStore((s) => s.updateEntry);
  const removeEntry = useCashStore((s) => s.removeEntry);

  const [type, setType] = useState<'in' | 'out'>(existing?.type ?? params.type ?? 'in');
  const [amount, setAmount] = useState(existing ? String(existing.amount) : '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [date, setDate] = useState(existing?.date ?? withTimeOf(params.date ?? Date.now(), Date.now()));
  const [error, setError] = useState(false);

  const isIn = type === 'in';
  const tint = isIn ? colors.success : colors.danger;

  const save = () => {
    const value = parseAmount(amount);
    if (!(value > 0)) {
      setError(true);
      haptic('error');
      toast('أدخل مبلغا صحيحا');
      return;
    }
    const clean = note.trim() || undefined;
    if (existing) updateEntry(existing.id, { type, amount: value, note: clean, date });
    else addEntry({ type, amount: value, note: clean, date, source: 'manual' });
    navigation.goBack();
    playCashFlow(type, value);
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      'حذف العملية',
      'هل تريد حذف هذه العملية نهائيا؟',
      () => {
        removeEntry(existing.id);
        haptic('medium');
        toast('تم حذف العملية');
        navigation.goBack();
      },
      'حذف',
    );
  };

  return (
    <Screen scroll padded>
      <Header
        title={existing ? 'تعديل العملية' : isIn ? 'تسجيل دخل' : 'تسجيل خرج'}
        right={existing ? <IconButton icon="trash-outline" color={colors.danger} onPress={remove} /> : undefined}
      />
      <View style={styles.body}>
        <SegmentedControl options={TYPE_OPTIONS} value={type} onChange={(k: string) => setType(k === 'out' ? 'out' : 'in')} />
        <AmountInput
          value={amount}
          onChangeText={(v: string) => {
            setAmount(v);
            if (error) setError(false);
          }}
          color={error ? colors.warning : tint}
          autoFocus={!existing}
        />
        <Input
          label="ملاحظة (اختياري)"
          placeholder={isIn ? 'مثال: مبيعات اليوم' : 'مثال: فاتورة الكهرباء'}
          value={note}
          onChangeText={setNote}
          maxLength={120}
        />
        <DateField label="التاريخ" value={date} onChange={(ms: number) => setDate(withTimeOf(ms, date))} />
        <Button
          title={existing ? 'حفظ التعديلات' : 'حفظ'}
          icon="checkmark"
          variant={isIn ? 'success' : 'danger'}
          onPress={save}
          style={styles.save}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg, paddingTop: spacing.md },
  save: { marginTop: spacing.sm },
});

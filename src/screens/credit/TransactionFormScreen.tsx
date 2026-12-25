import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { View } from 'react-native';
import { playCashFlow } from '../../components/CashFlowAnimation';
import {
  AmountInput,
  AppText,
  Button,
  DateField,
  Header,
  IconButton,
  Input,
  Screen,
  SegmentedControl,
  confirm,
  toast,
} from '../../components/ui';
import { CreditTxType, useCreditStore } from '../../store/credit';
import { colors, spacing } from '../../theme';
import { haptic, parseAmount } from '../../utils/format';

type Params = { contactId: string; type?: CreditTxType; id?: string };

const TYPE_OPTIONS = [
  { key: 'gave', label: 'أعطيت' },
  { key: 'got', label: 'أخذت' },
];

export default function TransactionFormScreen() {
  const navigation = useNavigation<any>();
  const params: Params = useRoute<any>().params ?? {};
  const existing = useCreditStore((s) => (params.id ? s.transactions.find((t) => t.id === params.id) : undefined));
  const contactId = existing?.contactId ?? params.contactId;
  const contact = useCreditStore((s) => s.contacts.find((c) => c.id === contactId));
  const addTransaction = useCreditStore((s) => s.addTransaction);
  const updateTransaction = useCreditStore((s) => s.updateTransaction);
  const removeTransaction = useCreditStore((s) => s.removeTransaction);

  const [type, setType] = useState<CreditTxType>(existing?.type ?? params.type ?? 'gave');
  const [amount, setAmount] = useState(existing ? String(existing.amount) : '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [date, setDate] = useState(existing?.date ?? Date.now());

  const color = type === 'got' ? colors.success : colors.danger;

  const save = () => {
    const value = parseAmount(amount);
    if (!contactId || value <= 0) {
      haptic('error');
      toast('أدخل مبلغاً صحيحاً');
      return;
    }
    const data = { type, amount: value, note: note.trim() || undefined, date };
    if (existing) updateTransaction(existing.id, data);
    else addTransaction({ contactId, ...data });
    haptic('success');
    playCashFlow(type === 'got' ? 'in' : 'out', value);
    navigation.goBack();
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      'حذف العملية',
      'هل تريد حذف هذه العملية نهائياً؟',
      () => {
        removeTransaction(existing.id);
        haptic('medium');
        toast('تم حذف العملية');
        navigation.goBack();
      },
      'حذف',
    );
  };

  return (
    <Screen scroll>
      <Header
        title={existing ? 'تعديل العملية' : type === 'got' ? 'أخذت مبلغاً' : 'أعطيت مبلغاً'}
        right={existing ? <IconButton icon="trash-outline" color={colors.danger} onPress={remove} /> : undefined}
      />
      <View style={{ gap: spacing.lg, marginTop: spacing.md }}>
        {contact ? (
          <AppText color={colors.textMuted} center>
            {type === 'got' ? `أخذت من ${contact.name}` : `أعطيت لـ ${contact.name}`}
          </AppText>
        ) : null}
        <SegmentedControl options={TYPE_OPTIONS} value={type} onChange={(k: string) => setType(k as CreditTxType)} />
        <AmountInput value={amount} onChangeText={setAmount} color={color} autoFocus={!existing} />
        <Input label="ملاحظة (اختياري)" value={note} onChangeText={setNote} placeholder="سلعة، فاتورة، تفاصيل…" />
        <DateField label="التاريخ" value={date} onChange={setDate} />
        <Button title="حفظ" icon="checkmark" variant={type === 'got' ? 'success' : 'danger'} onPress={save} />
      </View>
    </Screen>
  );
}

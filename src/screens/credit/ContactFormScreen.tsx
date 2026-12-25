import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, Header, Input, Screen, SegmentedControl, toast } from '../../components/ui';
import { ContactKind, useCreditStore } from '../../store/credit';
import { spacing } from '../../theme';
import { haptic } from '../../utils/format';

type Params = { id?: string; kind?: ContactKind };

const KIND_OPTIONS = [
  { key: 'customer', label: 'زبون' },
  { key: 'supplier', label: 'مورّد' },
];

export default function ContactFormScreen() {
  const navigation = useNavigation<any>();
  const params: Params = useRoute<any>().params ?? {};
  const existing = useCreditStore((s) => (params.id ? s.contacts.find((c) => c.id === params.id) : undefined));
  const addContact = useCreditStore((s) => s.addContact);
  const updateContact = useCreditStore((s) => s.updateContact);

  const [kind, setKind] = useState<ContactKind>(existing?.kind ?? params.kind ?? 'customer');
  const [name, setName] = useState(existing?.name ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState('');

  const save = () => {
    const n = name.trim();
    if (!n) {
      setError('الاسم مطلوب');
      haptic('error');
      return;
    }
    const data = { kind, name: n, phone: phone.trim() || undefined, note: note.trim() || undefined };
    haptic('success');
    if (existing) {
      updateContact(existing.id, data);
      toast('تم حفظ التعديلات');
      navigation.goBack();
    } else {
      const c = addContact(data);
      navigation.replace('CreditContactDetail', { id: c.id });
    }
  };

  const kindLabel = kind === 'customer' ? 'زبون' : 'مورّد';

  return (
    <Screen scroll>
      <Header title={existing ? `تعديل ${kindLabel}` : `إضافة ${kindLabel}`} />
      <View style={{ gap: spacing.lg, marginTop: spacing.md }}>
        <SegmentedControl options={KIND_OPTIONS} value={kind} onChange={(k: string) => setKind(k as ContactKind)} />
        <Input
          label="الاسم"
          value={name}
          onChangeText={(v: string) => {
            setName(v);
            if (error) setError('');
          }}
          placeholder="اسم الزبون أو المورّد"
          error={error || undefined}
          autoFocus={!existing}
        />
        <Input
          label="رقم الهاتف (اختياري)"
          value={phone}
          onChangeText={setPhone}
          placeholder="0550 00 00 00"
          keyboardType="phone-pad"
        />
        <Input label="ملاحظة (اختياري)" value={note} onChangeText={setNote} placeholder="عنوان، تفاصيل…" multiline />
        <Button title="حفظ" icon="checkmark" onPress={save} />
      </View>
    </Screen>
  );
}

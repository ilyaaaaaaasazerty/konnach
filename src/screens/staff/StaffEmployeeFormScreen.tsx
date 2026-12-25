import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppText, Button, Header, Input, Screen, SegmentedControl, confirm, toast } from '../../components/ui';
import { colors, spacing } from '../../theme';
import { useStaffStore } from '../../store/staff';
import type { SalaryType } from '../../store/staff';
import { haptic, parseAmount } from '../../utils/format';

export default function StaffEmployeeFormScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const id: string | undefined = route.params?.id;
  const existing = useStaffStore((s) => (id ? s.employees.find((e) => e.id === id) : undefined));
  const addEmployee = useStaffStore((s) => s.addEmployee);
  const updateEmployee = useStaffStore((s) => s.updateEmployee);
  const removeEmployee = useStaffStore((s) => s.removeEmployee);

  const [name, setName] = useState(existing?.name ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? '');
  const [salaryType, setSalaryType] = useState<SalaryType>(existing?.salaryType ?? 'monthly');
  const [salary, setSalary] = useState(existing ? String(existing.salary) : '');
  const [errors, setErrors] = useState<{ name?: string; salary?: string }>({});

  const save = () => {
    const amount = parseAmount(salary);
    const next: typeof errors = {};
    if (!name.trim()) next.name = 'أدخل اسم الموظف';
    if (amount <= 0) next.salary = 'أدخل مبلغ الراتب';
    setErrors(next);
    if (next.name || next.salary) {
      haptic('error');
      return;
    }
    const data = { name: name.trim(), phone: phone.trim() || undefined, salaryType, salary: amount };
    if (existing) updateEmployee(existing.id, data);
    else addEmployee(data);
    haptic('success');
    toast(existing ? 'تم حفظ التعديلات' : 'تمت إضافة الموظف');
    navigation.goBack();
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      'حذف الموظف',
      `سيتم حذف "${existing.name}" مع سجل حضوره ومدفوعاته. لا يمكن التراجع عن هذا الإجراء.`,
      () => {
        removeEmployee(existing.id);
        haptic('medium');
        toast('تم حذف الموظف');
        navigation.navigate('StaffHome');
      },
      'حذف',
    );
  };

  return (
    <Screen scroll padded={false}>
      <Header title={existing ? 'تعديل الموظف' : 'موظف جديد'} />
      <View style={styles.body}>
        <Input
          label="اسم الموظف"
          value={name}
          onChangeText={setName}
          placeholder="مثال: أحمد"
          error={errors.name}
          autoFocus={!existing}
        />
        <Input
          label="رقم الهاتف (اختياري)"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder="0550 00 00 00"
        />
        <View style={styles.group}>
          <AppText variant="caption" color={colors.textMuted}>
            نوع الراتب
          </AppText>
          <SegmentedControl
            options={[
              { key: 'monthly', label: 'شهري' },
              { key: 'daily', label: 'يومي' },
            ]}
            value={salaryType}
            onChange={(k: string) => setSalaryType(k as SalaryType)}
          />
        </View>
        <Input
          label={salaryType === 'monthly' ? 'الراتب الشهري' : 'أجرة اليوم'}
          value={salary}
          onChangeText={setSalary}
          keyboardType="decimal-pad"
          placeholder="0"
          error={errors.salary}
        />
        <Button title="حفظ" icon="checkmark" onPress={save} style={styles.save} />
        {existing && <Button title="حذف الموظف" icon="trash-outline" variant="ghost" onPress={remove} />}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: spacing.lg },
  group: { gap: spacing.sm },
  save: { marginTop: spacing.sm },
});

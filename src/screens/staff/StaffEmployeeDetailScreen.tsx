import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  AmountInput,
  AppText,
  Avatar,
  BottomSheet,
  Button,
  Card,
  DateField,
  EmptyState,
  Header,
  IconButton,
  Input,
  MoneyText,
  Screen,
  SegmentedControl,
  confirm,
  toast,
} from '../../components/ui';
import { playCashFlow } from '../../components/CashFlowAnimation';
import { colors, radius, spacing } from '../../theme';
import { attendanceKey, dayKeyOf, selectMonthSummary, useStaffStore } from '../../store/staff';
import type { AttendanceStatus, PaymentKind } from '../../store/staff';
import { dayKey, formatDate, formatMoney, haptic, parseAmount } from '../../utils/format';
import { SALARY_TYPE_LABEL, STATUS_META, STATUS_ORDER, monthLabel } from './shared';

// week starts on Saturday
const WEEK_DAYS = ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'];
const CYCLE: (AttendanceStatus | undefined)[] = ['present', 'half', 'absent', undefined];

export default function StaffEmployeeDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const id: string = route.params?.id;

  const employees = useStaffStore((s) => s.employees);
  const attendance = useStaffStore((s) => s.attendance);
  const payments = useStaffStore((s) => s.payments);
  const setAttendance = useStaffStore((s) => s.setAttendance);
  const clearAttendance = useStaffStore((s) => s.clearAttendance);
  const addPayment = useStaffStore((s) => s.addPayment);
  const removePayment = useStaffStore((s) => s.removePayment);
  const employee = employees.find((e) => e.id === id);

  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const { year, month } = cursor;

  const [sheet, setSheet] = useState(false);
  const [kind, setKind] = useState<PaymentKind>('salary');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [payDate, setPayDate] = useState(() => Date.now());

  const summary = useMemo(
    () => selectMonthSummary({ employees, attendance, payments }, id, year, month),
    [employees, attendance, payments, id, year, month],
  );

  const monthPayments = useMemo(() => {
    const from = new Date(year, month, 1).getTime();
    const to = new Date(year, month + 1, 1).getTime();
    return payments
      .filter((p) => p.employeeId === id && p.date >= from && p.date < to)
      .sort((a, b) => b.date - a.date || b.createdAt - a.createdAt);
  }, [payments, id, year, month]);

  const cells = useMemo(() => {
    const offset = (new Date(year, month, 1).getDay() + 1) % 7;
    const list: (number | null)[] = Array(offset).fill(null);
    for (let d = 1; d <= summary.daysInMonth; d++) list.push(d);
    while (list.length % 7 !== 0) list.push(null);
    return list;
  }, [year, month, summary.daysInMonth]);

  if (!employee) {
    return (
      <Screen padded={false}>
        <Header title="الموظف" />
        <EmptyState icon="person-outline" title="الموظف غير موجود" />
      </Screen>
    );
  }

  const todayKey = dayKey(Date.now());

  const shiftMonth = (delta: number) => {
    haptic('light');
    setCursor((c) => {
      const d = new Date(c.year, c.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const cycleDay = (d: number) => {
    const key = dayKeyOf(year, month, d);
    const current = attendance[attendanceKey(id, key)];
    const next = CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length];
    haptic('light');
    if (next) setAttendance(id, key, next);
    else clearAttendance(id, key);
  };

  const openSheet = () => {
    setKind('salary');
    setAmount(summary.remaining > 0 ? String(summary.remaining) : '');
    setNote('');
    const now = new Date();
    const sameMonth = now.getFullYear() === year && now.getMonth() === month;
    setPayDate(sameMonth ? now.getTime() : new Date(year, month + 1, 0, 12).getTime());
    setSheet(true);
  };

  const savePayment = () => {
    const value = parseAmount(amount);
    if (value <= 0) {
      haptic('error');
      toast('أدخل مبلغاً صحيحاً');
      return;
    }
    addPayment({ employeeId: id, amount: value, kind, note: note.trim() || undefined, date: payDate });
    haptic('success');
    setSheet(false);
    playCashFlow('out', value);
    toast(kind === 'salary' ? 'تم تسجيل دفع الراتب' : 'تم تسجيل التسبيق');
  };

  const deletePayment = (paymentId: string) =>
    confirm(
      'حذف الدفعة',
      'سيتم حذف هذه الدفعة وحذف قيدها من دفتر الصندوق.',
      () => {
        removePayment(paymentId);
        haptic('medium');
      },
      'حذف',
    );

  return (
    <Screen scroll padded={false}>
      <Header
        title={employee.name}
        right={
          <IconButton
            icon="create-outline"
            onPress={() => navigation.navigate('StaffEmployeeForm', { id })}
          />
        }
      />
      <View style={styles.body}>
        <View style={styles.identity}>
          <Avatar name={employee.name} size={48} />
          <View style={styles.flex}>
            <AppText variant="title" weight="bold" numberOfLines={1}>
              {employee.name}
            </AppText>
            <AppText variant="caption" color={colors.textMuted}>
              {`${SALARY_TYPE_LABEL[employee.salaryType]} · ${formatMoney(employee.salary)}`}
              {employee.phone ? ` · ${employee.phone}` : ''}
            </AppText>
          </View>
        </View>

        {/* month switcher */}
        <View style={styles.monthBar}>
          <IconButton icon="chevron-forward" soft onPress={() => shiftMonth(-1)} />
          <AppText variant="title" weight="bold">
            {monthLabel(year, month)}
          </AppText>
          <IconButton icon="chevron-back" soft onPress={() => shiftMonth(1)} />
        </View>

        {/* calendar */}
        <Card>
          <View style={styles.grid}>
            {WEEK_DAYS.map((w) => (
              <View key={w} style={styles.cell}>
                <AppText variant="caption" color={colors.textFaint} center>
                  {w}
                </AppText>
              </View>
            ))}
            {cells.map((d, i) => {
              if (d === null) return <View key={`e${i}`} style={styles.cell} />;
              const key = dayKeyOf(year, month, d);
              const status = attendance[attendanceKey(id, key)];
              const meta = status ? STATUS_META[status] : undefined;
              return (
                <Pressable key={key} style={styles.cell} onPress={() => cycleDay(d)}>
                  <View
                    style={[
                      styles.day,
                      meta && { backgroundColor: meta.soft, borderColor: meta.color },
                      key === todayKey && !meta && { borderColor: colors.primary },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      weight={meta ? 'bold' : 'regular'}
                      color={meta ? meta.color : colors.text}
                    >
                      {String(d)}
                    </AppText>
                  </View>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.legend}>
            {STATUS_ORDER.map((s) => (
              <View key={s} style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: STATUS_META[s].color }]} />
                <AppText variant="caption" color={colors.textMuted}>
                  {`${STATUS_META[s].label} ${summary[s]}`}
                </AppText>
              </View>
            ))}
          </View>
          <AppText variant="caption" color={colors.textFaint} center>
            اضغط على اليوم لتغيير حالته
          </AppText>
        </Card>

        {/* payroll */}
        <Card style={styles.payroll}>
          <View style={styles.payrollRow}>
            <AppText color={colors.textMuted}>المستحق</AppText>
            <MoneyText amount={summary.earned} type="neutral" animated weight="semibold" />
          </View>
          <View style={styles.payrollRow}>
            <AppText color={colors.textMuted}>المدفوع</AppText>
            <MoneyText amount={summary.paid} type="out" animated weight="semibold" />
          </View>
          <View style={styles.divider} />
          <View style={styles.payrollRow}>
            <AppText weight="bold">{summary.remaining < 0 ? 'مدفوع زيادة' : 'المتبقي'}</AppText>
            <MoneyText
              amount={Math.abs(summary.remaining)}
              type={summary.remaining < 0 ? 'out' : 'in'}
              animated
              size={22}
              weight="bold"
            />
          </View>
          <Button title="دفع" icon="cash-outline" onPress={openSheet} />
        </Card>

        {/* payment history */}
        <AppText variant="title" weight="bold">
          سجل المدفوعات
        </AppText>
        {monthPayments.length === 0 ? (
          <AppText color={colors.textMuted} center style={styles.noPayments}>
            لا توجد مدفوعات في هذا الشهر
          </AppText>
        ) : (
          monthPayments.map((p, i) => (
            <Animated.View key={p.id} entering={FadeInDown.delay(Math.min(i, 8) * 40).duration(240)}>
              <Card style={styles.payment}>
                <View style={styles.flex}>
                  <AppText weight="semibold">{p.kind === 'salary' ? 'راتب' : 'تسبيق'}</AppText>
                  <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>
                    {p.note ? `${formatDate(p.date)} · ${p.note}` : formatDate(p.date)}
                  </AppText>
                </View>
                <MoneyText amount={p.amount} type="out" weight="semibold" />
                <IconButton
                  icon="trash-outline"
                  size={18}
                  color={colors.textFaint}
                  onPress={() => deletePayment(p.id)}
                />
              </Card>
            </Animated.View>
          ))
        )}
      </View>

      <BottomSheet visible={sheet} onClose={() => setSheet(false)} title="تسجيل دفعة">
        <View style={styles.sheet}>
          <SegmentedControl
            options={[
              { key: 'salary', label: 'راتب' },
              { key: 'advance', label: 'تسبيق' },
            ]}
            value={kind}
            onChange={(k: string) => setKind(k as PaymentKind)}
          />
          <AmountInput value={amount} onChangeText={setAmount} color={colors.danger} />
          <DateField value={payDate} onChange={setPayDate} label="التاريخ" />
          <Input label="ملاحظة (اختياري)" value={note} onChangeText={setNote} />
          <Button title="حفظ" icon="checkmark" variant="danger" onPress={savePayment} />
        </View>
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3 },
  day: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  legend: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.lg,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  payroll: { gap: spacing.md },
  payrollRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  divider: { height: 1, backgroundColor: colors.border },
  noPayments: { paddingVertical: spacing.lg },
  payment: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  sheet: { gap: spacing.lg, paddingBottom: spacing.lg },
});

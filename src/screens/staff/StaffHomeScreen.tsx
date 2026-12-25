import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  FadeInDown,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { AppText, Avatar, Card, DateField, Fab, Header, IconButton, Screen } from '../../components/ui';
import { colors, radius, spacing } from '../../theme';
import { attendanceKey, useStaffStore } from '../../store/staff';
import type { AttendanceStatus, Employee } from '../../store/staff';
import { dayKey, formatMoney, haptic } from '../../utils/format';
import { SALARY_TYPE_LABEL, STATUS_META, STATUS_ORDER } from './shared';

const DAY_MS = 24 * 60 * 60 * 1000;
const CHIP_BG = colors.surface2;
const CHIP_BORDER = colors.border;

function StatusChip({
  status,
  active,
  onPress,
}: {
  status: AttendanceStatus;
  active: boolean;
  onPress: () => void;
}) {
  const { label, color, soft } = STATUS_META[status];
  const progress = useSharedValue(active ? 1 : 0);
  const scale = useSharedValue(1);
  const mounted = useRef(false);

  useEffect(() => {
    progress.value = withTiming(active ? 1 : 0, { duration: 180 });
    if (mounted.current && active) {
      scale.value = withSequence(withTiming(1.1, { duration: 90 }), withSpring(1));
    }
    mounted.current = true;
  }, [active, progress, scale]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    backgroundColor: interpolateColor(progress.value, [0, 1], [CHIP_BG, soft]),
    borderColor: interpolateColor(progress.value, [0, 1], [CHIP_BORDER, color]),
  }));

  return (
    <Pressable onPress={onPress} style={styles.chipWrap} hitSlop={4}>
      <Animated.View style={[styles.chip, style]}>
        <AppText variant="caption" weight="semibold" color={active ? color : colors.textMuted}>
          {label}
        </AppText>
      </Animated.View>
    </Pressable>
  );
}

function EmployeeRow({
  employee,
  status,
  index,
  onOpen,
  onToggle,
}: {
  employee: Employee;
  status?: AttendanceStatus;
  index: number;
  onOpen: () => void;
  onToggle: (s: AttendanceStatus) => void;
}) {
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 40).duration(260)}>
      <Card style={styles.row} onPress={onOpen}>
        <View style={styles.rowTop}>
          <Avatar name={employee.name} size={42} />
          <View style={styles.rowInfo}>
            <AppText weight="semibold" numberOfLines={1}>
              {employee.name}
            </AppText>
            <AppText variant="caption" color={colors.textMuted}>
              {`${SALARY_TYPE_LABEL[employee.salaryType]} · ${formatMoney(employee.salary)}`}
            </AppText>
          </View>
          <Ionicons name="chevron-back" size={18} color={colors.textFaint} />
        </View>
        <View style={styles.chips}>
          {STATUS_ORDER.map((s) => (
            <StatusChip key={s} status={s} active={status === s} onPress={() => onToggle(s)} />
          ))}
        </View>
      </Card>
    </Animated.View>
  );
}

function StaffIllustration() {
  return (
    <Svg width={170} height={150} viewBox="0 0 170 150">
      <Circle cx={85} cy={78} r={66} fill={colors.primarySoft} />
      {/* attendance sheet */}
      <Rect x={44} y={30} width={82} height={100} rx={12} fill={colors.surface2} stroke={colors.border} strokeWidth={2} />
      <Rect x={68} y={22} width={34} height={16} rx={8} fill={colors.primary} />
      {/* rows */}
      <Circle cx={62} cy={62} r={8} fill={colors.successSoft} />
      <Path d="M58 62l3 3 5-6" stroke={colors.success} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Rect x={78} y={58} width={36} height={8} rx={4} fill={colors.border} />
      <Circle cx={62} cy={86} r={8} fill={colors.successSoft} />
      <Path d="M58 86l3 3 5-6" stroke={colors.success} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Rect x={78} y={82} width={28} height={8} rx={4} fill={colors.border} />
      <Circle cx={62} cy={110} r={8} fill={colors.dangerSoft} />
      <Path d="M58.5 106.5l7 7M65.5 106.5l-7 7" stroke={colors.danger} strokeWidth={2.5} strokeLinecap="round" />
      <Rect x={78} y={106} width={32} height={8} rx={4} fill={colors.border} />
      {/* person badge */}
      <Circle cx={128} cy={112} r={22} fill={colors.primary} />
      <Circle cx={128} cy={105} r={7} fill={colors.white} />
      <Path d="M115 124c2-8 7-11 13-11s11 3 13 11" fill={colors.white} />
    </Svg>
  );
}

export default function StaffHomeScreen() {
  const navigation = useNavigation<any>();
  const employees = useStaffStore((s) => s.employees);
  const attendance = useStaffStore((s) => s.attendance);
  const setAttendance = useStaffStore((s) => s.setAttendance);
  const clearAttendance = useStaffStore((s) => s.clearAttendance);
  const [day, setDay] = useState(() => Date.now());
  const key = dayKey(day);
  const isToday = key === dayKey(Date.now());

  const counts = useMemo(() => {
    const c = { present: 0, half: 0, absent: 0, none: 0 };
    for (const e of employees) {
      const s = attendance[attendanceKey(e.id, key)];
      if (s) c[s]++;
      else c.none++;
    }
    return c;
  }, [employees, attendance, key]);

  const toggle = (employeeId: string, status: AttendanceStatus) => {
    haptic('light');
    if (attendance[attendanceKey(employeeId, key)] === status) clearAttendance(employeeId, key);
    else setAttendance(employeeId, key, status);
  };

  const shiftDay = (delta: number) => {
    haptic('light');
    setDay((d) => d + delta * DAY_MS);
  };

  return (
    <Screen padded={false}>
      <Header title="حضور الموظفين" />

      <View style={styles.dayBar}>
        <IconButton icon="chevron-forward" soft onPress={() => shiftDay(-1)} />
        <View style={styles.dayField}>
          <DateField value={day} onChange={setDay} />
        </View>
        <IconButton icon="chevron-back" soft onPress={() => shiftDay(1)} />
      </View>

      {employees.length > 0 && (
        <View style={styles.summary}>
          <AppText variant="caption" color={colors.textMuted}>
            {isToday ? 'اليوم' : 'اليوم المحدد'}
          </AppText>
          <View style={styles.summaryItems}>
            <AppText variant="caption" weight="semibold" color={colors.success}>{`حاضر ${counts.present}`}</AppText>
            <AppText variant="caption" weight="semibold" color={colors.warning}>{`نصف يوم ${counts.half}`}</AppText>
            <AppText variant="caption" weight="semibold" color={colors.danger}>{`غائب ${counts.absent}`}</AppText>
            <AppText variant="caption" color={colors.textFaint}>{`غير مسجل ${counts.none}`}</AppText>
          </View>
        </View>
      )}

      <FlatList
        data={employees}
        keyExtractor={(e) => e.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        renderItem={({ item, index }) => (
          <EmployeeRow
            employee={item}
            index={index}
            status={attendance[attendanceKey(item.id, key)]}
            onOpen={() => navigation.navigate('StaffEmployeeDetail', { id: item.id })}
            onToggle={(s) => toggle(item.id, s)}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <StaffIllustration />
            <AppText variant="title" weight="bold" center style={styles.emptyTitle}>
              لا يوجد موظفون بعد
            </AppText>
            <AppText color={colors.textMuted} center>
              أضف موظفيك لتسجيل الحضور اليومي وحساب الرواتب بسهولة
            </AppText>
          </View>
        }
      />

      <Fab icon="person-add" label="موظف جديد" onPress={() => navigation.navigate('StaffEmployeeForm')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  dayBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  dayField: { flex: 1 },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryItems: { flexDirection: 'row', gap: spacing.md },
  list: { padding: spacing.lg, paddingBottom: 120, gap: spacing.md, flexGrow: 1 },
  row: { gap: spacing.md },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowInfo: { flex: 1 },
  chips: { flexDirection: 'row', gap: spacing.sm },
  chipWrap: { flex: 1 },
  chip: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.sm },
  emptyTitle: { marginTop: spacing.md },
});

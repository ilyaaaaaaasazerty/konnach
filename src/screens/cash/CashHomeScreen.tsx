import { Ionicons } from '@expo/vector-icons';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useNavigation } from '@react-navigation/native';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { AppText, Button, Card, IconButton, MoneyText, Screen } from '../../components/ui';
import { balanceOf, CashEntry, entriesInRange, sumEntries, useCashStore } from '../../store/cash';
import { useSettingsStore } from '../../store/settings';
import { colors, radius, spacing } from '../../theme';
import { dayKey, endOfDay, formatDate, formatTime, haptic, startOfDay } from '../../utils/format';

const DAY = 24 * 60 * 60 * 1000;

function shiftDay(ms: number, by: number): number {
  const d = new Date(startOfDay(ms));
  d.setDate(d.getDate() + by);
  return d.getTime();
}

function CashBoxArt() {
  return (
    <Svg width={190} height={160} viewBox="0 0 190 160">
      <Circle cx={95} cy={84} r={70} fill={colors.primarySoft} />
      {/* note sliding into the box */}
      <Rect x={62} y={26} width={66} height={44} rx={7} fill={colors.success} />
      <Rect x={68} y={32} width={54} height={32} rx={4} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth={2} />
      <Circle cx={95} cy={48} r={9} fill="rgba(255,255,255,0.85)" />
      {/* box */}
      <Rect x={34} y={62} width={122} height={74} rx={14} fill={colors.surface2} stroke={colors.border} strokeWidth={2} />
      <Rect x={34} y={62} width={122} height={22} rx={11} fill={colors.primary} />
      <Rect x={70} y={70} width={50} height={6} rx={3} fill={colors.primaryDark} />
      <Circle cx={95} cy={112} r={13} fill={colors.bg} stroke={colors.border} strokeWidth={2} />
      <Path d="M95 106v8M91 112h8" stroke={colors.textMuted} strokeWidth={2.5} strokeLinecap="round" />
      {/* coins */}
      <Circle cx={30} cy={126} r={13} fill="#B7791F" />
      <Circle cx={30} cy={124} r={12} fill="#FBBF24" />
      <Circle cx={30} cy={124} r={7} fill="none" stroke="#B7791F" strokeWidth={2} />
      <Circle cx={164} cy={48} r={10} fill="#B7791F" />
      <Circle cx={164} cy={46.5} r={9} fill="#FBBF24" />
      <Circle cx={164} cy={46.5} r={5} fill="none" stroke="#B7791F" strokeWidth={1.6} />
    </Svg>
  );
}

function ActionButtons({ onAdd }: { onAdd: (type: 'in' | 'out') => void }) {
  return (
    <View style={styles.actions}>
      <Button title="دخل" icon="arrow-down" variant="success" onPress={() => onAdd('in')} style={styles.action} />
      <Button title="خرج" icon="arrow-up" variant="danger" onPress={() => onAdd('out')} style={styles.action} />
    </View>
  );
}

function EntryRow({ entry, index, onPress }: { entry: CashEntry; index: number; onPress: () => void }) {
  const isIn = entry.type === 'in';
  const fallback =
    entry.source === 'sale' ? 'بيع من المخزون' : entry.source === 'salary' ? 'دفع راتب' : isIn ? 'دخل' : 'خرج';
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 45).duration(280)}>
      <Pressable
        onPress={onPress}
        android_ripple={{ color: colors.surface2 }}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
      >
        <View style={[styles.rowIcon, { backgroundColor: isIn ? colors.successSoft : colors.dangerSoft }]}>
          <Ionicons name={isIn ? 'arrow-down' : 'arrow-up'} size={18} color={isIn ? colors.success : colors.danger} />
        </View>
        <View style={styles.rowText}>
          <AppText weight="semibold" numberOfLines={1}>
            {entry.note || fallback}
          </AppText>
          <AppText variant="caption" color={colors.textMuted}>
            {formatTime(entry.date)}
          </AppText>
        </View>
        <MoneyText amount={entry.amount} type={entry.type} size={16} weight="bold" />
      </Pressable>
    </Animated.View>
  );
}

export default function CashHomeScreen() {
  const navigation = useNavigation<any>();
  const businessName = useSettingsStore((s) => s.businessName);
  const entries = useCashStore((s) => s.entries);
  const [day, setDay] = useState(() => startOfDay(Date.now()));

  const today = startOfDay(Date.now());
  const isToday = dayKey(day) === dayKey(today);

  const dayEntries = useMemo(() => entriesInRange(entries, startOfDay(day), endOfDay(day)), [entries, day]);
  const dayTotals = useMemo(() => sumEntries(dayEntries), [dayEntries]);
  const balance = useMemo(() => balanceOf(entries), [entries]);

  const add = (type: 'in' | 'out') => {
    haptic('light');
    navigation.navigate('CashEntryForm', { type, date: day });
  };

  const move = (by: number) => {
    haptic('light');
    setDay((d) => shiftDay(d, by));
  };

  const pickDay = () => {
    DateTimePickerAndroid.open({
      value: new Date(day),
      mode: 'date',
      maximumDate: new Date(),
      onChange: (event, date) => {
        if (event.type === 'set' && date) setDay(startOfDay(date.getTime()));
      },
    });
  };

  const topBar = (
    <View style={styles.topBar}>
      <View style={styles.topText}>
        <AppText variant="h2" numberOfLines={1}>
          {businessName || 'دفتري'}
        </AppText>
        <AppText variant="caption" color={colors.textMuted}>
          دفتر الصندوق
        </AppText>
      </View>
      {entries.length > 0 ? (
        <IconButton icon="bar-chart-outline" soft onPress={() => navigation.navigate('CashReport')} />
      ) : null}
    </View>
  );

  if (entries.length === 0) {
    return (
      <Screen>
        {topBar}
        <Animated.View entering={FadeIn.duration(350)} style={styles.empty}>
          <CashBoxArt />
          <AppText variant="title" center style={styles.emptyText}>
            هنا يمكنك تسجيل كل مبيعاتك ومصاريفك
          </AppText>
          <ActionButtons onAdd={add} />
        </Animated.View>
      </Screen>
    );
  }

  const dayLabel = isToday ? 'اليوم' : dayKey(day) === dayKey(today - DAY) ? 'أمس' : formatDate(day);

  return (
    <Screen>
      {topBar}
      <FlatList
        data={dayEntries}
        // the day is part of the key so rows replay their entrance when the day changes
        keyExtractor={(e) => `${dayKey(day)}-${e.id}`}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View>
            <Card style={styles.balance}>
              <AppText variant="caption" color={colors.textMuted}>
                الرصيد في الصندوق
              </AppText>
              <MoneyText amount={balance} type={balance < 0 ? 'out' : 'neutral'} animated size={34} weight="bold" />
              <View style={styles.totals}>
                <View style={[styles.total, { backgroundColor: colors.successSoft }]}>
                  <AppText variant="caption" color={colors.textMuted}>
                    {isToday ? 'دخل اليوم' : 'دخل هذا اليوم'}
                  </AppText>
                  <MoneyText amount={dayTotals.in} type="in" animated size={17} weight="bold" />
                </View>
                <View style={[styles.total, { backgroundColor: colors.dangerSoft }]}>
                  <AppText variant="caption" color={colors.textMuted}>
                    {isToday ? 'خرج اليوم' : 'خرج هذا اليوم'}
                  </AppText>
                  <MoneyText amount={dayTotals.out} type="out" animated size={17} weight="bold" />
                </View>
              </View>
            </Card>

            {/* Ionicons do not mirror in RTL: "forward" points to the start side here. */}
            <View style={styles.daySelector}>
              <IconButton icon="chevron-forward" soft onPress={() => move(-1)} />
              <Pressable onPress={pickDay} style={styles.dayButton}>
                <Ionicons name="calendar-outline" size={18} color={colors.primary} />
                <AppText weight="semibold">{dayLabel}</AppText>
              </Pressable>
              <View style={isToday && styles.disabled}>
                <IconButton icon="chevron-back" soft onPress={() => (isToday ? undefined : move(1))} />
              </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          <Animated.View key={dayKey(day)} entering={FadeIn.duration(250)} style={styles.noDay}>
            <Ionicons name="receipt-outline" size={34} color={colors.textFaint} />
            <AppText color={colors.textMuted} center>
              لا توجد عمليات في هذا اليوم
            </AppText>
          </Animated.View>
        }
        renderItem={({ item, index }) => (
          <EntryRow
            entry={item}
            index={index}
            onPress={() => navigation.navigate('CashEntryForm', { id: item.id })}
          />
        )}
      />
      <View style={styles.bottom}>
        <ActionButtons onAdd={add} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  topText: { flex: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl, gap: spacing.lg },
  emptyText: { marginBottom: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.md, alignSelf: 'stretch' },
  action: { flex: 1 },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.sm },
  balance: { gap: spacing.xs, alignItems: 'center' },
  totals: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md, alignSelf: 'stretch' },
  total: { flex: 1, borderRadius: radius.md, padding: spacing.md, gap: 2 },
  daySelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  dayButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  disabled: { opacity: 0.3 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    overflow: 'hidden',
  },
  rowIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1 },
  noDay: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl },
  bottom: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
});

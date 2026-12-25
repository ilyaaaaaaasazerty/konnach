import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import {
  AppText,
  Avatar,
  Button,
  Card,
  Fab,
  MoneyText,
  Screen,
  SearchBar,
  SegmentedControl,
} from '../../components/ui';
import { ContactKind, contactSummaries, creditTotals, useCreditStore } from '../../store/credit';
import { useSettingsStore } from '../../store/settings';
import { colors, radius, spacing } from '../../theme';
import { formatDate, haptic } from '../../utils/format';

const KIND_OPTIONS = [
  { key: 'customer', label: 'الزبائن' },
  { key: 'supplier', label: 'المورّدون' },
];

function EmptyArt() {
  return (
    <Animated.View entering={ZoomIn.duration(400)} style={styles.art}>
      <View style={styles.artRing}>
        <View style={styles.artCore}>
          <Ionicons name="book" size={56} color={colors.primary} />
        </View>
      </View>
      <View style={[styles.artChip, { top: 6, end: 2, backgroundColor: colors.successSoft }]}>
        <Ionicons name="arrow-down" size={18} color={colors.success} />
      </View>
      <View style={[styles.artChip, { bottom: 10, start: 0, backgroundColor: colors.dangerSoft }]}>
        <Ionicons name="arrow-up" size={18} color={colors.danger} />
      </View>
      <View style={[styles.artChip, { bottom: 0, end: 18, backgroundColor: colors.surface2 }]}>
        <Ionicons name="people" size={18} color={colors.textMuted} />
      </View>
    </Animated.View>
  );
}

export default function CreditHomeScreen() {
  const navigation = useNavigation<any>();
  const businessName = useSettingsStore((s) => s.businessName);
  const contacts = useCreditStore((s) => s.contacts);
  const transactions = useCreditStore((s) => s.transactions);
  const [kind, setKind] = useState<ContactKind>('customer');
  const [query, setQuery] = useState('');

  const summaries = useMemo(() => contactSummaries(contacts, transactions), [contacts, transactions]);
  const totals = useMemo(() => creditTotals(contacts, transactions), [contacts, transactions]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contacts
      .filter((c) => c.kind === kind)
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.phone ?? '').includes(q))
      .sort((a, b) => summaries[b.id].lastActivity - summaries[a.id].lastActivity);
  }, [contacts, kind, query, summaries]);

  const addContact = (k: ContactKind) => {
    haptic('light');
    navigation.navigate('CreditContactForm', { kind: k });
  };

  const topBar = (
    <View style={styles.topBar}>
      <View style={styles.logo}>
        <Ionicons name="storefront" size={20} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <AppText variant="title" weight="bold" numberOfLines={1}>
          {businessName || 'دفتري'}
        </AppText>
        <AppText variant="caption" color={colors.textMuted}>
          دفتر الديون
        </AppText>
      </View>
    </View>
  );

  if (contacts.length === 0) {
    return (
      <Screen padded={false}>
        {topBar}
        <View style={styles.empty}>
          <EmptyArt />
          <AppText variant="h2" weight="bold" center>
            دفتر ديونك فارغ
          </AppText>
          <AppText color={colors.textMuted} center style={{ marginTop: spacing.sm }}>
            هنا يمكنك تسجيل ديون زبائنك ومورّديك
          </AppText>
          <View style={styles.emptyButtons}>
            <Button title="إضافة زبون" icon="person-add" onPress={() => addContact('customer')} style={{ flex: 1 }} />
            <Button
              title="إضافة مورّد"
              icon="cube"
              variant="soft"
              onPress={() => addContact('supplier')}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen padded={false}>
      {topBar}
      <FlatList
        data={list}
        keyExtractor={(c) => c.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={{ gap: spacing.md, marginBottom: spacing.md }}>
            <View style={styles.summaryRow}>
              <Card style={styles.summaryCard}>
                <View style={styles.summaryLabel}>
                  <Ionicons name="arrow-down-circle" size={18} color={colors.danger} />
                  <AppText variant="caption" color={colors.textMuted}>
                    ستأخذ
                  </AppText>
                </View>
                <MoneyText amount={totals.toReceive} type="out" animated size={20} weight="bold" />
              </Card>
              <Card style={styles.summaryCard}>
                <View style={styles.summaryLabel}>
                  <Ionicons name="arrow-up-circle" size={18} color={colors.success} />
                  <AppText variant="caption" color={colors.textMuted}>
                    ستدفع
                  </AppText>
                </View>
                <MoneyText amount={totals.toPay} type="in" animated size={20} weight="bold" />
              </Card>
            </View>
            <SegmentedControl options={KIND_OPTIONS} value={kind} onChange={(k: string) => setKind(k as ContactKind)} />
            <SearchBar value={query} onChangeText={setQuery} placeholder="ابحث بالاسم أو الهاتف" />
          </View>
        }
        ListEmptyComponent={
          <View style={styles.noResults}>
            <Ionicons name="search" size={36} color={colors.textFaint} />
            <AppText color={colors.textMuted} center style={{ marginTop: spacing.sm }}>
              {query.trim()
                ? 'لا توجد نتائج مطابقة'
                : kind === 'customer'
                  ? 'لم تضف أي زبون بعد'
                  : 'لم تضف أي مورّد بعد'}
            </AppText>
          </View>
        }
        renderItem={({ item, index }) => {
          const s = summaries[item.id];
          return (
            <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 40).duration(250)}>
              <Pressable
                onPress={() => navigation.navigate('CreditContactDetail', { id: item.id })}
                android_ripple={{ color: colors.surface2 }}
                style={styles.row}
              >
                <Avatar name={item.name} size={44} />
                <View style={{ flex: 1 }}>
                  <AppText weight="semibold" numberOfLines={1}>
                    {item.name}
                  </AppText>
                  <AppText variant="caption" color={colors.textMuted}>
                    {formatDate(s.lastActivity)}
                  </AppText>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <MoneyText
                    amount={Math.abs(s.balance)}
                    type={s.balance > 0 ? 'out' : s.balance < 0 ? 'in' : 'neutral'}
                    weight="bold"
                  />
                  <AppText variant="caption" color={colors.textFaint}>
                    {s.balance > 0 ? 'عليه' : s.balance < 0 ? 'له' : 'مسوّى'}
                  </AppText>
                </View>
              </Pressable>
            </Animated.View>
          );
        }}
      />
      <Fab
        icon="person-add"
        label={kind === 'customer' ? 'إضافة زبون' : 'إضافة مورّد'}
        onPress={() => addContact(kind)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  logo: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  emptyButtons: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xl, alignSelf: 'stretch' },
  art: { width: 180, height: 180, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xl },
  artRing: {
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  artCore: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  artChip: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  listContent: { paddingHorizontal: spacing.lg, paddingBottom: 110 },
  summaryRow: { flexDirection: 'row', gap: spacing.md },
  summaryCard: { flex: 1, gap: spacing.xs },
  summaryLabel: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  noResults: { alignItems: 'center', paddingVertical: spacing.xxl },
});

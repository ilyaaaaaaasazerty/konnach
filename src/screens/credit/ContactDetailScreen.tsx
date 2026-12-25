import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as Linking from 'expo-linking';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  AppText,
  Avatar,
  BottomSheet,
  Button,
  Card,
  Header,
  IconButton,
  IoniconName,
  ListRow,
  MoneyText,
  Screen,
  confirm,
  toast,
} from '../../components/ui';
import { Contact, CreditTx, contactHistory, useCreditStore } from '../../store/credit';
import { useSettingsStore } from '../../store/settings';
import { colors, radius, spacing } from '../../theme';
import { dayKey, formatDate, formatMoney, formatTime, haptic } from '../../utils/format';

type Row = { kind: 'day'; key: string; label: string } | { kind: 'tx'; key: string; tx: CreditTx; running: number };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Digits only, international form for WhatsApp (local 0XXXXXXXXX => 213XXXXXXXXX). */
function waPhone(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('0')) return '213' + d.slice(1);
  return d;
}

function balanceSentence(c: Contact, balance: number): string {
  if (balance > 0) return `${c.name} مدين لك بهذا المبلغ`;
  if (balance < 0) return `أنت مدين لـ ${c.name} بهذا المبلغ`;
  return 'الحساب مسوّى، لا ديون بينكما';
}

function statementHtml(
  c: Contact,
  history: { tx: CreditTx; running: number }[],
  balance: number,
  businessName: string,
): string {
  const rows = history
    .map(
      ({ tx, running }) => `<tr>
        <td>${formatDate(tx.date)}</td>
        <td>${esc(tx.note ?? '')}</td>
        <td class="gave">${tx.type === 'gave' ? formatMoney(tx.amount, false) : ''}</td>
        <td class="got">${tx.type === 'got' ? formatMoney(tx.amount, false) : ''}</td>
        <td>${formatMoney(running, false)}</td>
      </tr>`,
    )
    .join('');
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/>
  <style>
    body{font-family:sans-serif;padding:24px;color:#111}
    h1{font-size:22px;margin:0 0 4px} .muted{color:#666;font-size:13px}
    .box{border:1px solid #ddd;border-radius:8px;padding:12px;margin:16px 0;font-size:16px}
    table{width:100%;border-collapse:collapse;font-size:13px}
    th,td{border:1px solid #ddd;padding:8px;text-align:right}
    th{background:#f3f3f3} .gave{color:#c0392b} .got{color:#1e8449}
  </style></head><body>
  <h1>كشف حساب</h1>
  <div class="muted">${esc(businessName || 'دفتري')} — ${formatDate(Date.now())}</div>
  <div class="box"><b>${esc(c.name)}</b>${c.phone ? ' — ' + esc(c.phone) : ''}<br/>
    ${esc(balanceSentence(c, balance))}${balance !== 0 ? ': <b>' + formatMoney(Math.abs(balance)) + '</b>' : ''}</div>
  <table><thead><tr><th>التاريخ</th><th>ملاحظة</th><th>أعطيت</th><th>أخذت</th><th>الرصيد</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="5">لا توجد عمليات</td></tr>'}</tbody></table>
  </body></html>`;
}

export default function ContactDetailScreen() {
  const navigation = useNavigation<any>();
  const { id } = (useRoute<any>().params ?? {}) as { id: string };
  const contact = useCreditStore((s) => s.contacts.find((c) => c.id === id));
  const transactions = useCreditStore((s) => s.transactions);
  const removeContact = useCreditStore((s) => s.removeContact);
  const businessName = useSettingsStore((s) => s.businessName);
  const [menu, setMenu] = useState(false);
  const [sharing, setSharing] = useState(false);

  const history = useMemo(() => contactHistory(transactions, id), [transactions, id]);
  const balance = history.length ? history[history.length - 1].running : 0;

  const rows = useMemo(() => {
    const out: Row[] = [];
    let last = '';
    for (let i = history.length - 1; i >= 0; i--) {
      const h = history[i];
      const k = dayKey(h.tx.date);
      if (k !== last) {
        last = k;
        out.push({ kind: 'day', key: 'd' + k, label: formatDate(h.tx.date) });
      }
      out.push({ kind: 'tx', key: h.tx.id, tx: h.tx, running: h.running });
    }
    return out;
  }, [history]);

  if (!contact) {
    return (
      <Screen>
        <Header title="دفتر الديون" />
      </Screen>
    );
  }

  const open = async (url: string, failMessage: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      toast(failMessage);
    }
  };

  const needPhone = () => {
    if (contact.phone) return true;
    toast('لا يوجد رقم هاتف لهذا الحساب');
    return false;
  };

  const call = () => {
    if (needPhone()) open(`tel:${contact.phone!.replace(/[^\d+]/g, '')}`, 'تعذّر فتح تطبيق الهاتف');
  };

  const reminderText = () =>
    `السلام عليكم ${contact.name}،\nنذكّركم بأن المبلغ المستحق عليكم لدى ${businessName || 'محلّنا'} هو ${formatMoney(balance)}.\nشكراً لكم.`;

  const canRemind = () => {
    if (!needPhone()) return false;
    if (balance <= 0) {
      toast('لا يوجد مبلغ مستحق على هذا الحساب');
      return false;
    }
    return true;
  };

  const remindWhatsApp = () => {
    setMenu(false);
    if (canRemind())
      open(
        `whatsapp://send?phone=${waPhone(contact.phone!)}&text=${encodeURIComponent(reminderText())}`,
        'واتساب غير مثبّت على هذا الهاتف',
      );
  };

  const remindSms = () => {
    setMenu(false);
    if (canRemind())
      open(
        `sms:${contact.phone!.replace(/[^\d+]/g, '')}?body=${encodeURIComponent(reminderText())}`,
        'تعذّر فتح تطبيق الرسائل',
      );
  };

  const sharePdf = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const { uri } = await Print.printToFileAsync({ html: statementHtml(contact, history, balance, businessName) });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `كشف حساب ${contact.name}` });
    } catch {
      toast('تعذّر إنشاء كشف الحساب');
    } finally {
      setSharing(false);
    }
  };

  const remove = () => {
    setMenu(false);
    confirm(
      'حذف الحساب',
      `سيتم حذف ${contact.name} وكل عملياته نهائياً. هل أنت متأكد؟`,
      () => {
        haptic('medium');
        navigation.goBack();
        removeContact(contact.id);
        toast('تم حذف الحساب');
      },
      'حذف',
    );
  };

  const addTx = (type: 'gave' | 'got') => {
    haptic('light');
    navigation.navigate('CreditTxForm', { contactId: contact.id, type });
  };

  const quick: { icon: IoniconName; label: string; onPress: () => void }[] = [
    { icon: 'call', label: 'اتصال', onPress: call },
    { icon: 'notifications', label: 'تذكير', onPress: () => setMenu(true) },
    { icon: 'document-text', label: 'كشف PDF', onPress: sharePdf },
  ];

  return (
    <Screen padded={false}>
      <View style={{ paddingHorizontal: spacing.lg }}>
        <Header
          title={contact.name}
          right={
            <View style={{ flexDirection: 'row', gap: spacing.xs }}>
              <IconButton
                icon="create-outline"
                onPress={() => navigation.navigate('CreditContactForm', { id: contact.id })}
              />
              <IconButton icon="trash-outline" color={colors.danger} onPress={remove} />
            </View>
          }
        />
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={{ gap: spacing.md, marginBottom: spacing.sm }}>
            <Card style={styles.balanceCard}>
              <Avatar name={contact.name} size={52} />
              <AppText variant="caption" color={colors.textMuted}>
                {contact.kind === 'customer' ? 'زبون' : 'مورّد'}
                {contact.phone ? ` · ${contact.phone}` : ''}
              </AppText>
              <MoneyText
                amount={Math.abs(balance)}
                type={balance > 0 ? 'out' : balance < 0 ? 'in' : 'neutral'}
                animated
                size={32}
                weight="bold"
              />
              <AppText center color={colors.text} weight="semibold">
                {balanceSentence(contact, balance)}
              </AppText>
              {contact.note ? (
                <AppText variant="caption" center color={colors.textMuted}>
                  {contact.note}
                </AppText>
              ) : null}
            </Card>
            <View style={styles.quickRow}>
              {quick.map((q) => (
                <Pressable
                  key={q.label}
                  onPress={q.onPress}
                  android_ripple={{ color: colors.surface2 }}
                  style={styles.quick}
                >
                  <Ionicons name={q.icon} size={20} color={colors.primary} />
                  <AppText variant="caption" weight="semibold">
                    {q.label}
                  </AppText>
                </Pressable>
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.noTx}>
            <Ionicons name="receipt-outline" size={40} color={colors.textFaint} />
            <AppText color={colors.textMuted} center style={{ marginTop: spacing.sm }}>
              لا توجد عمليات بعد. سجّل أول عملية من الأزرار في الأسفل.
            </AppText>
          </View>
        }
        renderItem={({ item, index }) => {
          if (item.kind === 'day') {
            return (
              <AppText variant="caption" color={colors.textMuted} weight="semibold" style={styles.day}>
                {item.label}
              </AppText>
            );
          }
          const { tx, running } = item;
          const got = tx.type === 'got';
          return (
            <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 35).duration(250)}>
              <Pressable
                onPress={() => navigation.navigate('CreditTxForm', { contactId: contact.id, id: tx.id })}
                android_ripple={{ color: colors.surface2 }}
                style={styles.tx}
              >
                <View style={[styles.txIcon, { backgroundColor: got ? colors.successSoft : colors.dangerSoft }]}>
                  <Ionicons
                    name={got ? 'arrow-down' : 'arrow-up'}
                    size={18}
                    color={got ? colors.success : colors.danger}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText weight="semibold" numberOfLines={1}>
                    {tx.note || (got ? 'أخذت' : 'أعطيت')}
                  </AppText>
                  <AppText variant="caption" color={colors.textFaint}>
                    {formatTime(tx.createdAt)} · الرصيد {formatMoney(running)}
                  </AppText>
                </View>
                <MoneyText amount={tx.amount} type={got ? 'in' : 'out'} weight="bold" />
              </Pressable>
            </Animated.View>
          );
        }}
      />
      <View style={styles.bottom}>
        <Button title="أعطيت" icon="arrow-up" variant="danger" onPress={() => addTx('gave')} style={{ flex: 1 }} />
        <Button title="أخذت" icon="arrow-down" variant="success" onPress={() => addTx('got')} style={{ flex: 1 }} />
      </View>

      <BottomSheet visible={menu} onClose={() => setMenu(false)} title="إرسال تذكير بالدفع">
        <ListRow
          title="واتساب"
          subtitle="فتح واتساب برسالة جاهزة فيها المبلغ"
          icon="logo-whatsapp"
          onPress={remindWhatsApp}
        />
        <ListRow title="رسالة نصية" subtitle="فتح تطبيق الرسائل برسالة جاهزة" icon="chatbubble-ellipses" onPress={remindSms} />
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  balanceCard: { alignItems: 'center', gap: spacing.xs },
  quickRow: { flexDirection: 'row', gap: spacing.sm },
  quick: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  day: { marginTop: spacing.md, marginBottom: spacing.sm },
  tx: {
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
  txIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  noTx: { alignItems: 'center', paddingVertical: spacing.xxl },
  bottom: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
});

import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { describeAction, executeAction, matchProducts } from '../../assistant';
import type { ActionCard, ProductRef, ProposedAction } from '../../assistant';
import {
  AppText,
  BottomSheet,
  Button,
  IconButton,
  Input,
  IoniconName,
  PressableScale,
  SearchBar,
  SegmentedControl,
} from '../../components/ui';
import { useAssistantStore } from '../../store/assistant';
import { useCreditStore } from '../../store/credit';
import { Product, useInventoryStore } from '../../store/inventory';
import { colors, radius, spacing } from '../../theme';
import { formatMoney, haptic, parseAmount } from '../../utils/format';

type Described = ReturnType<typeof describeAction>;
type Candidate = { productId: string; name: string };

const plain = (n: number) => String(Math.round(n * 1000) / 1000);
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

/* ------------------------------------------------------------------ */
/* Helpers shared with the home screen ("confirm all").                */
/* ------------------------------------------------------------------ */

function safeDescribe(action: ProposedAction): Described {
  try {
    return describeAction(action);
  } catch {
    return { title: 'إجراء', icon: 'help-circle-outline', rows: [], problems: ['تعذّر قراءة هذا الإجراء'], unresolved: [] };
  }
}

export function isCardReady(card: ActionCard): boolean {
  if (card.status !== 'pending') return false;
  const d = safeDescribe(card.action);
  return d.problems.length === 0 && d.unresolved.length === 0;
}

/** Executes one pending card through the engine and stores the outcome on the card. Returns true when saved. */
export function confirmCard(messageId: string, card: ActionCard): boolean {
  if (!isCardReady(card)) return false;
  let result: ReturnType<typeof executeAction>;
  try {
    result = executeAction(card.action);
  } catch {
    result = { ok: false, resultText: 'تعذّر تنفيذ الإجراء' };
  }
  useAssistantStore.getState().updateCard(messageId, card.id, {
    status: result.ok ? 'done' : 'failed',
    resultText: result.resultText,
    resultRoute: result.resultRoute,
  });
  return result.ok;
}

function productRefs(action: ProposedAction): { path: string; ref: ProductRef }[] {
  switch (action.kind) {
    case 'stock_add':
    case 'stock_remove':
    case 'product_update':
      return [{ path: 'product', ref: action.product }];
    case 'invoice_create':
      return action.lines.map((l, i) => ({ path: `lines.${i}.product`, ref: l.product }));
    default:
      return [];
  }
}

/** Returns a copy of the action with the product at `path` set. Tolerant of the path syntax ("lines.0.product", "lines[0]"…). */
function setProductAtPath(action: ProposedAction, path: string, heard: string, productId: string): ProposedAction {
  const next = clone(action);
  let node: any = next;
  for (const token of String(path ?? '').split(/[.[\]/]+/).filter(Boolean)) {
    if (node == null || typeof node !== 'object') break;
    node = node[/^\d+$/.test(token) ? Number(token) : token];
  }
  if (node && typeof node === 'object' && !('heard' in node) && node.product && typeof node.product === 'object') {
    node = node.product;
  }
  if (node && typeof node === 'object' && 'heard' in node && node !== next) {
    node.productId = productId;
    return next;
  }
  const refs = productRefs(next).map((r) => r.ref);
  const hit = refs.find((r) => r.heard === heard && !r.productId) ?? refs.find((r) => r.heard === heard);
  if (hit) hit.productId = productId;
  return next;
}

function iconName(name: string): IoniconName {
  return name in Ionicons.glyphMap ? (name as IoniconName) : 'flash-outline';
}

/* ------------------------------------------------------------------ */
/* Product choice: suggestions first, then the searchable full list.   */
/* ------------------------------------------------------------------ */

function ProductPickList({
  heard,
  candidates,
  onPick,
}: {
  heard: string;
  candidates: Candidate[];
  onPick: (productId: string) => void;
}) {
  const products = useInventoryStore((s) => s.products);
  const spokenNames = useAssistantStore((s) => s.spokenNames);
  const [query, setQuery] = useState('');

  const suggested = useMemo(() => {
    const known = candidates.filter((c) => products.some((p) => p.id === c.productId));
    if (known.length > 0) return known;
    try {
      return matchProducts(heard, 4).map((m) => ({ productId: m.productId, name: m.name }));
    } catch {
      return [];
    }
  }, [candidates, heard, products]);

  const { list, more } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const skip = new Set(q ? [] : suggested.map((s) => s.productId));
    const all = products
      .filter((p) => !skip.has(p.id))
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.barcode ?? '').includes(q) ||
          (spokenNames?.[p.id] ?? []).some((n) => n.toLowerCase().includes(q)),
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    return { list: all.slice(0, 40), more: all.length - 40 };
  }, [products, query, suggested, spokenNames]);

  const row = (id: string, name: string, product: Product | undefined, highlighted: boolean) => (
    <Pressable
      key={id}
      onPress={() => onPick(id)}
      android_ripple={{ color: colors.surface2 }}
      style={[styles.pickRow, highlighted && styles.pickRowHighlighted]}
    >
      <Ionicons name={highlighted ? 'sparkles' : 'cube-outline'} size={18} color={highlighted ? colors.primary : colors.textFaint} />
      <View style={styles.flex}>
        <AppText weight="semibold" numberOfLines={1}>
          {name}
        </AppText>
        {product ? (
          <AppText variant="caption" color={product.quantity <= 0 ? colors.danger : colors.textMuted}>
            المتوفر: {plain(product.quantity)}
            {product.unit ? ` ${product.unit}` : ''} · {formatMoney(product.salePrice)}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );

  return (
    <View style={styles.pickList}>
      <AppText color={colors.textMuted}>
        سمعتُ: <AppText weight="bold">«{heard}»</AppText>
      </AppText>
      {suggested.length > 0 && !query.trim() ? (
        <>
          <AppText variant="caption" color={colors.textMuted}>
            ربما تقصد
          </AppText>
          {suggested.map((c) =>
            row(
              c.productId,
              c.name,
              products.find((p) => p.id === c.productId),
              true,
            ),
          )}
        </>
      ) : null}
      <SearchBar value={query} onChangeText={setQuery} placeholder="ابحث في كل المنتجات" />
      {list.map((p) => row(p.id, p.name, p, false))}
      {list.length === 0 ? (
        <AppText color={colors.textMuted} center style={styles.pickEmpty}>
          {products.length === 0 ? 'لا توجد منتجات في المخزون بعد' : 'لا توجد منتجات مطابقة'}
        </AppText>
      ) : null}
      {more > 0 ? (
        <AppText variant="caption" color={colors.textFaint} center>
          و{more} منتجاً آخر… اكتب في البحث لإيجاده
        </AppText>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Light editing of a proposal.                                        */
/* ------------------------------------------------------------------ */

function NumField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: number | undefined;
  /** undefined = the field was left empty */
  onChange: (v: number | undefined) => void;
  placeholder?: string;
}) {
  const [text, setText] = useState(value == null ? '' : plain(value));
  return (
    <Input
      label={label}
      value={text}
      onChangeText={(t) => {
        setText(t);
        onChange(t.trim() === '' ? undefined : Math.max(0, parseAmount(t)));
      }}
      keyboardType="decimal-pad"
      selectTextOnFocus
      placeholder={placeholder ?? '0'}
    />
  );
}

function EditSheet({
  visible,
  action,
  onClose,
  onSave,
}: {
  visible: boolean;
  action: ProposedAction;
  onClose: () => void;
  onSave: (next: ProposedAction) => void;
}) {
  const products = useInventoryStore((s) => s.products);
  const [draft, setDraft] = useState<ProposedAction>(action);
  const [picking, setPicking] = useState<{ path: string; heard: string } | null>(null);
  /** Bumped on open so the numeric fields re-read their values. */
  const [session, setSession] = useState(0);

  useEffect(() => {
    if (!visible) return;
    setDraft(clone(action));
    setPicking(null);
    setSession((n) => n + 1);
  }, [visible, action]);

  const patch = (p: object) => setDraft((d) => ({ ...d, ...p }) as ProposedAction);
  const nameOf = (ref: ProductRef) => products.find((p) => p.id === ref.productId)?.name;

  const productRow = (path: string, ref: ProductRef) => {
    const name = nameOf(ref);
    return (
      <View style={styles.editProduct}>
        <View style={styles.flex}>
          <AppText weight="semibold" color={name ? colors.text : colors.warning} numberOfLines={2}>
            {name ?? `«${ref.heard}» غير معروف`}
          </AppText>
          {name && ref.heard && ref.heard !== name ? (
            <AppText variant="caption" color={colors.textFaint} numberOfLines={1}>
              سمعتُ: {ref.heard}
            </AppText>
          ) : null}
        </View>
        <Button
          title={name ? 'تغيير' : 'اختر'}
          icon="swap-horizontal"
          variant="soft"
          small
          onPress={() => setPicking({ path, heard: ref.heard })}
        />
      </View>
    );
  };

  let form: React.ReactNode = null;
  const k = session;
  switch (draft.kind) {
    case 'cash_entry':
      form = (
        <>
          <SegmentedControl
            options={[
              { key: 'in', label: 'دخل' },
              { key: 'out', label: 'خرج' },
            ]}
            value={draft.type}
            onChange={(key) => patch({ type: key })}
          />
          <View style={styles.gap} />
          <NumField key={`a${k}`} label="المبلغ" value={draft.amount} onChange={(v) => patch({ amount: v ?? 0 })} />
          <Input label="ملاحظة" value={draft.note ?? ''} onChangeText={(t) => patch({ note: t })} />
        </>
      );
      break;
    case 'credit_tx':
      form = (
        <>
          <Input label="اسم الزبون" value={draft.contactName} onChangeText={(t) => patch({ contactName: t })} />
          <SegmentedControl
            options={[
              { key: 'customer_owes', label: 'دين عليه' },
              { key: 'customer_paid', label: 'دفع لي' },
            ]}
            value={draft.direction}
            onChange={(key) => patch({ direction: key })}
          />
          <View style={styles.gap} />
          <NumField key={`a${k}`} label="المبلغ" value={draft.amount} onChange={(v) => patch({ amount: v ?? 0 })} />
          <Input label="ملاحظة" value={draft.note ?? ''} onChangeText={(t) => patch({ note: t })} />
        </>
      );
      break;
    case 'product_add':
      form = (
        <>
          <Input label="اسم المنتج" value={draft.name} onChangeText={(t) => patch({ name: t })} />
          <View style={styles.pair}>
            <View style={styles.flex}>
              <NumField key={`s${k}`} label="سعر البيع" value={draft.salePrice} onChange={(v) => patch({ salePrice: v ?? 0 })} />
            </View>
            <View style={styles.flex}>
              <NumField key={`c${k}`} label="سعر الشراء" value={draft.costPrice} onChange={(v) => patch({ costPrice: v ?? 0 })} />
            </View>
          </View>
          <NumField key={`q${k}`} label="الكمية" value={draft.quantity} onChange={(v) => patch({ quantity: v ?? 0 })} />
        </>
      );
      break;
    case 'stock_add':
    case 'stock_remove':
      form = (
        <>
          {productRow('product', draft.product)}
          <NumField key={`q${k}`} label="الكمية" value={draft.quantity} onChange={(v) => patch({ quantity: v ?? 0 })} />
        </>
      );
      break;
    case 'product_update':
      form = (
        <>
          {productRow('product', draft.product)}
          <View style={styles.pair}>
            <View style={styles.flex}>
              <NumField
                key={`s${k}`}
                label="سعر البيع الجديد"
                value={draft.salePrice}
                onChange={(v) => patch({ salePrice: v })}
                placeholder="بدون تغيير"
              />
            </View>
            <View style={styles.flex}>
              <NumField
                key={`c${k}`}
                label="سعر الشراء الجديد"
                value={draft.costPrice}
                onChange={(v) => patch({ costPrice: v })}
                placeholder="بدون تغيير"
              />
            </View>
          </View>
          <Input
            label="الاسم الجديد"
            value={draft.name ?? ''}
            onChangeText={(t) => patch({ name: t.trim() ? t : undefined })}
            placeholder="بدون تغيير"
          />
        </>
      );
      break;
    case 'invoice_create': {
      const lines = draft.lines;
      const setLine = (i: number, p: object) => patch({ lines: lines.map((l, j) => (j === i ? { ...l, ...p } : l)) });
      form = (
        <>
          {lines.map((l, i) => {
            const product = products.find((p) => p.id === l.product.productId);
            return (
              <View key={`${k}-${i}-${lines.length}`} style={styles.editLine}>
                {productRow(`lines.${i}.product`, l.product)}
                <View style={styles.editLineBottom}>
                  <View style={styles.stepper}>
                    <IconButton
                      icon="add"
                      soft
                      size={18}
                      color={colors.primary}
                      onPress={() => {
                        haptic('light');
                        setLine(i, { quantity: Math.round((l.quantity + 1) * 1000) / 1000 });
                      }}
                      accessibilityLabel="زيادة الكمية"
                    />
                    <AppText weight="bold" center style={styles.qty}>
                      {plain(l.quantity)}
                    </AppText>
                    <IconButton
                      icon={l.quantity <= 1 ? 'trash-outline' : 'remove'}
                      soft
                      size={18}
                      color={l.quantity <= 1 ? colors.danger : colors.text}
                      disabled={l.quantity <= 1 && lines.length === 1}
                      onPress={() => {
                        haptic('light');
                        if (l.quantity <= 1) patch({ lines: lines.filter((_, j) => j !== i) });
                        else setLine(i, { quantity: Math.round((l.quantity - 1) * 1000) / 1000 });
                      }}
                      accessibilityLabel="إنقاص الكمية"
                    />
                  </View>
                  <View style={styles.flex}>
                    <NumField
                      label="سعر الوحدة"
                      value={l.unitPrice}
                      onChange={(v) => setLine(i, { unitPrice: v })}
                      placeholder={product ? plain(product.salePrice) : '0'}
                    />
                  </View>
                </View>
              </View>
            );
          })}
          <View style={styles.pair}>
            <View style={styles.flex}>
              <NumField
                key={`d${k}`}
                label="الخصم (مبلغ)"
                value={draft.discount}
                onChange={(v) => patch({ discount: v })}
              />
            </View>
            <View style={styles.flex}>
              <NumField
                key={`p${k}`}
                label="المبلغ المدفوع"
                value={draft.paid}
                onChange={(v) => patch({ paid: v })}
                placeholder="المجموع كاملاً"
              />
            </View>
          </View>
          <Input
            label="الزبون (اختياري)"
            value={draft.customerName ?? ''}
            onChangeText={(t) => patch({ customerName: t.trim() ? t : undefined })}
            placeholder="اسم الزبون"
          />
        </>
      );
      break;
    }
  }

  return (
    <BottomSheet
      visible={visible}
      onClose={picking ? () => setPicking(null) : onClose}
      title={picking ? 'اختر المنتج' : 'تعديل قبل التأكيد'}
    >
      {picking ? (
        <ProductPickList
          heard={picking.heard}
          candidates={[]}
          onPick={(productId) => {
            haptic('light');
            if (picking.heard.trim()) useAssistantStore.getState().learnCorrection(picking.heard, productId);
            setDraft((d) => setProductAtPath(d, picking.path, picking.heard, productId));
            setPicking(null);
          }}
        />
      ) : (
        <>
          {form}
          <Button title="حفظ التعديل" icon="checkmark" onPress={() => onSave(draft)} />
          <AppText variant="caption" color={colors.textFaint} center style={styles.editHint}>
            لن يُسجَّل شيء قبل أن تضغط «تأكيد» على البطاقة
          </AppText>
        </>
      )}
    </BottomSheet>
  );
}

/* ------------------------------------------------------------------ */
/* The card.                                                           */
/* ------------------------------------------------------------------ */

export function ActionCardView({ messageId, card }: { messageId: string; card: ActionCard }) {
  const navigation = useNavigation<any>();
  // describeAction reads these stores: subscribe so the card follows stock / contact changes.
  const products = useInventoryStore((s) => s.products);
  const contacts = useCreditStore((s) => s.contacts);
  const info = useMemo(() => safeDescribe(card.action), [card.action, products, contacts]);

  const [editing, setEditing] = useState(false);
  const [resolving, setResolving] = useState<Described['unresolved'][number] | null>(null);
  const lock = useRef(false);

  const pending = card.status === 'pending';
  const ready = pending && info.problems.length === 0 && info.unresolved.length === 0;

  const onConfirm = () => {
    if (lock.current || !ready) return;
    lock.current = true;
    const ok = confirmCard(messageId, card);
    haptic(ok ? 'success' : 'error');
    lock.current = false;
  };

  const store = () => useAssistantStore.getState();

  const onCancel = () => {
    haptic('light');
    store().updateCard(messageId, card.id, { status: 'cancelled' });
  };

  const onPickUnresolved = (productId: string) => {
    if (!resolving) return;
    haptic('light');
    if (resolving.heard.trim()) store().learnCorrection(resolving.heard, productId);
    store().replaceCardAction(messageId, card.id, setProductAtPath(card.action, resolving.path, resolving.heard, productId));
    setResolving(null);
  };

  const tint =
    card.status === 'done' ? colors.success : card.status === 'failed' ? colors.danger : pending ? colors.primary : colors.textFaint;

  const badge =
    card.status === 'done'
      ? { label: 'تم', icon: 'checkmark-circle' as IoniconName, color: colors.success, bg: colors.successSoft }
      : card.status === 'cancelled'
        ? { label: 'ملغى', icon: 'close-circle' as IoniconName, color: colors.textMuted, bg: colors.surface2 }
        : card.status === 'failed'
          ? { label: 'لم يُنفَّذ', icon: 'alert-circle' as IoniconName, color: colors.danger, bg: colors.dangerSoft }
          : { label: 'بانتظار تأكيدك', icon: 'time-outline' as IoniconName, color: colors.warning, bg: colors.surface2 };

  return (
    <View
      style={[
        styles.card,
        pending && styles.cardPending,
        card.status === 'done' && styles.cardDone,
        card.status === 'cancelled' && styles.cardInactive,
      ]}
    >
      <View style={styles.head}>
        <View style={[styles.headIcon, { backgroundColor: pending ? colors.primarySoft : colors.surface2 }]}>
          <Ionicons name={iconName(info.icon)} size={20} color={tint} />
        </View>
        <AppText weight="bold" numberOfLines={2} style={styles.flex}>
          {info.title}
        </AppText>
        <View style={[styles.badge, { backgroundColor: badge.bg }]}>
          <Ionicons name={badge.icon} size={13} color={badge.color} />
          <AppText variant="caption" weight="semibold" color={badge.color}>
            {badge.label}
          </AppText>
        </View>
      </View>

      {info.rows.length > 0 ? (
        <View style={styles.rows}>
          {info.rows.map((r, i) => (
            <View key={i} style={styles.row}>
              <AppText variant="caption" color={colors.textMuted} style={styles.rowLabel}>
                {r.label}
              </AppText>
              <AppText weight="semibold" style={styles.rowValue}>
                {r.value}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}

      {info.total != null ? (
        <View style={styles.total}>
          <AppText color={colors.textMuted}>المجموع</AppText>
          <AppText variant="h2" weight="bold" color={pending ? colors.text : colors.textMuted}>
            {formatMoney(info.total)}
          </AppText>
        </View>
      ) : null}

      {pending
        ? info.unresolved.map((u, i) => (
            <View key={`u${i}`} style={styles.unresolved}>
              <Ionicons name="help-circle" size={20} color={colors.warning} />
              <AppText color={colors.warning} style={styles.flex}>
                لم أعرف المنتج «{u.heard}»
              </AppText>
              <Button title="اختر المنتج" variant="soft" small onPress={() => setResolving(u)} />
            </View>
          ))
        : null}

      {pending
        ? info.problems.map((p, i) => (
            <View key={`p${i}`} style={styles.problem}>
              <Ionicons name="warning" size={16} color={colors.warning} />
              <AppText variant="caption" weight="semibold" color={colors.warning} style={styles.flex}>
                {p}
              </AppText>
            </View>
          ))
        : null}

      {pending ? (
        <View style={styles.actions}>
          <Button title="تأكيد" icon="checkmark" onPress={onConfirm} disabled={!ready} style={styles.flex} />
          <IconButton icon="create-outline" soft onPress={() => setEditing(true)} accessibilityLabel="تعديل" />
          <IconButton icon="close" soft color={colors.textMuted} onPress={onCancel} accessibilityLabel="إلغاء" />
        </View>
      ) : null}

      {card.status === 'done' ? (
        <Animated.View entering={FadeIn.duration(250)} style={styles.result}>
          <Ionicons name="checkmark-circle" size={18} color={colors.success} />
          <AppText weight="semibold" color={colors.success} style={styles.flex}>
            {card.resultText || 'تم الحفظ'}
          </AppText>
          {card.resultRoute ? (
            <PressableScale
              onPress={() => {
                haptic('light');
                navigation.navigate(card.resultRoute!.name, card.resultRoute!.params);
              }}
              style={styles.link}
              accessibilityRole="link"
            >
              <AppText variant="caption" weight="bold" color={colors.primary}>
                عرض
              </AppText>
              <Ionicons name="chevron-back" size={14} color={colors.primary} />
            </PressableScale>
          ) : null}
        </Animated.View>
      ) : null}

      {card.status === 'failed' ? (
        <View style={styles.result}>
          <Ionicons name="alert-circle" size={18} color={colors.danger} />
          <AppText weight="semibold" color={colors.danger} style={styles.flex}>
            {card.resultText || 'تعذّر تنفيذ الإجراء'}
          </AppText>
          <Button
            title="أعد المحاولة"
            variant="ghost"
            small
            onPress={() => store().updateCard(messageId, card.id, { status: 'pending', resultText: undefined })}
          />
        </View>
      ) : null}

      {card.status === 'cancelled' ? (
        <AppText variant="caption" color={colors.textFaint}>
          أُلغي هذا الإجراء ولم يُسجَّل شيء.
        </AppText>
      ) : null}

      {pending ? (
        <>
          <EditSheet
            visible={editing}
            action={card.action}
            onClose={() => setEditing(false)}
            onSave={(next) => {
              store().replaceCardAction(messageId, card.id, next);
              setEditing(false);
            }}
          />
          <BottomSheet visible={!!resolving} onClose={() => setResolving(null)} title="اختر المنتج">
            {resolving ? (
              <ProductPickList heard={resolving.heard} candidates={resolving.candidates} onPick={onPickUnresolved} />
            ) : null}
          </BottomSheet>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { height: spacing.md },
  pair: { flexDirection: 'row', gap: spacing.md },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardPending: { borderColor: colors.primary },
  cardDone: { borderColor: colors.successSoft },
  cardInactive: { opacity: 0.55 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  rows: { gap: spacing.xs, paddingVertical: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  rowLabel: { minWidth: 76, maxWidth: '40%', paddingTop: 3 },
  rowValue: { flex: 1 },
  total: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
  },
  unresolved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warning,
  },
  problem: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  result: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  pickList: { gap: spacing.sm },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  pickRowHighlighted: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  pickEmpty: { paddingVertical: spacing.lg },
  editProduct: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.sm },
  editLine: {
    padding: spacing.md,
    marginBottom: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  editLineBottom: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  qty: { minWidth: 40 },
  editHint: { marginTop: spacing.sm },
});

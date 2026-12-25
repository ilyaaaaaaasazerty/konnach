import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { playCashFlow } from '../../components/CashFlowAnimation';
import {
  AmountInput,
  AppText,
  BottomSheet,
  Button,
  Card,
  DateField,
  Header,
  IconButton,
  Input,
  Screen,
  toast,
} from '../../components/ui';
import { formatQty, isLowStock, useInventoryStore, type StockMovement } from '../../store/inventory';
import { colors, radius, spacing } from '../../theme';
import { formatDate, formatMoney, haptic, parseAmount } from '../../utils/format';

type Mode = 'in' | 'out' | 'sale';

const MODES: Record<Mode, { title: string; icon: keyof typeof Ionicons.glyphMap; color: string; soft: string }> = {
  in: { title: 'إضافة للمخزون', icon: 'arrow-down-circle', color: colors.success, soft: colors.successSoft },
  out: { title: 'سحب من المخزون', icon: 'arrow-up-circle', color: colors.danger, soft: colors.dangerSoft },
  sale: { title: 'بيع', icon: 'cart', color: colors.primary, soft: colors.primarySoft },
};

/** Counts towards the new value and pulses whenever it changes. */
function AnimatedQuantity({ value, color }: { value: number; color: string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const scale = useSharedValue(1);

  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    scale.value = withSequence(withTiming(1.18, { duration: 140 }), withSpring(1, { damping: 9 }));
    const t0 = Date.now();
    let raf = 0;
    const tick = () => {
      const k = Math.min(1, (Date.now() - t0) / 450);
      const eased = 1 - Math.pow(1 - k, 3);
      from.current = start + (value - start) * eased;
      setShown(k === 1 ? value : Math.round(from.current));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, scale]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={style}>
      <AppText weight="bold" color={color} center style={styles.bigQty}>
        {formatQty(shown)}
      </AppText>
    </Animated.View>
  );
}

function InfoLine({ icon, label, value, color }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; color?: string }) {
  return (
    <View style={styles.infoLine}>
      <Ionicons name={icon} size={16} color={color ?? colors.textMuted} />
      <AppText variant="caption" color={colors.textMuted}>
        {label}
      </AppText>
      <AppText weight="semibold" color={color} style={styles.infoValue} numberOfLines={1}>
        {value}
      </AppText>
    </View>
  );
}

export default function InventoryProductDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const productId: string = route.params?.productId;
  const product = useInventoryStore((s) => s.products.find((p) => p.id === productId));
  const category = useInventoryStore((s) => s.categories.find((c) => c.id === s.products.find((p) => p.id === productId)?.categoryId));
  const allMovements = useInventoryStore((s) => s.movements);
  const movements = useMemo(
    () => allMovements.filter((m) => m.productId === productId).sort((a, b) => b.date - a.date || b.createdAt - a.createdAt),
    [allMovements, productId],
  );

  const [mode, setMode] = useState<Mode | null>(null);
  const [qty, setQty] = useState('');
  const [price, setPrice] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(Date.now());
  const [error, setError] = useState('');

  if (!product) {
    return (
      <Screen padded={false}>
        <Header title="المنتج" />
        <View style={styles.missing}>
          <AppText color={colors.textMuted} center>
            هذا المنتج غير موجود
          </AppText>
        </View>
      </Screen>
    );
  }

  const unit = product.unit || 'قطعة';
  const low = isLowStock(product);
  const qtyColor = product.quantity <= 0 ? colors.danger : low ? colors.warning : colors.text;
  const qtyNum = parseAmount(qty);
  const total = Math.round(qtyNum * parseAmount(price) * 100) / 100;

  const open = (m: Mode) => {
    setMode(m);
    setQty('');
    setNote('');
    setError('');
    setDate(Date.now());
    setPrice(String(product.salePrice));
  };

  const submit = () => {
    if (!mode) return;
    if (!(qtyNum > 0)) {
      setError('أدخل كمية صحيحة');
      haptic('error');
      return;
    }
    if (mode !== 'in' && qtyNum > product.quantity) {
      setError(`الكمية المتوفرة ${formatQty(product.quantity)} ${unit} فقط`);
      haptic('error');
      return;
    }
    const store = useInventoryStore.getState();
    const trimmedNote = note.trim() || undefined;
    if (mode === 'in') {
      store.addStock(product.id, qtyNum, trimmedNote, date);
      toast('تمت إضافة الكمية');
    } else if (mode === 'out') {
      store.removeStock(product.id, qtyNum, trimmedNote, date);
      toast('تم سحب الكمية');
    } else {
      const amount = store.sell(product.id, qtyNum, parseAmount(price), date);
      if (amount == null) {
        setError('تعذر تسجيل البيع');
        haptic('error');
        return;
      }
      if (amount > 0) playCashFlow('in', amount);
      toast('تم تسجيل البيع في دفتر الصندوق');
    }
    haptic('success');
    setMode(null);
  };

  const renderMovement = ({ item, index }: { item: StockMovement; index: number }) => {
    const cfg = MODES[item.type];
    const label = item.type === 'in' ? 'إضافة' : item.type === 'out' ? 'سحب' : 'بيع';
    return (
      <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 35).duration(240)}>
        <View style={styles.move}>
          <View style={[styles.moveIcon, { backgroundColor: cfg.soft }]}>
            <Ionicons name={cfg.icon} size={18} color={cfg.color} />
          </View>
          <View style={styles.moveBody}>
            <AppText weight="semibold">
              {label}
              {item.type === 'sale' && item.unitPrice != null
                ? `  ·  ${formatMoney(item.quantity * item.unitPrice)}`
                : ''}
            </AppText>
            <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>
              {formatDate(item.date)}
              {item.note ? `  ·  ${item.note}` : ''}
            </AppText>
          </View>
          <AppText weight="bold" color={item.type === 'in' ? colors.success : colors.danger}>
            {item.type === 'in' ? '+' : '-'}
            {formatQty(item.quantity)}
          </AppText>
        </View>
      </Animated.View>
    );
  };

  const cfg = mode ? MODES[mode] : null;

  return (
    <Screen padded={false}>
      <Header
        title={product.name}
        right={
          <IconButton
            icon="create-outline"
            onPress={() => navigation.navigate('InventoryProductForm', { productId: product.id })}
          />
        }
      />
      <FlatList
        data={movements}
        keyExtractor={(m) => m.id}
        renderItem={renderMovement}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.head}>
            {product.images.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.gallery}>
                {product.images.map((uri) => (
                  <Image key={uri} source={{ uri }} style={styles.galleryImg} contentFit="cover" />
                ))}
              </ScrollView>
            )}
            <Card style={styles.hero}>
              <AppText variant="caption" color={colors.textMuted} center>
                الكمية المتوفرة
              </AppText>
              <AnimatedQuantity value={product.quantity} color={qtyColor} />
              <AppText color={colors.textMuted} center>
                {unit}
              </AppText>
              {low && (
                <View style={styles.badge}>
                  <Ionicons name="alert-circle" size={14} color={colors.warning} />
                  <AppText variant="caption" color={colors.warning}>
                    {product.quantity <= 0 ? 'نفد المخزون' : 'مخزون منخفض'}
                  </AppText>
                </View>
              )}
              <View style={styles.prices}>
                <View style={styles.price}>
                  <AppText variant="caption" color={colors.textMuted}>
                    سعر البيع
                  </AppText>
                  <AppText weight="semibold">{formatMoney(product.salePrice)}</AppText>
                </View>
                <View style={styles.price}>
                  <AppText variant="caption" color={colors.textMuted}>
                    سعر الشراء
                  </AppText>
                  <AppText weight="semibold">{formatMoney(product.costPrice)}</AppText>
                </View>
                <View style={styles.price}>
                  <AppText variant="caption" color={colors.textMuted}>
                    قيمة المخزون
                  </AppText>
                  <AppText weight="semibold">{formatMoney(product.quantity * product.costPrice)}</AppText>
                </View>
              </View>
            </Card>

            {(category || product.barcode || product.description || product.showOnWebsite) && (
              <Card style={styles.info}>
                {category ? <InfoLine icon="pricetag-outline" label="الصنف" value={category.name} /> : null}
                {product.barcode ? <InfoLine icon="barcode-outline" label="الباركود" value={product.barcode} /> : null}
                {product.showOnWebsite ? (
                  <InfoLine icon="globe-outline" label="الموقع" value="ظاهر في الموقع" color={colors.primary} />
                ) : null}
                {product.description ? (
                  <AppText variant="caption" color={colors.textMuted}>
                    {product.description}
                  </AppText>
                ) : null}
              </Card>
            )}

            <Button title="بيع" icon="cart" onPress={() => open('sale')} disabled={product.quantity <= 0} />
            <View style={styles.actions}>
              <Button title="إضافة للمخزون" icon="add" variant="success" small onPress={() => open('in')} style={styles.action} />
              <Button
                title="سحب من المخزون"
                icon="remove"
                variant="soft"
                small
                onPress={() => open('out')}
                disabled={product.quantity <= 0}
                style={styles.action}
              />
            </View>

            <AppText variant="title" weight="bold" style={styles.section}>
              سجل الحركات
            </AppText>
          </View>
        }
        ListEmptyComponent={
          <AppText color={colors.textMuted} center style={styles.noMoves}>
            لا توجد حركات بعد
          </AppText>
        }
      />

      <BottomSheet visible={mode !== null} onClose={() => setMode(null)} title={cfg?.title}>
        {mode && (
          <View style={styles.sheet}>
            <Input
              label={`الكمية (${unit})`}
              value={qty}
              onChangeText={(v: string) => {
                setQty(v);
                setError('');
              }}
              keyboardType="decimal-pad"
              placeholder="0"
              error={error}
              autoFocus
            />
            {mode !== 'in' && (
              <AppText variant="caption" color={colors.textMuted}>
                المتوفر: {formatQty(product.quantity)} {unit}
              </AppText>
            )}
            {mode === 'sale' ? (
              <>
                <AppText variant="caption" color={colors.textMuted}>
                  سعر الوحدة
                </AppText>
                <AmountInput value={price} onChangeText={setPrice} color={colors.success} />
                <View style={styles.total}>
                  <AppText color={colors.textMuted}>المجموع</AppText>
                  <AppText variant="title" weight="bold" color={colors.success}>
                    {formatMoney(total)}
                  </AppText>
                </View>
              </>
            ) : (
              <Input label="ملاحظة (اختياري)" value={note} onChangeText={setNote} />
            )}
            <DateField label="التاريخ" value={date} onChange={setDate} />
            <Button
              title={mode === 'sale' ? 'تأكيد البيع' : mode === 'in' ? 'إضافة' : 'سحب'}
              variant={mode === 'in' ? 'success' : mode === 'out' ? 'danger' : 'primary'}
              icon="checkmark"
              onPress={submit}
            />
          </View>
        )}
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  head: { gap: spacing.md },
  missing: { padding: spacing.xl },
  gallery: { gap: spacing.sm },
  galleryImg: { width: 200, height: 200, borderRadius: radius.lg, backgroundColor: colors.surface2 },
  info: { padding: spacing.md, gap: spacing.sm },
  infoLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  infoValue: { flex: 1 },
  hero: { padding: spacing.lg, alignItems: 'center', gap: 2 },
  bigQty: { fontSize: 64, lineHeight: 84 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(245,158,11,0.14)',
    marginTop: spacing.xs,
  },
  prices: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  price: { flex: 1, alignItems: 'center' },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1 },
  section: { marginTop: spacing.sm },
  noMoves: { marginTop: spacing.lg },
  move: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  moveIcon: { width: 36, height: 36, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  moveBody: { flex: 1 },
  sheet: { gap: spacing.md, paddingBottom: spacing.md },
  total: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});

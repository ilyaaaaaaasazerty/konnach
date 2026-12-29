import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Image } from 'expo-image';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, FlatList, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BarcodeScannerModal } from '../../components/BarcodeScanner';
import {
  AppText,
  Avatar,
  BottomSheet,
  Button,
  Card,
  confirm,
  DateField,
  Header,
  IconButton,
  Input,
  IoniconName,
  MoneyText,
  PressableScale,
  Screen,
  SearchBar,
  safeBottomInset,
  toast,
} from '../../components/ui';
import { useCreditStore } from '../../store/credit';
import { Category, findProductByBarcode, Product, useInventoryStore } from '../../store/inventory';
import { HeldInvoiceDraft, InvoiceLine, invoiceTotals, lineTotal, useInvoiceStore } from '../../store/invoices';
import { colors, radius, spacing } from '../../theme';
import { formatMoney, haptic, parseAmount, uid } from '../../utils/format';
import { formatQty, SummaryRow } from './shared';

const NO_CATEGORIES: Category[] = [];
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const plain = (n: number) => String(Math.round(n * 100) / 100);
/** Quantities may be fractional (kg, m); parseAmount keeps 2 decimals. */
const parseQty = (s: string) => round3(parseAmount(s));

const stockMessage = (name: string, stock: number) =>
  stock > 0 ? `الكمية المتوفرة من «${name}» هي ${formatQty(stock)} فقط` : `«${name}» غير متوفر في المخزون`;

/* ------------------------------------------------------------------ */
/* Line editor: edits a cart line, or creates a free hand-typed line.  */
/* ------------------------------------------------------------------ */

function LineSheet({
  visible,
  line,
  stock,
  onClose,
  onSave,
  onDelete,
}: {
  visible: boolean;
  /** null = new free line */
  line: InvoiceLine | null;
  /** Stock on hand for product lines. */
  stock?: number;
  onClose: () => void;
  onSave: (line: InvoiceLine) => void;
  onDelete?: () => void;
}) {
  const [name, setName] = useState('');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('');
  const [cost, setCost] = useState('');
  const [errors, setErrors] = useState<{ name?: string; qty?: string; price?: string }>({});

  useEffect(() => {
    if (!visible) return;
    setName(line?.name ?? '');
    setQty(line ? formatQty(line.quantity) : '1');
    setPrice(line ? plain(line.unitPrice) : '');
    setCost(line && line.costPrice > 0 ? plain(line.costPrice) : '');
    setErrors({});
  }, [visible, line]);

  const isProduct = !!line?.productId;

  const save = () => {
    const q = parseQty(qty);
    const p = parseAmount(price);
    const next: typeof errors = {};
    if (!isProduct && !name.trim()) next.name = 'اكتب اسم المنتج أو الخدمة';
    if (!(q > 0)) next.qty = 'أدخل كمية أكبر من 0';
    else if (isProduct && stock != null && q > stock) next.qty = stockMessage(line!.name, stock);
    if (p < 0 || (price.trim() === '' && !isProduct)) next.price = 'أدخل سعر البيع';
    setErrors(next);
    if (Object.keys(next).length > 0) {
      haptic('error');
      return;
    }
    onSave({
      id: line?.id ?? uid(),
      productId: line?.productId,
      unit: line?.unit,
      name: isProduct ? line!.name : name.trim(),
      quantity: q,
      unitPrice: p,
      costPrice: isProduct ? line!.costPrice : Math.max(0, parseAmount(cost)),
    });
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title={line ? (isProduct ? line.name : 'تعديل السطر') : 'سطر حر'}>
      {!isProduct ? (
        <Input
          label="الاسم"
          value={name}
          onChangeText={setName}
          placeholder="مثال: خدمة توصيل"
          error={errors.name}
          autoFocus={!line}
        />
      ) : null}
      <View style={styles.pair}>
        <View style={styles.flex}>
          <Input
            label={line?.unit ? `الكمية (${line.unit})` : 'الكمية'}
            value={qty}
            onChangeText={setQty}
            keyboardType="decimal-pad"
            selectTextOnFocus
            error={errors.qty}
          />
        </View>
        <View style={styles.flex}>
          <Input
            label="سعر الوحدة"
            value={price}
            onChangeText={setPrice}
            keyboardType="decimal-pad"
            selectTextOnFocus
            placeholder="0"
            error={errors.price}
          />
        </View>
      </View>
      {isProduct ? (
        stock != null ? (
          <AppText variant="caption" color={colors.textMuted} style={styles.sheetHint}>
            المتوفر في المخزون: {formatQty(stock)}
            {line?.unit ? ` ${line.unit}` : ''}
          </AppText>
        ) : null
      ) : (
        <Input
          label="سعر التكلفة (اختياري، لحساب الربح)"
          value={cost}
          onChangeText={setCost}
          keyboardType="decimal-pad"
          selectTextOnFocus
          placeholder="0"
        />
      )}
      <Button title={line ? 'حفظ' : 'إضافة إلى الفاتورة'} icon="checkmark" onPress={save} />
      {line && onDelete ? (
        <Button title="حذف من الفاتورة" icon="trash-outline" variant="ghost" onPress={onDelete} style={styles.sheetDelete} />
      ) : null}
    </BottomSheet>
  );
}

/* ------------------------------------------------------------------ */
/* Product picker: searchable list with pictures and category chips.   */
/* ------------------------------------------------------------------ */

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <PressableScale onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <AppText variant="caption" weight="semibold" color={active ? colors.white : colors.textMuted}>
        {label}
      </AppText>
    </PressableScale>
  );
}

function ProductPicker({
  visible,
  onClose,
  products,
  categories,
  inCart,
  onPick,
  count,
  total,
}: {
  visible: boolean;
  onClose: () => void;
  products: Product[];
  categories: Category[];
  inCart: Record<string, number>;
  onPick: (p: Product) => void;
  count: number;
  total: number;
}) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);

  useEffect(() => {
    if (visible) setQuery('');
  }, [visible]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products
      .filter((p) => !categoryId || p.categoryId === categoryId)
      .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.barcode ?? '').includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }, [products, query, categoryId]);

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={[styles.picker, { paddingTop: insets.top }]}>
        <Header title="اختر المنتجات" onBack={onClose} />
        <View style={styles.pickerTop}>
          <SearchBar value={query} onChangeText={setQuery} placeholder="ابحث بالاسم أو الباركود" />
          {categories.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
              <Chip label="الكل" active={!categoryId} onPress={() => setCategoryId(null)} />
              {categories.map((c) => (
                <Chip key={c.id} label={c.name} active={categoryId === c.id} onPress={() => setCategoryId(c.id)} />
              ))}
            </ScrollView>
          ) : null}
        </View>
        <FlatList
          data={list}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.pickerList}
          ListEmptyComponent={
            <View style={styles.pickerEmpty}>
              <Ionicons name="cube-outline" size={40} color={colors.textFaint} />
              <AppText color={colors.textMuted} center>
                {products.length === 0 ? 'لا توجد منتجات في المخزون بعد' : 'لا توجد منتجات مطابقة'}
              </AppText>
            </View>
          }
          renderItem={({ item }) => {
            const uri = item.images?.[0];
            const picked = inCart[item.id] ?? 0;
            const out = item.quantity <= 0;
            return (
              <Pressable
                onPress={() => onPick(item)}
                android_ripple={{ color: colors.surface2 }}
                style={[styles.product, picked > 0 && styles.productPicked, out && styles.dim]}
              >
                {uri ? (
                  <Image source={{ uri }} style={styles.thumb} contentFit="cover" />
                ) : (
                  <View style={[styles.thumb, styles.thumbEmpty]}>
                    <Ionicons name="cube-outline" size={22} color={colors.textFaint} />
                  </View>
                )}
                <View style={styles.flex}>
                  <AppText weight="semibold" numberOfLines={1}>
                    {item.name}
                  </AppText>
                  <AppText variant="caption" color={out ? colors.danger : colors.textMuted}>
                    {out ? 'غير متوفر' : `المتوفر: ${formatQty(item.quantity)}${item.unit ? ` ${item.unit}` : ''}`}
                  </AppText>
                </View>
                <View style={styles.productEnd}>
                  <AppText weight="bold">{formatMoney(item.salePrice)}</AppText>
                  {picked > 0 ? (
                    <View style={styles.pickedBadge}>
                      <AppText variant="caption" weight="bold" color={colors.white}>
                        × {formatQty(picked)}
                      </AppText>
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          }}
        />
        <View style={[styles.bottomBar, { paddingBottom: safeBottomInset(insets.bottom) + spacing.md }]}>
          <View style={styles.flex}>
            <AppText variant="caption" color={colors.textMuted}>
              {formatQty(count)} قطعة في الفاتورة
            </AppText>
            <AppText variant="title" weight="bold">
              {formatMoney(total)}
            </AppText>
          </View>
          <Button title="تم" icon="checkmark" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */

function AddAction({ icon, label, onPress }: { icon: IoniconName; label: string; onPress: () => void }) {
  return (
    <PressableScale
      onPress={() => {
        haptic('light');
        onPress();
      }}
      style={styles.addAction}
    >
      <Ionicons name={icon} size={24} color={colors.primary} />
      <AppText variant="caption" weight="semibold" center>
        {label}
      </AppText>
    </PressableScale>
  );
}

export default function InvoiceCreateScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const compactLayout = windowWidth < 390 || fontScale > 1.15;
  const draft = route.params?.draft as HeldInvoiceDraft | undefined;
  const products = useInventoryStore((s) => s.products);
  const categories = useInventoryStore((s) => s.categories) ?? NO_CATEGORIES;
  const contacts = useCreditStore((s) => s.contacts);
  const createInvoice = useInvoiceStore((s) => s.createInvoice);
  const holdInvoice = useInvoiceStore((s) => s.holdInvoice);
  const removeHeldInvoice = useInvoiceStore((s) => s.removeHeldInvoice);

  const [lines, setLinesState] = useState<InvoiceLine[]>(() => draft?.lines ?? []);
  // The scanner can fire faster than React re-renders: keep the latest cart in a ref.
  const linesRef = useRef<InvoiceLine[]>(lines);
  const setLines = (next: InvoiceLine[]) => {
    linesRef.current = next;
    setLinesState(next);
  };

  const [discountText, setDiscountText] = useState(() => draft?.discountText ?? '');
  /** null = the customer pays the whole total. */
  const [paidText, setPaidText] = useState<string | null>(() => draft?.paidText ?? null);
  const [customerName, setCustomerName] = useState(() => draft?.customerName ?? '');
  const [contactId, setContactId] = useState<string | undefined>(() => draft?.contactId);
  const [note, setNote] = useState(() => draft?.note ?? '');
  const [date, setDate] = useState(() => draft?.date ?? Date.now());

  const [scanning, setScanning] = useState(false);
  const [lastScan, setLastScan] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [sheet, setSheet] = useState<{ open: boolean; line: InvoiceLine | null }>({ open: false, line: null });
  const [choosingCustomer, setChoosingCustomer] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const unknownPrompt = useRef(false);

  const discount = Math.max(0, parseAmount(discountText));
  const base = useMemo(() => invoiceTotals({ lines, discount, paid: 0 }), [lines, discount]);
  const paid = paidText == null ? base.total : Math.max(0, parseAmount(paidText));
  const totals = useMemo(() => invoiceTotals({ lines, discount, paid }), [lines, discount, paid]);

  const count = useMemo(() => round3(lines.reduce((n, l) => n + l.quantity, 0)), [lines]);
  const inCart = useMemo(() => {
    const map: Record<string, number> = {};
    for (const l of lines) if (l.productId) map[l.productId] = (map[l.productId] ?? 0) + l.quantity;
    return map;
  }, [lines]);

  const contact = contacts.find((c) => c.id === contactId);
  const customers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    return contacts
      .filter((c) => c.kind === 'customer')
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.phone ?? '').includes(q));
  }, [contacts, customerQuery]);

  const stockOf = (productId: string) =>
    useInventoryStore.getState().products.find((p) => p.id === productId)?.quantity ?? 0;

  /** Adds 1 of a product (or bumps its line). Refuses to go over the stock on hand. */
  const addProduct = (product: Product): boolean => {
    const cur = linesRef.current;
    const existing = cur.find((l) => l.productId === product.id);
    const want = round3((existing?.quantity ?? 0) + 1);
    if (want > product.quantity) {
      haptic('error');
      toast(stockMessage(product.name, product.quantity));
      return false;
    }
    setLines(
      existing
        ? cur.map((l) => (l.id === existing.id ? { ...l, quantity: want } : l))
        : [
            ...cur,
            {
              id: uid(),
              productId: product.id,
              name: product.name,
              unit: product.unit,
              quantity: 1,
              unitPrice: product.salePrice,
              costPrice: product.costPrice,
            },
          ],
    );
    return true;
  };

  const step = (line: InvoiceLine, delta: number) => {
    const next = round3(line.quantity + delta);
    if (next <= 0) {
      haptic('medium');
      setLines(linesRef.current.filter((l) => l.id !== line.id));
      return;
    }
    if (delta > 0 && line.productId) {
      const stock = stockOf(line.productId);
      if (next > stock) {
        haptic('error');
        toast(stockMessage(line.name, stock));
        return;
      }
    }
    haptic('light');
    setLines(linesRef.current.map((l) => (l.id === line.id ? { ...l, quantity: next } : l)));
  };

  const onScanned = (code: string) => {
    const product = findProductByBarcode(useInventoryStore.getState().products, code);
    if (product) {
      const added = addProduct(product);
      if (added) setLastScan(product.name);
      return added;
    }
    if (unknownPrompt.current) return false;
    unknownPrompt.current = true;
    haptic('error');
    toast('منتج غير معروف');
    Alert.alert(
      'منتج غير معروف',
      `الرمز ${code} غير مسجَّل في المخزون. هل تريد إضافته كمنتج جديد؟`,
      [
        { text: 'إلغاء', style: 'cancel', onPress: () => (unknownPrompt.current = false) },
        {
          text: 'إضافة المنتج',
          onPress: () => {
            unknownPrompt.current = false;
            setScanning(false);
            navigation.navigate('InventoryProductForm', { barcode: code });
          },
        },
      ],
      { cancelable: true, onDismiss: () => (unknownPrompt.current = false) },
    );
    return false;
  };

  const pick = (product: Product) => {
    if (addProduct(product)) haptic('light');
  };

  const saveLine = (line: InvoiceLine) => {
    const cur = linesRef.current;
    const exists = cur.some((l) => l.id === line.id);
    setLines(exists ? cur.map((l) => (l.id === line.id ? line : l)) : [...cur, line]);
    haptic('light');
    setSheet((s) => ({ ...s, open: false }));
  };

  const deleteLine = () => {
    const id = sheet.line?.id;
    if (id) setLines(linesRef.current.filter((l) => l.id !== id));
    haptic('medium');
    setSheet((s) => ({ ...s, open: false }));
  };

  const save = () => {
    if (saving) return;
    const cart = linesRef.current.filter((l) => l.quantity > 0);
    if (cart.length === 0) {
      haptic('error');
      toast('أضف منتجاً واحداً على الأقل');
      return;
    }
    // Stock may have changed since the lines were added: check again, per product.
    const current = useInventoryStore.getState().products;
    const wanted = new Map<string, number>();
    for (const l of cart) if (l.productId) wanted.set(l.productId, (wanted.get(l.productId) ?? 0) + l.quantity);
    for (const [productId, qty] of wanted) {
      const product = current.find((p) => p.id === productId);
      const name = product?.name ?? cart.find((l) => l.productId === productId)!.name;
      if (!product || qty > product.quantity) {
        haptic('error');
        toast(stockMessage(name, product?.quantity ?? 0));
        return;
      }
    }

    setSaving(true);
    const invoice = createInvoice({
      date,
      customerName: (contact ? contact.name : customerName.trim()) || undefined,
      contactId: contact?.id,
      // cost is a snapshot of the product's cost price at sale time
      lines: cart.map((l) => {
        const product = l.productId ? current.find((p) => p.id === l.productId) : undefined;
        return product ? { ...l, costPrice: product.costPrice } : l;
      }),
      discount: Math.min(discount, base.subtotal),
      paid,
      note: note.trim() || undefined,
    });
    setSaving(false);
    if (!invoice) {
      haptic('error');
      toast('الكمية في المخزون غير كافية لإتمام الفاتورة');
      return;
    }
    haptic('success');
    if (draft) removeHeldInvoice(draft.id);
    navigation.replace('InvoiceDetail', { invoiceId: invoice.id });
  };

  const hold = () => {
    const held: HeldInvoiceDraft = {
      id: draft?.id ?? uid(),
      createdAt: draft?.createdAt ?? Date.now(),
      date,
      customerName: customerName.trim() || undefined,
      contactId,
      lines: linesRef.current,
      discountText,
      paidText,
      note,
    };
    holdInvoice(held);
    haptic('success');
    toast('تم تعليق الفاتورة ويمكنك استكمالها لاحقاً');
    navigation.goBack();
  };

  const back = () => {
    if (lines.length === 0) {
      navigation.goBack();
      return;
    }
    confirm('إلغاء الفاتورة؟', 'يمكنك تعليقها للعودة إليها لاحقاً، أو الخروج وحذف ما أدخلته.', () => navigation.goBack(), 'خروج');
  };

  // Same confirmation for the Android hardware back button.
  const hasLines = lines.length > 0;
  const backRef = useRef(back);
  backRef.current = back;
  useFocusEffect(
    React.useCallback(() => {
      if (!hasLines) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        backRef.current();
        return true;
      });
      return () => sub.remove();
    }, [hasLines]),
  );

  const scanFooter = (
    <View style={styles.scanFooter}>
      <View style={styles.flex}>
        <AppText variant="caption" color={lastScan ? colors.success : colors.textMuted} weight={lastScan ? 'semibold' : 'regular'} numberOfLines={1}>
          {lastScan ? `آخر منتج: ${lastScan}` : 'وجّه الكاميرا نحو الباركود'}
        </AppText>
        <AppText variant="h2" weight="bold">
          {formatMoney(base.total)}
        </AppText>
      </View>
      <View style={styles.scanCount}>
        <AppText variant="title" weight="bold" color={colors.white}>
          {formatQty(count)}
        </AppText>
        <AppText variant="caption" color={colors.white}>
          قطعة
        </AppText>
      </View>
    </View>
  );

  const sheetStock = sheet.line?.productId ? products.find((p) => p.id === sheet.line!.productId)?.quantity ?? 0 : undefined;

  return (
    <Screen padded={false}>
      <Header title={draft ? 'استكمال الفاتورة' : 'فاتورة جديدة'} onBack={back} />
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.content, styles.contentGrow]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.addRow}>
          <AddAction icon="barcode-outline" label="مسح الباركود" onPress={() => setScanning(true)} />
          <AddAction icon="cube-outline" label="من المخزون" onPress={() => setPicking(true)} />
          <AddAction icon="create-outline" label="سطر حر" onPress={() => setSheet({ open: true, line: null })} />
        </View>

        {lines.length === 0 ? (
          <View style={styles.noLines}>
            <Ionicons name="cart-outline" size={38} color={colors.textFaint} />
            <AppText color={colors.textMuted} center>
              الفاتورة فارغة. امسح منتجاً أو اختره من المخزون للبدء.
            </AppText>
          </View>
        ) : (
          lines.map((l) => (
            <Animated.View key={l.id} entering={FadeInDown.duration(220)}>
              <Pressable
                onPress={() => setSheet({ open: true, line: l })}
                android_ripple={{ color: colors.surface2 }}
                style={styles.line}
              >
                <View style={styles.lineTop}>
                  <View style={styles.flex}>
                    <AppText weight="semibold" numberOfLines={2}>
                      {l.name}
                    </AppText>
                    <AppText variant="caption" color={colors.textMuted}>
                      {formatMoney(l.unitPrice)}
                      {l.unit ? ` / ${l.unit}` : ''}
                      {l.productId ? '' : ' · سطر حر'}
                    </AppText>
                  </View>
                  <AppText variant="title" weight="bold">
                    {formatMoney(lineTotal(l))}
                  </AppText>
                </View>
                <View style={styles.lineBottom}>
                  <View style={styles.stepper}>
                    <IconButton icon="add" soft size={18} color={colors.primary} onPress={() => step(l, 1)} accessibilityLabel="زيادة الكمية" />
                    <AppText weight="bold" center style={styles.qty}>
                      {formatQty(l.quantity)}
                    </AppText>
                    <IconButton
                      icon={l.quantity <= 1 ? 'trash-outline' : 'remove'}
                      soft
                      size={18}
                      color={l.quantity <= 1 ? colors.danger : colors.text}
                      onPress={() => step(l, -1)}
                      accessibilityLabel="إنقاص الكمية"
                    />
                  </View>
                  <View style={styles.editHint}>
                    <Ionicons name="create-outline" size={14} color={colors.textFaint} />
                    <AppText variant="caption" color={colors.textFaint}>
                      اضغط لتعديل السعر والكمية
                    </AppText>
                  </View>
                </View>
              </Pressable>
            </Animated.View>
          ))
        )}

        <Card style={styles.card}>
          <AppText weight="bold">الزبون (اختياري)</AppText>
          {contact ? (
            <View style={styles.contact}>
              <Avatar name={contact.name} size={38} />
              <View style={styles.flex}>
                <AppText weight="semibold" numberOfLines={1}>
                  {contact.name}
                </AppText>
                <AppText variant="caption" color={colors.textMuted}>
                  من دفتر الديون
                </AppText>
              </View>
              <IconButton icon="close" soft size={18} color={colors.textMuted} onPress={() => setContactId(undefined)} accessibilityLabel="إزالة الزبون" />
            </View>
          ) : (
            <>
              <Input value={customerName} onChangeText={setCustomerName} placeholder="اسم الزبون" />
              <Button
                title="اختيار من دفتر الديون"
                icon="people-outline"
                variant="soft"
                small
                onPress={() => {
                  setCustomerQuery('');
                  setChoosingCustomer(true);
                }}
              />
            </>
          )}
        </Card>

        <Card style={styles.card}>
          <View style={styles.pair}>
            <View style={styles.flex}>
              <Input
                label="الخصم (مبلغ)"
                value={discountText}
                onChangeText={setDiscountText}
                keyboardType="decimal-pad"
                selectTextOnFocus
                placeholder="0"
              />
            </View>
            <View style={styles.flex}>
              <Input
                label="المبلغ المدفوع"
                value={paidText ?? plain(base.total)}
                onChangeText={setPaidText}
                keyboardType="decimal-pad"
                selectTextOnFocus
                placeholder="0"
              />
            </View>
          </View>
          <View style={styles.payChips}>
            <Chip label="دفع كامل" active={paidText == null} onPress={() => setPaidText(null)} />
            <Chip
              label="بدون دفع (دين)"
              active={paidText != null && paid === 0}
              onPress={() => setPaidText('0')}
            />
          </View>
          <DateField label="تاريخ الفاتورة" value={date} onChange={setDate} />
          <Input label="ملاحظة (اختياري)" value={note} onChangeText={setNote} placeholder="تظهر في أسفل الفاتورة" />
        </Card>

        <Card style={styles.card}>
          <SummaryRow label="المجموع الفرعي" amount={totals.subtotal} />
          {discount > 0 ? (
            <SummaryRow label="الخصم" amount={Math.min(discount, totals.subtotal)} prefix="- " color={colors.warning} />
          ) : null}
          <SummaryRow label="المجموع" amount={totals.total} big />
          <View style={styles.divider} />
          <SummaryRow label="المدفوع" amount={paid} color={colors.success} />
          {totals.change > 0 ? (
            <View style={[styles.diff, { backgroundColor: colors.surface2 }]}>
              <SummaryRow label="الباقي للزبون (الصرف)" amount={totals.change} color={colors.warning} big />
            </View>
          ) : (
            <View style={[styles.diff, { backgroundColor: totals.remaining > 0 ? colors.dangerSoft : colors.successSoft }]}>
              <SummaryRow
                label="الباقي على الزبون"
                amount={totals.remaining}
                color={totals.remaining > 0 ? colors.danger : colors.success}
                big
              />
            </View>
          )}
          {totals.remaining > 0 ? (
            <AppText variant="caption" color={contact ? colors.textMuted : colors.warning}>
              {contact
                ? `سيُسجَّل الباقي ديناً على ${contact.name} في دفتر الديون.`
                : 'اختر زبوناً من دفتر الديون ليُسجَّل الباقي عليه تلقائياً.'}
            </AppText>
          ) : null}
          <View style={styles.divider} />
          <SummaryRow
            label="الربح (لك فقط، لا يُطبع)"
            amount={totals.profit}
            color={totals.profit < 0 ? colors.danger : colors.success}
          />
        </Card>
      </ScrollView>

      <View style={[styles.bottomBar, compactLayout && styles.bottomBarCompact, { paddingBottom: spacing.md }]}>
        <View style={styles.flex}>
          <AppText variant="caption" color={colors.textMuted}>
            المجموع · {formatQty(count)} قطعة
          </AppText>
          <MoneyText amount={totals.total} animated size={22} weight="bold" />
        </View>
        <Button title="تعليق الفاتورة" icon="time-outline" variant="soft" small={compactLayout} onPress={hold} />
        <Button title="حفظ الفاتورة" icon="checkmark" small={compactLayout} onPress={save} loading={saving} disabled={lines.length === 0} />
      </View>

      <BarcodeScannerModal
        visible={scanning}
        onClose={() => setScanning(false)}
        onScanned={onScanned}
        continuous
        title="مسح المنتجات"
        footer={scanFooter}
      />

      <ProductPicker
        visible={picking}
        onClose={() => setPicking(false)}
        products={products}
        categories={categories}
        inCart={inCart}
        onPick={pick}
        count={count}
        total={base.total}
      />

      <LineSheet
        visible={sheet.open}
        line={sheet.line}
        stock={sheetStock}
        onClose={() => setSheet((s) => ({ ...s, open: false }))}
        onSave={saveLine}
        onDelete={deleteLine}
      />

      <BottomSheet visible={choosingCustomer} onClose={() => setChoosingCustomer(false)} title="اختر زبوناً">
        <SearchBar value={customerQuery} onChangeText={setCustomerQuery} placeholder="ابحث بالاسم أو الهاتف" />
        <View style={styles.customers}>
          {customers.length === 0 ? (
            <AppText color={colors.textMuted} center style={styles.noCustomers}>
              {customerQuery.trim() ? 'لا توجد نتائج مطابقة' : 'لا يوجد زبائن في دفتر الديون بعد'}
            </AppText>
          ) : (
            customers.map((c) => (
              <Pressable
                key={c.id}
                android_ripple={{ color: colors.surface2 }}
                style={styles.customer}
                onPress={() => {
                  haptic('light');
                  setContactId(c.id);
                  setChoosingCustomer(false);
                }}
              >
                <Avatar name={c.name} size={38} />
                <View style={styles.flex}>
                  <AppText weight="semibold" numberOfLines={1}>
                    {c.name}
                  </AppText>
                  {c.phone ? (
                    <AppText variant="caption" color={colors.textMuted}>
                      {c.phone}
                    </AppText>
                  ) : null}
                </View>
              </Pressable>
            ))
          )}
        </View>
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  contentGrow: { flexGrow: 1 },
  addRow: { flexDirection: 'row', gap: spacing.md },
  addAction: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  noLines: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },
  line: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  lineTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  lineBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  qty: { minWidth: 44 },
  editHint: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 1 },
  card: { gap: spacing.sm },
  contact: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pair: { flexDirection: 'row', gap: spacing.md },
  payChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm },
  chips: { gap: spacing.sm, paddingVertical: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  diff: { borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  bottomBarCompact: { flexDirection: 'column', alignItems: 'stretch' },
  sheetHint: { marginBottom: spacing.md, marginStart: spacing.xs },
  sheetDelete: { marginTop: spacing.sm },
  customers: { marginTop: spacing.md, gap: spacing.xs },
  customer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  noCustomers: { paddingVertical: spacing.xl },
  scanFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  scanCount: {
    minWidth: 60,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  picker: { flex: 1, backgroundColor: colors.bg },
  pickerTop: { paddingHorizontal: spacing.lg },
  pickerList: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.sm },
  pickerEmpty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl },
  product: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  productPicked: { borderColor: colors.primary },
  dim: { opacity: 0.55 },
  thumb: { width: 52, height: 52, borderRadius: radius.sm, backgroundColor: colors.surface2 },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  productEnd: { alignItems: 'flex-end', gap: 2 },
  pickedBadge: {
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.sm,
    paddingVertical: 1,
  },
});

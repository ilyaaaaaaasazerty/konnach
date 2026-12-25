import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Image } from 'expo-image';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import { BarcodeScannerModal } from '../../components/BarcodeScanner';
import {
  AppText,
  BottomSheet,
  Button,
  Header,
  IconButton,
  Input,
  ListRow,
  PressableScale,
  Screen,
  confirm,
  toast,
} from '../../components/ui';
import { findProductByBarcode, formatQty, useInventoryStore } from '../../store/inventory';
import { colors, radius, spacing } from '../../theme';
import { haptic, parseAmount } from '../../utils/format';
import { deleteLocalImage, pickImage } from '../../utils/images';
import { generateBarcode, validBarcode } from '../../printing/barcode';
import { printBarcodeLabel } from '../../printing/print';

const MAX_IMAGES = 6;

export default function InventoryProductFormScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const productId: string | undefined = route.params?.productId;
  const prefillBarcode: string | undefined = route.params?.barcode;
  const existing = useInventoryStore((s) => s.products.find((p) => p.id === productId));
  const products = useInventoryStore((s) => s.products);
  const categories = useInventoryStore((s) => s.categories);
  const { addProduct, updateProduct, removeProduct } = useInventoryStore.getState();

  const [name, setName] = useState(existing?.name ?? '');
  const [salePrice, setSalePrice] = useState(existing ? String(existing.salePrice) : '');
  const [costPrice, setCostPrice] = useState(existing ? String(existing.costPrice) : '');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState(existing?.unit ?? '');
  const [lowStockAt, setLowStockAt] = useState(
    existing?.lowStockAt != null ? formatQty(existing.lowStockAt) : '',
  );
  const [description, setDescription] = useState(existing?.description ?? '');
  const [barcode, setBarcode] = useState(existing?.barcode ?? prefillBarcode ?? '');
  const [categoryId, setCategoryId] = useState<string | undefined>(existing?.categoryId);
  const [images, setImages] = useState<string[]>(existing?.images ?? []);
  const [showOnWebsite, setShowOnWebsite] = useState(existing?.showOnWebsite ?? false);
  const [nameError, setNameError] = useState('');
  const [sheet, setSheet] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(false);

  const generate = () => {
    try {
      setBarcode(generateBarcode(products.map((p) => p.barcode?.trim() ?? '')));
      haptic('light');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'تعذّر إنشاء الباركود');
    }
  };
  const printLabel = async () => {
    const code = barcode.trim();
    if (!name.trim() || !validBarcode(code)) {
      toast('أدخل اسم المنتج وباركود صالحًا أو أنشئ باركودًا جديدًا');
      return;
    }
    setPrinting(true);
    try {
      await printBarcodeLabel({ name: name.trim(), price: Math.max(0, parseAmount(salePrice)), code });
      toast('تم إرسال ملصق الباركود للطباعة');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'تعذّرت الطباعة');
    } finally {
      setPrinting(false);
    }
  };

  // Pictures copied during this editing session: removed again when the form is left without saving.
  const added = useRef<string[]>([]);
  const saved = useRef(false);
  useEffect(
    () => () => {
      if (!saved.current) added.current.forEach((u) => deleteLocalImage(u));
    },
    [],
  );

  const duplicate = useMemo(() => {
    const found = findProductByBarcode(products, barcode);
    return found && found.id !== existing?.id ? found : undefined;
  }, [products, barcode, existing?.id]);

  const addPicture = async (source: 'camera' | 'library') => {
    setSheet(false);
    try {
      const uri = await pickImage(source);
      if (uri) {
        added.current.push(uri);
        setImages((list) => [...list, uri]);
        haptic('light');
      }
    } catch (e: any) {
      toast(e?.message || 'تعذر إضافة الصورة');
    }
  };

  const removePicture = (uri: string) => {
    haptic('light');
    setImages((list) => list.filter((u) => u !== uri));
    if (added.current.includes(uri)) {
      added.current = added.current.filter((u) => u !== uri);
      deleteLocalImage(uri);
    }
  };

  const makeMain = (uri: string) => {
    haptic('light');
    setImages((list) => [uri, ...list.filter((u) => u !== uri)]);
  };

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError('اكتب اسم المنتج');
      haptic('error');
      return;
    }
    setBusy(true);
    const base = {
      name: trimmed,
      salePrice: Math.max(0, parseAmount(salePrice)),
      costPrice: Math.max(0, parseAmount(costPrice)),
      unit: unit.trim() || undefined,
      lowStockAt: lowStockAt.trim() ? Math.max(0, parseAmount(lowStockAt)) : undefined,
      description: description.trim() || undefined,
      barcode: barcode.trim() || undefined,
      categoryId,
      images,
      showOnWebsite,
    };
    if (existing) {
      updateProduct(existing.id, base);
      // Pictures removed from the product are deleted from the phone.
      existing.images.filter((u) => !images.includes(u)).forEach((u) => deleteLocalImage(u));
      toast('تم حفظ التعديلات');
    } else {
      addProduct({ ...base, quantity: Math.max(0, parseAmount(quantity)) });
      toast('تمت إضافة المنتج');
    }
    saved.current = true;
    haptic('success');
    navigation.goBack();
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      'حذف المنتج',
      `سيتم حذف "${existing.name}" وصوره وسجل حركاته نهائيا. قيود الصندوق الخاصة بالمبيعات لن تتأثر.`,
      () => {
        existing.images.forEach((u) => deleteLocalImage(u));
        saved.current = true;
        added.current.forEach((u) => deleteLocalImage(u));
        removeProduct(existing.id);
        haptic('medium');
        toast('تم حذف المنتج');
        // Leave both the form and the detail screen of the deleted product.
        navigation.navigate('InventoryHome');
      },
      'حذف',
    );
  };

  return (
    <Screen scroll padded={false}>
      <Header
        title={existing ? 'تعديل المنتج' : 'منتج جديد'}
        right={existing ? <IconButton icon="trash-outline" color={colors.danger} onPress={remove} /> : undefined}
      />
      <View style={styles.form}>
        <View>
          <AppText variant="caption" color={colors.textMuted} style={styles.label}>
            الصور ({images.length}/{MAX_IMAGES})
          </AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pics}>
            {images.length < MAX_IMAGES && (
              <PressableScale style={styles.addPic} onPress={() => setSheet(true)}>
                <Ionicons name="camera-outline" size={26} color={colors.primary} />
                <AppText variant="caption" color={colors.textMuted}>
                  إضافة صورة
                </AppText>
              </PressableScale>
            )}
            {images.map((uri, i) => (
              <View key={uri} style={styles.pic}>
                <PressableScale style={styles.picInner} onPress={() => i !== 0 && makeMain(uri)}>
                  <Image source={{ uri }} style={styles.picImg} contentFit="cover" />
                </PressableScale>
                {i === 0 ? (
                  <View style={styles.mainTag}>
                    <AppText variant="caption" color={colors.white}>
                      الرئيسية
                    </AppText>
                  </View>
                ) : null}
                <PressableScale style={styles.picRemove} onPress={() => removePicture(uri)} hitSlop={8}>
                  <Ionicons name="close" size={14} color={colors.white} />
                </PressableScale>
              </View>
            ))}
          </ScrollView>
          {images.length > 1 && (
            <AppText variant="caption" color={colors.textFaint} style={styles.hint}>
              اضغط على صورة لجعلها الرئيسية
            </AppText>
          )}
        </View>

        <Input
          label="اسم المنتج"
          value={name}
          onChangeText={(v: string) => {
            setName(v);
            setNameError('');
          }}
          placeholder="مثال: سكر 1 كغ"
          error={nameError}
          autoFocus={!existing && !prefillBarcode}
        />

        <View>
          <View style={styles.barcodeRow}>
            <View style={styles.cell}>
              <Input
                label="الباركود (اختياري)"
                value={barcode}
                onChangeText={setBarcode}
                placeholder="اكتبه أو امسحه"
                keyboardType="default"
                autoCapitalize="none"
                style={styles.ltr}
              />
            </View>
            <IconButton icon="barcode-outline" soft onPress={() => setScanning(true)} />
          </View>
          <View style={styles.pair}>
            <Button title="إنشاء باركود" icon="barcode-outline" variant="soft" small onPress={generate} style={styles.cell} />
            <Button title="طباعة الملصق" icon="print-outline" variant="ghost" small onPress={printLabel} loading={printing} style={styles.cell} />
          </View>
          {duplicate ? (
            <View style={styles.warn}>
              <Ionicons name="warning" size={14} color={colors.warning} />
              <AppText variant="caption" color={colors.warning} style={styles.cell}>
                هذا الباركود مستعمل في المنتج &quot;{duplicate.name}&quot;
              </AppText>
            </View>
          ) : null}
        </View>

        <View style={styles.pair}>
          <View style={styles.cell}>
            <Input label="سعر البيع" value={salePrice} onChangeText={setSalePrice} keyboardType="decimal-pad" placeholder="0" />
          </View>
          <View style={styles.cell}>
            <Input label="سعر الشراء" value={costPrice} onChangeText={setCostPrice} keyboardType="decimal-pad" placeholder="0" />
          </View>
        </View>
        <View style={styles.pair}>
          {!existing && (
            <View style={styles.cell}>
              <Input label="الكمية الحالية" value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" placeholder="0" />
            </View>
          )}
          <View style={styles.cell}>
            <Input label="الوحدة (اختياري)" value={unit} onChangeText={setUnit} placeholder="قطعة، كغ، علبة" />
          </View>
        </View>
        <Input
          label="تنبيه عند انخفاض الكمية إلى (اختياري)"
          value={lowStockAt}
          onChangeText={setLowStockAt}
          keyboardType="decimal-pad"
          placeholder="مثال: 5"
        />

        <View>
          <AppText variant="caption" color={colors.textMuted} style={styles.label}>
            الصنف
          </AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Chip label="بدون صنف" active={!categoryId} onPress={() => setCategoryId(undefined)} />
            {categories.map((c) => (
              <Chip key={c.id} label={c.name} active={categoryId === c.id} onPress={() => setCategoryId(c.id)} />
            ))}
            <Chip label="إدارة الأصناف" icon="add" onPress={() => navigation.navigate('InventoryCategories')} />
          </ScrollView>
        </View>

        <Input
          label="الوصف (اختياري)"
          value={description}
          onChangeText={setDescription}
          placeholder="تفاصيل عن المنتج"
          multiline
        />

        <View style={styles.switchRow}>
          <View style={styles.cell}>
            <AppText weight="semibold">إظهار في الموقع</AppText>
            <AppText variant="caption" color={colors.textMuted}>
              يظهر المنتج لزبائنك في موقعك الإلكتروني
            </AppText>
          </View>
          <Switch
            value={showOnWebsite}
            onValueChange={(v) => {
              haptic('light');
              setShowOnWebsite(v);
            }}
            trackColor={{ false: colors.border, true: colors.primaryDark }}
            thumbColor={showOnWebsite ? colors.primary : colors.textMuted}
          />
        </View>

        <Button
          title={existing ? 'حفظ التعديلات' : 'إضافة المنتج'}
          icon="checkmark"
          onPress={save}
          loading={busy}
          style={styles.save}
        />
      </View>

      <BottomSheet visible={sheet} onClose={() => setSheet(false)} title="إضافة صورة">
        <View style={styles.sheet}>
          <ListRow title="التقاط صورة" icon="camera-outline" onPress={() => addPicture('camera')} />
          <ListRow title="اختيار من المعرض" icon="images-outline" onPress={() => addPicture('library')} />
        </View>
      </BottomSheet>

      <BarcodeScannerModal
        visible={scanning}
        onClose={() => setScanning(false)}
        onScanned={(code) => setBarcode(code)}
        title="مسح باركود المنتج"
      />
    </Screen>
  );
}

function Chip({
  label,
  active,
  icon,
  onPress,
}: {
  label: string;
  active?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  return (
    <PressableScale onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      {icon ? <Ionicons name={icon} size={14} color={colors.textMuted} /> : null}
      <AppText variant="caption" weight="semibold" color={active ? colors.white : colors.textMuted}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  form: { padding: spacing.lg, gap: spacing.md },
  pair: { flexDirection: 'row', gap: spacing.md },
  cell: { flex: 1 },
  save: { marginTop: spacing.md },
  label: { marginBottom: spacing.xs, marginStart: spacing.xs },
  hint: { marginTop: spacing.xs, marginStart: spacing.xs },
  pics: { gap: spacing.sm, paddingVertical: spacing.xs },
  addPic: {
    width: 84,
    height: 84,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  pic: { width: 84, height: 84 },
  picInner: { flex: 1, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface2 },
  picImg: { width: '100%', height: '100%' },
  picRemove: {
    position: 'absolute',
    top: 4,
    end: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainTag: {
    position: 'absolute',
    bottom: 4,
    start: 4,
    paddingHorizontal: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  barcodeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ltr: { writingDirection: 'ltr', textAlign: 'left' },
  warn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -spacing.xs },
  chips: { gap: spacing.sm, paddingVertical: spacing.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sheet: { paddingBottom: spacing.md },
});

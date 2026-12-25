import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { BarcodeScannerModal } from '../../components/BarcodeScanner';
import { AppText, Card, Fab, Header, IconButton, PressableScale, Screen, SearchBar, confirm } from '../../components/ui';
import {
  findProductByBarcode,
  formatQty,
  isLowStock,
  selectLowStockCount,
  selectStockValue,
  useInventoryStore,
  type Product,
} from '../../store/inventory';
import { colors, radius, spacing } from '../../theme';
import { formatMoney, haptic } from '../../utils/format';

function ShelfArt() {
  return (
    <Svg width={180} height={150} viewBox="0 0 180 150">
      <Circle cx={90} cy={72} r={62} fill={colors.primarySoft} />
      <Rect x={22} y={112} width={136} height={8} rx={4} fill={colors.border} />
      <Rect x={38} y={66} width={46} height={46} rx={8} fill={colors.surface2} stroke={colors.border} strokeWidth={2} />
      <Rect x={56} y={66} width={10} height={18} fill={colors.primary} />
      <Rect x={92} y={78} width={38} height={34} rx={7} fill={colors.surface2} stroke={colors.border} strokeWidth={2} />
      <Rect x={106} y={78} width={10} height={13} fill={colors.primaryDark} />
      <Rect x={62} y={28} width={40} height={38} rx={7} fill={colors.primary} />
      <Path d="M62 41 H102" stroke={colors.primaryDark} strokeWidth={3} />
      <Path d="M82 28 V66" stroke={colors.primaryDark} strokeWidth={3} />
      <Circle cx={142} cy={40} r={5} fill={colors.warning} />
      <Circle cx={30} cy={50} r={4} fill={colors.textFaint} />
    </Svg>
  );
}

function Summary({ icon, label, value, color }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; color: string }) {
  return (
    <Card style={styles.summary}>
      <Ionicons name={icon} size={18} color={color} />
      <AppText variant="title" weight="bold" color={color} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
      <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>
        {label}
      </AppText>
    </Card>
  );
}

function CategoryChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <PressableScale
      onPress={() => {
        haptic('light');
        onPress();
      }}
      style={[styles.chip, active && styles.chipActive]}
    >
      <AppText variant="caption" weight="semibold" color={active ? colors.white : colors.textMuted}>
        {label}
      </AppText>
    </PressableScale>
  );
}

export default function InventoryHomeScreen() {
  const navigation = useNavigation<any>();
  const products = useInventoryStore((s) => s.products);
  const stockValue = useInventoryStore(selectStockValue);
  const lowCount = useInventoryStore(selectLowStockCount);
  const categories = useInventoryStore((s) => s.categories);
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = categoryId ? products.filter((p) => p.categoryId === categoryId) : products;
    if (q) {
      list = list.filter((p) => p.name.toLowerCase().includes(q) || (p.barcode ?? '').toLowerCase().includes(q));
    }
    return [...list].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }, [products, query, categoryId]);

  const onScanned = (code: string) => {
    const found = findProductByBarcode(useInventoryStore.getState().products, code);
    if (found) {
      navigation.navigate('InventoryProductDetail', { productId: found.id });
    } else {
      confirm(
        'منتج غير موجود',
        `لا يوجد منتج بالباركود ${code}. هل تريد إضافته الآن؟`,
        () => navigation.navigate('InventoryProductForm', { barcode: code }),
        'إضافة',
      );
    }
  };

  const renderItem = ({ item, index }: { item: Product; index: number }) => {
    const low = isLowStock(item);
    const qtyColor = item.quantity <= 0 ? colors.danger : low ? colors.warning : colors.text;
    return (
      <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 40).duration(260)}>
        <Card style={styles.row} onPress={() => navigation.navigate('InventoryProductDetail', { productId: item.id })}>
          <View style={[styles.rowIcon, low && !item.images[0] && { backgroundColor: 'rgba(245,158,11,0.14)' }]}>
            {item.images[0] ? (
              <Image source={{ uri: item.images[0] }} style={styles.thumbImg} contentFit="cover" />
            ) : (
              <Ionicons name={low ? 'alert-circle' : 'cube'} size={20} color={low ? colors.warning : colors.primary} />
            )}
          </View>
          <View style={styles.rowBody}>
            <View style={styles.nameRow}>
              <AppText weight="semibold" numberOfLines={1} style={styles.nameText}>
                {item.name}
              </AppText>
              {item.showOnWebsite ? <Ionicons name="globe-outline" size={14} color={colors.primary} /> : null}
            </View>
            <AppText variant="caption" color={colors.textMuted}>
              {formatMoney(item.salePrice)}
              {low ? (item.quantity <= 0 ? '  ·  نفد المخزون' : '  ·  مخزون منخفض') : ''}
            </AppText>
          </View>
          <View style={styles.rowQty}>
            <AppText variant="title" weight="bold" color={qtyColor}>
              {formatQty(item.quantity)}
            </AppText>
            <AppText variant="caption" color={colors.textFaint}>
              {item.unit || 'قطعة'}
            </AppText>
          </View>
        </Card>
      </Animated.View>
    );
  };

  return (
    <Screen padded={false}>
      <Header
        title="المخزون"
        right={<IconButton icon="pricetags-outline" onPress={() => navigation.navigate('InventoryCategories')} />}
      />
      <FlatList
        data={filtered}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
        ListHeaderComponent={
          <View style={styles.head}>
            <View style={styles.summaries}>
              <Summary icon="cube-outline" label="عدد المنتجات" value={String(products.length)} color={colors.text} />
              <Summary icon="wallet-outline" label="قيمة المخزون" value={formatMoney(stockValue)} color={colors.success} />
              <Summary
                icon="alert-circle-outline"
                label="مخزون منخفض"
                value={String(lowCount)}
                color={lowCount > 0 ? colors.warning : colors.textMuted}
              />
            </View>
            {products.length > 0 && (
              <View style={styles.searchRow}>
                <View style={styles.searchFlex}>
                  <SearchBar value={query} onChangeText={setQuery} placeholder="ابحث بالاسم أو الباركود" />
                </View>
                <IconButton icon="barcode-outline" soft onPress={() => setScanning(true)} />
              </View>
            )}
            {categories.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                <CategoryChip label="الكل" active={categoryId === null} onPress={() => setCategoryId(null)} />
                {categories.map((c) => (
                  <CategoryChip
                    key={c.id}
                    label={c.name}
                    active={categoryId === c.id}
                    onPress={() => setCategoryId(categoryId === c.id ? null : c.id)}
                  />
                ))}
              </ScrollView>
            )}
          </View>
        }
        ListEmptyComponent={
          products.length === 0 ? (
            <View style={styles.empty}>
              <ShelfArt />
              <AppText variant="title" weight="bold" center>
                لا توجد منتجات بعد
              </AppText>
              <AppText color={colors.textMuted} center>
                أضف منتجاتك لتتابع الكميات والمبيعات بسهولة
              </AppText>
            </View>
          ) : (
            <View style={styles.empty}>
              <AppText color={colors.textMuted} center>
                لا توجد نتائج مطابقة
              </AppText>
            </View>
          )
        }
      />
      <Fab icon="add" label="منتج جديد" onPress={() => navigation.navigate('InventoryProductForm')} />
      <BarcodeScannerModal visible={scanning} onClose={() => setScanning(false)} onScanned={onScanned} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: 110 },
  head: { gap: spacing.md, marginBottom: spacing.md },
  summaries: { flexDirection: 'row', gap: spacing.sm },
  summary: { flex: 1, padding: spacing.md, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, gap: spacing.md },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImg: { width: '100%', height: '100%' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nameText: { flexShrink: 1 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  searchFlex: { flex: 1 },
  chips: { gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  rowBody: { flex: 1 },
  rowQty: { alignItems: 'center', minWidth: 48 },
  empty: { alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xxl, paddingHorizontal: spacing.xl },
});

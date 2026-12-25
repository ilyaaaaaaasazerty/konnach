import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  AppText,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  Fab,
  Header,
  IconButton,
  Input,
  PressableScale,
  Screen,
  confirm,
  toast,
} from '../../components/ui';
import { useInventoryStore, type Category } from '../../store/inventory';
import { colors, radius, spacing } from '../../theme';
import { haptic } from '../../utils/format';
import { deleteLocalImage, pickImage } from '../../utils/images';

export default function InventoryCategoriesScreen() {
  const categories = useInventoryStore((s) => s.categories);
  const products = useInventoryStore((s) => s.products);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [imageUri, setImageUri] = useState<string | undefined>();
  const [error, setError] = useState('');
  const fresh = useRef<string[]>([]); // pictures copied in the open sheet, not yet saved

  const count = (id: string) => products.reduce((n, p) => n + (p.categoryId === id ? 1 : 0), 0);

  const discardFresh = (keep?: string) => {
    fresh.current.filter((u) => u !== keep).forEach((u) => deleteLocalImage(u));
    fresh.current = [];
  };

  useEffect(() => () => discardFresh(), []);

  const openSheet = (cat: Category | null) => {
    setEditing(cat);
    setName(cat?.name ?? '');
    setImageUri(cat?.imageUri);
    setError('');
    fresh.current = [];
    setOpen(true);
  };

  const closeSheet = () => {
    discardFresh();
    setOpen(false);
  };

  const choosePicture = async () => {
    try {
      const uri = await pickImage('library');
      if (uri) {
        fresh.current.push(uri);
        setImageUri(uri);
      }
    } catch (e: any) {
      toast(e?.message || 'تعذر إضافة الصورة');
    }
  };

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('اكتب اسم الصنف');
      haptic('error');
      return;
    }
    const store = useInventoryStore.getState();
    const duplicate = store.categories.some((c) => c.id !== editing?.id && c.name.trim() === trimmed);
    if (duplicate) {
      setError('يوجد صنف بهذا الاسم');
      haptic('error');
      return;
    }
    if (editing) {
      if (editing.imageUri && editing.imageUri !== imageUri) deleteLocalImage(editing.imageUri);
      store.updateCategory(editing.id, { name: trimmed, imageUri });
      toast('تم حفظ الصنف');
    } else {
      store.addCategory({ name: trimmed, imageUri });
      toast('تمت إضافة الصنف');
    }
    discardFresh(imageUri);
    haptic('success');
    setOpen(false);
  };

  const remove = (cat: Category) => {
    const n = count(cat.id);
    confirm(
      'حذف الصنف',
      n > 0
        ? `سيتم حذف "${cat.name}" وستبقى ${n} منتجات بدون صنف.`
        : `سيتم حذف الصنف "${cat.name}".`,
      () => {
        if (cat.imageUri) deleteLocalImage(cat.imageUri);
        useInventoryStore.getState().removeCategory(cat.id);
        haptic('medium');
        toast('تم حذف الصنف');
      },
      'حذف',
    );
  };

  const renderItem = ({ item, index }: { item: Category; index: number }) => (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 40).duration(260)}>
      <Card style={styles.row} onPress={() => openSheet(item)}>
        <View style={styles.thumb}>
          {item.imageUri ? (
            <Image source={{ uri: item.imageUri }} style={styles.thumbImg} contentFit="cover" />
          ) : (
            <Ionicons name="pricetag" size={20} color={colors.primary} />
          )}
        </View>
        <View style={styles.body}>
          <AppText weight="semibold" numberOfLines={1}>
            {item.name}
          </AppText>
          <AppText variant="caption" color={colors.textMuted}>
            {count(item.id)} منتج
          </AppText>
        </View>
        <IconButton icon="trash-outline" color={colors.danger} onPress={() => remove(item)} />
      </Card>
    </Animated.View>
  );

  return (
    <Screen padded={false}>
      <Header title="الأصناف" />
      <FlatList
        data={categories}
        keyExtractor={(c) => c.id}
        renderItem={renderItem}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
        ListEmptyComponent={
          <EmptyState
            icon="pricetags-outline"
            title="لا توجد أصناف بعد"
            subtitle="نظّم منتجاتك في أصناف لتجدها وتعرضها في الموقع بسهولة"
          />
        }
      />
      <Fab icon="add" label="صنف جديد" onPress={() => openSheet(null)} />

      <BottomSheet visible={open} onClose={closeSheet} title={editing ? 'تعديل الصنف' : 'صنف جديد'}>
        <View style={styles.sheet}>
          <Input
            label="اسم الصنف"
            value={name}
            onChangeText={(v: string) => {
              setName(v);
              setError('');
            }}
            placeholder="مثال: مشروبات"
            error={error}
            autoFocus
          />
          <View style={styles.picRow}>
            <PressableScale style={styles.picBox} onPress={choosePicture}>
              {imageUri ? (
                <Image source={{ uri: imageUri }} style={styles.thumbImg} contentFit="cover" />
              ) : (
                <Ionicons name="image-outline" size={26} color={colors.primary} />
              )}
            </PressableScale>
            <View style={styles.picText}>
              <AppText weight="semibold">صورة الصنف (اختياري)</AppText>
              {imageUri ? (
                <Button
                  title="إزالة الصورة"
                  variant="ghost"
                  small
                  icon="close"
                  onPress={() => setImageUri(undefined)}
                />
              ) : (
                <AppText variant="caption" color={colors.textMuted}>
                  اضغط على المربع لاختيار صورة
                </AppText>
              )}
            </View>
          </View>
          <Button title={editing ? 'حفظ' : 'إضافة'} icon="checkmark" onPress={submit} />
        </View>
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: 110 },
  row: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, gap: spacing.md },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImg: { width: '100%', height: '100%' },
  body: { flex: 1 },
  sheet: { gap: spacing.md, paddingBottom: spacing.md },
  picRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  picBox: {
    width: 72,
    height: 72,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  picText: { flex: 1, alignItems: 'flex-start', gap: spacing.xs },
});

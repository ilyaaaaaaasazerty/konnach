import React, { useCallback, useRef, useState } from 'react';
import { FlatList, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { captureRef } from 'react-native-view-shot';
import { AppText, Button, Header, Screen, toast } from '../../components/ui';
import { useSettingsStore } from '../../store/settings';
import { colors, radius, spacing } from '../../theme';
import { haptic } from '../../utils/format';
import { BusinessCard, CARD_RATIO, CARD_TEMPLATE_COUNT } from './BusinessCard';

const TEMPLATES = Array.from({ length: CARD_TEMPLATE_COUNT }, (_, i) => i);
const viewability = { itemVisiblePercentThreshold: 60 };

export default function BusinessCardScreen() {
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const cardWidth = width - spacing.xl * 2;

  const businessName = useSettingsStore((s) => s.businessName);
  const ownerName = useSettingsStore((s) => s.ownerName);
  const phone = useSettingsStore((s) => s.phone);
  const address = useSettingsStore((s) => s.address);
  const info = { businessName, ownerName, phone, address };

  const [initial] = useState(() =>
    Math.min(Math.max(useSettingsStore.getState().cardTemplate || 0, 0), CARD_TEMPLATE_COUNT - 1)
  );
  const [selected, setSelected] = useState(initial);
  const [busy, setBusy] = useState<'save' | 'share' | null>(null);
  const cardRefs = useRef<(React.ComponentRef<typeof View> | null)[]>([]);

  const onViewable = useCallback(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const index = viewableItems[0]?.index;
    if (index == null) return;
    setSelected(index);
    if (useSettingsStore.getState().cardTemplate !== index) {
      useSettingsStore.getState().update({ cardTemplate: index });
      haptic('light');
    }
  }, []);

  const capture = useCallback(async () => {
    const node = cardRefs.current[selected];
    if (!node) throw new Error('card not mounted');
    return captureRef(node, { format: 'png', quality: 1, result: 'tmpfile' });
  }, [selected]);

  const download = async () => {
    if (busy) return;
    setBusy('save');
    try {
      const perm = await MediaLibrary.requestPermissionsAsync(true);
      if (!perm.granted) {
        toast('يجب السماح بالوصول إلى الصور لحفظ البطاقة');
        return;
      }
      const uri = await capture();
      await MediaLibrary.saveToLibraryAsync(uri);
      haptic('success');
      toast('تم حفظ البطاقة في معرض الصور');
    } catch {
      haptic('error');
      toast('تعذّر حفظ البطاقة');
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    if (busy) return;
    setBusy('share');
    try {
      const uri = await capture();
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'مشاركة بطاقة العمل' });
    } catch {
      haptic('error');
      toast('تعذّرت مشاركة البطاقة');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <Header title="بطاقة العمل" />
      <Animated.View entering={FadeInDown.duration(350)}>
        <AppText color={colors.textMuted} center style={styles.hint}>
          اسحب لاختيار التصميم الذي يعجبك
        </AppText>
        <FlatList
          data={TEMPLATES}
          keyExtractor={(i) => String(i)}
          horizontal
          snapToInterval={width}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={initial}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={viewability}
          style={{ height: Math.round(cardWidth * CARD_RATIO) + spacing.lg * 2, direction: 'ltr' }}
          renderItem={({ item }) => (
            <View style={[styles.page, { width }]}>
              <View
                collapsable={false}
                ref={(r) => {
                  cardRefs.current[item] = r;
                }}
              >
                <BusinessCard template={item} width={cardWidth} info={info} />
              </View>
            </View>
          )}
        />
        <View style={styles.dots}>
          {TEMPLATES.map((i) => (
            <View key={i} style={[styles.dot, i === selected && styles.dotActive]} />
          ))}
        </View>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(150).duration(350)} style={styles.actions}>
        <Button
          title="تعديل البطاقة"
          icon="create-outline"
          variant="soft"
          onPress={() => navigation.navigate('MoreCardEdit')}
        />
        <View style={styles.rowButtons}>
          <Button
            title="تحميل"
            icon="download-outline"
            variant="ghost"
            loading={busy === 'save'}
            onPress={download}
            style={styles.flex}
          />
          <Button
            title="مشاركة"
            icon="share-social-outline"
            loading={busy === 'share'}
            onPress={share}
            style={styles.flex}
          />
        </View>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hint: { marginTop: spacing.lg },
  page: { alignItems: 'center', justifyContent: 'center', direction: 'rtl' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: radius.pill, backgroundColor: colors.border },
  dotActive: { width: 22, backgroundColor: colors.primary },
  actions: { padding: spacing.xl, gap: spacing.md },
  rowButtons: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
});

import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AssistantError, transcribe } from '../../assistant';
import { AppText, BottomSheet, Button, Header, Input, PressableScale, Screen, SearchBar, toast } from '../../components/ui';
import { useAssistantStore } from '../../store/assistant';
import { Product, useInventoryStore } from '../../store/inventory';
import { colors, radius, spacing } from '../../theme';
import { haptic } from '../../utils/format';
import { deleteRecording, formatTimer, useMicStart, useVoiceRecorder } from './useVoiceRecorder';
import { MicPermissionSheet, PulseRings } from './VoiceParts';

const NO_NAMES: string[] = [];
/** A product name is short: stop listening after a few seconds. */
const NAME_MAX_SECONDS = 8;
const MIC = 56;

function NameChip({ name, onRemove }: { name: string; onRemove?: () => void }) {
  return (
    <View style={styles.chip}>
      <AppText variant="caption" weight="semibold">
        {name}
      </AppText>
      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={10} accessibilityLabel={`حذف ${name}`}>
          <Ionicons name="close-circle" size={16} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Add / remove the spoken names of one product, by typing or by saying them. */
function NamesSheet({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const names = useAssistantStore((s) => (product ? s.spokenNames[product.id] : undefined)) ?? NO_NAMES;
  const addSpokenName = useAssistantStore((s) => s.addSpokenName);
  const removeSpokenName = useAssistantStore((s) => s.removeSpokenName);
  const [text, setText] = useState('');
  const [working, setWorking] = useState(false);
  const productRef = useRef(product);
  productRef.current = product;

  const add = (raw: string): boolean => {
    const p = productRef.current;
    const name = raw.trim().replace(/[.،؟!?]+$/, '').trim();
    if (!p || !name) return false;
    addSpokenName(p.id, name);
    return true;
  };

  const finishRef = useRef<() => void>(() => {});
  const { recording, seconds, level, start, stop, cancel } = useVoiceRecorder();

  const finish = useCallback(async () => {
    const uri = await stop();
    if (!uri) return;
    setWorking(true);
    try {
      const heard = (await transcribe(uri)).trim();
      if (heard && add(heard)) {
        haptic('success');
        toast(`أُضيف: ${heard}`);
      } else {
        haptic('error');
        toast('لم أسمع شيئاً واضحاً، حاول مرة أخرى');
      }
    } catch (e) {
      haptic('error');
      toast(e instanceof AssistantError ? e.message : 'تعذّر تحويل الصوت إلى نص');
    } finally {
      deleteRecording(uri);
      setWorking(false);
    }
    // `add` only reads refs and stable store actions
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stop]);
  finishRef.current = finish;

  // Short cap for a product name (the recorder's own cap is the 60 s of the chat).
  React.useEffect(() => {
    if (recording && seconds >= NAME_MAX_SECONDS) finishRef.current();
  }, [recording, seconds]);

  const mic = useMicStart(
    start,
    useCallback(() => {
      haptic('error');
      toast('تعذّر بدء التسجيل، حاول مرة أخرى');
    }, []),
  );

  const close = () => {
    if (recording) cancel();
    setText('');
    onClose();
  };

  return (
    <>
      <BottomSheet visible={!!product} onClose={close} title={product?.name ?? ''}>
        <AppText variant="caption" color={colors.textMuted}>
          الأسماء التي تقولها لهذا المنتج. المساعد يستعملها ليعرفه حين تتكلّم أو تكتب.
        </AppText>

        <View style={styles.sheetChips}>
          {names.length === 0 ? (
            <AppText variant="caption" color={colors.textFaint}>
              لا توجد أسماء بعد.
            </AppText>
          ) : (
            names.map((n) => <NameChip key={n} name={n} onRemove={() => product && removeSpokenName(product.id, n)} />)
          )}
        </View>

        <View style={styles.sayRow}>
          <View style={styles.micWrap}>
            <PulseRings active={recording} level={level} size={MIC} />
            {working ? (
              <View style={[styles.mic, styles.micBusy]}>
                <ActivityIndicator color={colors.white} />
              </View>
            ) : (
              <PressableScale
                onPress={() => {
                  haptic('medium');
                  if (recording) finish();
                  else mic.begin();
                }}
                scaleTo={0.9}
                style={styles.mic}
                accessibilityRole="button"
                accessibilityLabel={recording ? 'إيقاف التسجيل' : 'قل اسم المنتج'}
              >
                <Ionicons name={recording ? 'stop' : 'mic'} size={24} color={colors.white} />
              </PressableScale>
            )}
          </View>
          <View style={styles.flex}>
            <AppText weight="semibold">
              {working ? 'أحوّل صوتك إلى نص…' : recording ? `أسمعك… ${formatTimer(seconds)}` : 'قل الاسم كما تنطقه'}
            </AppText>
            <AppText variant="caption" color={colors.textMuted}>
              {recording ? 'اضغط الزر عند الانتهاء' : 'اضغط الميكروفون وقل اسم المنتج فقط'}
            </AppText>
          </View>
          {recording ? <Button title="إلغاء" variant="ghost" small onPress={() => cancel()} /> : null}
        </View>

        <Input
          label="أو اكتبه"
          value={text}
          onChangeText={setText}
          placeholder="مثال: شارجور سريع"
          returnKeyType="done"
          onSubmitEditing={() => {
            if (add(text)) setText('');
          }}
        />
        <Button
          title="إضافة الاسم"
          icon="add"
          disabled={!text.trim()}
          onPress={() => {
            if (add(text)) {
              setText('');
              haptic('light');
            }
          }}
        />
      </BottomSheet>
      <MicPermissionSheet {...mic.sheet} />
    </>
  );
}

export default function AssistantSpokenNamesScreen() {
  const products = useInventoryStore((s) => s.products);
  const spokenNames = useAssistantStore((s) => s.spokenNames);
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.barcode ?? '').includes(q) ||
          (spokenNames[p.id] ?? NO_NAMES).some((n) => n.toLowerCase().includes(q)),
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }, [products, spokenNames, query]);

  const open = products.find((p) => p.id === openId) ?? null;

  return (
    <Screen padded={false}>
      <Header title="أسماء المنتجات كما تنطقها" />
      <View style={styles.top}>
        <SearchBar value={query} onChangeText={setQuery} placeholder="ابحث عن منتج" />
      </View>
      <FlatList
        data={list}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="pricetags-outline" size={40} color={colors.textFaint} />
            <AppText color={colors.textMuted} center>
              {products.length === 0 ? 'لا توجد منتجات في المخزون بعد. أضف منتجاتك أولاً.' : 'لا توجد منتجات مطابقة'}
            </AppText>
          </View>
        }
        renderItem={({ item, index }) => {
          const names = spokenNames[item.id] ?? NO_NAMES;
          return (
            <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 35).duration(240)}>
              <Pressable
                onPress={() => {
                  haptic('light');
                  setOpenId(item.id);
                }}
                android_ripple={{ color: colors.surface2 }}
                style={styles.row}
              >
                <View style={styles.flex}>
                  <AppText weight="semibold" numberOfLines={1}>
                    {item.name}
                  </AppText>
                  {names.length > 0 ? (
                    <View style={styles.rowChips}>
                      {names.map((n) => (
                        <NameChip key={n} name={n} />
                      ))}
                    </View>
                  ) : (
                    <AppText variant="caption" color={colors.textFaint}>
                      لا توجد أسماء منطوقة
                    </AppText>
                  )}
                </View>
                <View style={styles.addBadge}>
                  <Ionicons name={names.length > 0 ? 'create-outline' : 'add'} size={18} color={colors.primary} />
                </View>
              </Pressable>
            </Animated.View>
          );
        }}
      />
      <NamesSheet product={open} onClose={() => setOpenId(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  listContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.sm },
  empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  rowChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  addBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
  },
  sheetChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.md },
  sayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
  },
  micWrap: { width: MIC, height: MIC, alignItems: 'center', justifyContent: 'center' },
  mic: {
    width: MIC,
    height: MIC,
    borderRadius: MIC / 2,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micBusy: { opacity: 0.7 },
});

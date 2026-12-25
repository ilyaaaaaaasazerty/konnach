import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp, ZoomIn } from 'react-native-reanimated';
import { ask, AssistantError, hasApiKey, transcribe } from '../../assistant';
import type { ChatMessage } from '../../assistant';
import { AppText, Button, Card, IconButton, PressableScale, Screen, toast } from '../../components/ui';
import { useAssistantStore } from '../../store/assistant';
import { useSettingsStore } from '../../store/settings';
import { colors, radius, spacing } from '../../theme';
import { haptic, uid } from '../../utils/format';
import { Composer } from './Composer';
import { ErrorBubble, MessageBubble, TranscribingBubble, TypingBubble } from './MessageBubble';
import { deleteRecording } from './useVoiceRecorder';

/** Example requests, written the way a shop owner would say them. */
const EXAMPLES = [
  'بعت 2 شارجور و كابل، خلّصني 1500',
  'دخّلت 20 كرطونة ما للسلعة',
  'محمد دّا سلعة بـ 3000 كريدي',
  'خرّجت 500 دينار تاع الضو',
  'شحال بقى من شارجور؟',
  'زيد منتوج جديد: كاسك بلوتوث، شريتو بـ 800 و نبيعو بـ 1200، عندي 10',
];

type Failure = {
  message: string;
  code?: string;
  retry: { kind: 'ask'; text: string } | { kind: 'transcribe'; uri: string };
};

function readError(e: unknown): { message: string; code?: string } {
  if (e instanceof AssistantError) return { message: e.message, code: e.code };
  return { message: 'حدث خطأ غير متوقع. حاول مرة أخرى.' };
}

export default function AssistantHomeScreen() {
  const navigation = useNavigation<any>();
  const businessName = useSettingsStore((s) => s.businessName);
  const messages = useAssistantStore((s) => s.messages);
  const addMessage = useAssistantStore((s) => s.addMessage);

  const [input, setInput] = useState('');
  const [phase, setPhase] = useState<'idle' | 'transcribing' | 'thinking'>('idle');
  const [failure, setFailure] = useState<Failure | null>(null);
  const [keyReady, setKeyReady] = useState<boolean | null>(null);

  const listRef = useRef<FlatList<ChatMessage>>(null);
  const mounted = useRef(true);
  const failureRef = useRef<Failure | null>(null);
  failureRef.current = failure;
  const busyRef = useRef(false);
  /** Messages created after the screen opened slide in; the history does not. */
  const openedAt = useRef(Date.now());

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  // The key may have been added or removed in the settings: check each time the tab is shown.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      hasApiKey()
        .then((v) => alive && setKeyReady(v))
        .catch(() => alive && setKeyReady(false));
      return () => {
        alive = false;
      };
    }, []),
  );

  const data = useMemo(() => [...messages].reverse(), [messages]);

  const scrollToNewest = () => {
    requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }));
  };

  const fail = (e: unknown, retry: Failure['retry']) => {
    haptic('error');
    if (mounted.current) setFailure({ ...readError(e), retry });
    else if (retry.kind === 'transcribe') deleteRecording(retry.uri);
  };

  /** A failure that was not retried stays in the history as a plain (inactive) error message. */
  const settleFailure = () => {
    const f = failureRef.current;
    if (!f) return;
    if (f.retry.kind === 'transcribe') deleteRecording(f.retry.uri);
    addMessage({ id: uid(), role: 'assistant', text: f.message, createdAt: Date.now(), error: true });
    failureRef.current = null;
    setFailure(null);
  };

  const runAsk = async (text: string) => {
    busyRef.current = true;
    setPhase('thinking');
    scrollToNewest();
    try {
      const { reply, actions } = await ask(text);
      const cards = (actions ?? []).map((action) => ({ id: uid(), action, status: 'pending' as const }));
      addMessage({
        id: uid(),
        role: 'assistant',
        text: (reply ?? '').trim() || (cards.length > 0 ? 'راجع ما فهمتُه ثم أكّد:' : 'لم أفهم الطلب. جرّب أن تقوله بطريقة أخرى.'),
        createdAt: Date.now(),
        cards: cards.length > 0 ? cards : undefined,
      });
      haptic('light');
    } catch (e) {
      fail(e, { kind: 'ask', text });
    } finally {
      busyRef.current = false;
      if (mounted.current) {
        setPhase('idle');
        scrollToNewest();
      }
    }
  };

  const submit = (raw: string, viaVoice: boolean) => {
    const text = raw.trim();
    if (!text || busyRef.current) return;
    settleFailure();
    // The request becomes a bubble first, so the text is never lost whatever happens next.
    addMessage({ id: uid(), role: 'user', text, createdAt: Date.now(), viaVoice: viaVoice || undefined });
    runAsk(text);
  };

  const runTranscribe = async (uri: string) => {
    busyRef.current = true;
    setPhase('transcribing');
    scrollToNewest();
    let text = '';
    try {
      text = (await transcribe(uri)).trim();
    } catch (e) {
      busyRef.current = false;
      if (mounted.current) setPhase('idle');
      // keep the recording so "retry" does not make him speak again
      fail(e, { kind: 'transcribe', uri });
      return;
    }
    deleteRecording(uri);
    busyRef.current = false;
    if (!text) {
      if (mounted.current) setPhase('idle');
      haptic('error');
      toast('لم أسمع شيئاً واضحاً، حاول مرة أخرى');
      return;
    }
    submit(text, true);
  };

  const onVoice = (uri: string) => {
    if (busyRef.current) {
      deleteRecording(uri);
      return;
    }
    settleFailure();
    runTranscribe(uri);
  };

  const onSend = () => {
    const text = input.trim();
    if (!text || busyRef.current) return;
    setInput('');
    submit(text, false);
  };

  const retry = () => {
    const f = failureRef.current;
    if (!f || busyRef.current) return;
    failureRef.current = null;
    setFailure(null);
    if (f.retry.kind === 'ask') runAsk(f.retry.text);
    else runTranscribe(f.retry.uri);
  };

  const openSettings = () => navigation.navigate('AssistantSettings');

  const onExample = (text: string) => {
    haptic('light');
    if (keyReady && !busyRef.current) submit(text, false);
    else setInput(text);
  };

  const topBar = (
    <View style={styles.topBar}>
      <View style={styles.logo}>
        <Ionicons name="sparkles" size={20} color={colors.primary} />
      </View>
      <View style={styles.flex}>
        <AppText variant="title" weight="bold" numberOfLines={1}>
          {businessName || 'دفتري'}
        </AppText>
        <AppText variant="caption" color={colors.textMuted}>
          المساعد
        </AppText>
      </View>
      <IconButton icon="settings-outline" soft onPress={openSettings} accessibilityLabel="إعدادات المساعد" />
    </View>
  );

  const keyCard =
    keyReady === false ? (
      <Animated.View entering={FadeInDown.duration(280)}>
        <Card style={styles.keyCard}>
          <View style={styles.keyHead}>
            <View style={styles.keyIcon}>
              <Ionicons name="key" size={20} color={colors.warning} />
            </View>
            <View style={styles.flex}>
              <AppText weight="bold">خطوة واحدة لتشغيل المساعد</AppText>
              <AppText variant="caption" color={colors.textMuted}>
                أضف مفتاح الخدمة في الإعدادات مرة واحدة، ثم اطلب ما تريد بالكتابة أو بالصوت.
              </AppText>
            </View>
          </View>
          <Button title="فتح إعدادات المساعد" icon="settings-outline" onPress={openSettings} />
        </Card>
      </Animated.View>
    ) : null;

  const showEmpty = messages.length === 0 && phase === 'idle' && !failure;

  // The list is inverted: its "header" sits at the bottom, under the newest message.
  const tail = (
    <View>
      {phase === 'transcribing' ? <TranscribingBubble /> : null}
      {phase === 'thinking' ? <TypingBubble /> : null}
      {failure && phase === 'idle' ? (
        <Animated.View entering={FadeInUp.duration(220)} style={styles.failure}>
          <ErrorBubble
            message={failure.message}
            onRetry={retry}
            onSettings={failure.code === 'no_key' || failure.code === 'auth' ? openSettings : undefined}
          />
        </Animated.View>
      ) : null}
    </View>
  );

  return (
    <Screen padded={false}>
      {topBar}

      {showEmpty ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.empty}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View entering={ZoomIn.duration(350)} style={styles.art}>
            <Ionicons name="chatbubbles" size={46} color={colors.primary} />
            <View style={styles.artMic}>
              <Ionicons name="mic" size={16} color={colors.white} />
            </View>
          </Animated.View>
          <AppText variant="h2" weight="bold" center>
            قل ما حدث، وأنا أسجّله
          </AppText>
          <AppText color={colors.textMuted} center style={styles.emptySub}>
            اكتب أو تكلّم بطريقتك. أعرض عليك ما فهمتُه، ولا يُسجَّل شيء قبل أن تؤكّد.
          </AppText>

          {keyCard}

          <AppText variant="caption" color={colors.textMuted} style={styles.examplesTitle}>
            جرّب مثلاً
          </AppText>
          {EXAMPLES.map((text, i) => (
            <Animated.View key={text} entering={FadeInDown.delay(80 + i * 50).duration(260)}>
              <PressableScale onPress={() => onExample(text)} style={styles.example}>
                <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.primary} />
                <AppText style={styles.flex}>{text}</AppText>
              </PressableScale>
            </Animated.View>
          ))}
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          style={styles.flex}
          data={data}
          inverted
          keyExtractor={(m) => m.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          initialNumToRender={12}
          windowSize={9}
          ListHeaderComponent={tail}
          renderItem={({ item }) =>
            item.createdAt >= openedAt.current ? (
              // inside an inverted list "up" and "down" are swapped: this slides in from below
              <Animated.View entering={FadeInUp.duration(240)}>
                <MessageBubble message={item} onReuse={setInput} />
              </Animated.View>
            ) : (
              <MessageBubble message={item} onReuse={setInput} />
            )
          }
        />
      )}

      {!showEmpty && keyReady === false ? (
        <PressableScale onPress={openSettings} style={styles.keyBanner} accessibilityRole="button">
          <Ionicons name="key" size={16} color={colors.warning} />
          <AppText variant="caption" weight="semibold" color={colors.warning} style={styles.flex}>
            المساعد غير مفعّل: أضف مفتاح الخدمة من الإعدادات
          </AppText>
          <Ionicons name="chevron-back" size={16} color={colors.warning} />
        </PressableScale>
      ) : null}

      <Composer value={input} onChangeText={setInput} onSend={onSend} onVoice={onVoice} busy={phase !== 'idle'} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
  empty: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.sm },
  art: {
    alignSelf: 'center',
    width: 96,
    height: 96,
    borderRadius: 48,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  artMic: {
    position: 'absolute',
    bottom: 2,
    end: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySub: { marginBottom: spacing.md },
  examplesTitle: { marginTop: spacing.md, marginStart: spacing.xs },
  example: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  keyCard: { gap: spacing.md, borderColor: colors.warning },
  keyHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  keyIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // inverted: paddingTop is the visual bottom
  listContent: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.md },
  failure: { marginBottom: spacing.md },
  keyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warning,
    backgroundColor: colors.surface,
  },
});

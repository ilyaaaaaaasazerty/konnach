import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { AssistantError, hasApiKey, listModels, setApiKey, testConnection } from '../../assistant';
import {
  AppText,
  BottomSheet,
  Button,
  Card,
  confirm,
  Header,
  IconButton,
  Input,
  ListRow,
  Screen,
  toast,
} from '../../components/ui';
import { useAssistantStore } from '../../store/assistant';
import { colors, radius, spacing } from '../../theme';
import { haptic } from '../../utils/format';

const errorText = (e: unknown) => (e instanceof AssistantError ? e.message : 'حدث خطأ غير متوقع. حاول مرة أخرى.');

function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={styles.sectionTitle}>
      <AppText weight="bold">{title}</AppText>
      {hint ? (
        <AppText variant="caption" color={colors.textMuted}>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

/** Model choice: the provider's list when it answers, and always a free-text field. */
function ModelSheet({
  visible,
  title,
  current,
  speech,
  onClose,
  onPick,
}: {
  visible: boolean;
  title: string;
  current: string;
  /** Speech-to-text models first. */
  speech: boolean;
  onClose: () => void;
  onPick: (model: string) => void;
}) {
  const [models, setModels] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setModels(null);
    setError(null);
    setTyped(current);
    listModels()
      .then((list) => alive && setModels(list))
      .catch((e) => {
        if (!alive) return;
        setModels([]);
        setError(errorText(e));
      });
    return () => {
      alive = false;
    };
  }, [visible, current]);

  const sorted = useMemo(() => {
    const isSpeech = (m: string) => /whisper|transcri|speech|stt|asr/i.test(m);
    const list = [...(models ?? [])].sort((a, b) => a.localeCompare(b));
    const first = list.filter((m) => isSpeech(m) === speech);
    const rest = list.filter((m) => isSpeech(m) !== speech);
    return [...first, ...rest];
  }, [models, speech]);

  return (
    <BottomSheet visible={visible} onClose={onClose} title={title}>
      <Input
        label="اسم النموذج (يمكنك كتابته يدوياً)"
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="model-id"
        style={styles.ltr}
      />
      <Button
        title="استعمال هذا الاسم"
        icon="checkmark"
        variant="soft"
        disabled={!typed.trim()}
        onPress={() => onPick(typed.trim())}
      />
      <View style={styles.modelList}>
        {models === null ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
            <AppText variant="caption" color={colors.textMuted}>
              أجلب قائمة النماذج…
            </AppText>
          </View>
        ) : null}
        {error ? (
          <AppText variant="caption" color={colors.warning}>
            {error} — يمكنك كتابة الاسم يدوياً في الأعلى.
          </AppText>
        ) : null}
        {sorted.map((m) => (
          <Pressable
            key={m}
            onPress={() => onPick(m)}
            android_ripple={{ color: colors.surface2 }}
            style={[styles.model, m === current && styles.modelActive]}
          >
            <AppText weight={m === current ? 'bold' : 'regular'} style={styles.flex} numberOfLines={1}>
              {m}
            </AppText>
            {m === current ? <Ionicons name="checkmark-circle" size={18} color={colors.primary} /> : null}
          </Pressable>
        ))}
      </View>
    </BottomSheet>
  );
}

export default function AssistantSettingsScreen() {
  const navigation = useNavigation<any>();
  const baseUrl = useAssistantStore((s) => s.baseUrl);
  const chatModel = useAssistantStore((s) => s.chatModel);
  const sttModel = useAssistantStore((s) => s.sttModel);
  const speakingNotes = useAssistantStore((s) => s.speakingNotes);
  const examples = useAssistantStore((s) => s.examples);
  const messageCount = useAssistantStore((s) => s.messages.length);
  const update = useAssistantStore((s) => s.update);
  const addExample = useAssistantStore((s) => s.addExample);
  const removeExample = useAssistantStore((s) => s.removeExample);
  const clearChat = useAssistantStore((s) => s.clearChat);

  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [keyText, setKeyText] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);

  const [urlText, setUrlText] = useState(baseUrl);
  const [notesText, setNotesText] = useState(speakingNotes);
  const [said, setSaid] = useState('');
  const [meaning, setMeaning] = useState('');
  const [modelSheet, setModelSheet] = useState<'chat' | 'stt' | null>(null);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    hasApiKey()
      .then((v) => alive && setHasKey(v))
      .catch(() => alive && setHasKey(false));
    return () => {
      alive = false;
    };
  }, []);

  const commitUrl = () => {
    const next = urlText.trim().replace(/\/+$/, '');
    if (!next) {
      setUrlText(baseUrl);
      return;
    }
    if (next !== baseUrl) {
      update({ baseUrl: next });
      setTestResult(null);
    }
    setUrlText(next);
  };

  // Leaving with the back button does not blur the field: save the notes on the way out too.
  const notesRef = useRef(notesText);
  notesRef.current = notesText;
  useEffect(
    () => () => {
      const s = useAssistantStore.getState();
      if (notesRef.current !== s.speakingNotes) s.update({ speakingNotes: notesRef.current });
    },
    [],
  );

  const commitNotes = () => {
    if (notesText !== speakingNotes) update({ speakingNotes: notesText });
  };

  const saveKey = async () => {
    const key = keyText.trim();
    if (!key || savingKey) return;
    setSavingKey(true);
    try {
      await setApiKey(key);
      setKeyText('');
      setShowKey(false);
      setHasKey(true);
      setTestResult(null);
      haptic('success');
      toast('تم حفظ المفتاح');
    } catch (e) {
      haptic('error');
      toast(errorText(e));
    } finally {
      setSavingKey(false);
    }
  };

  const removeKey = () =>
    confirm('حذف المفتاح؟', 'سيتوقف المساعد عن العمل حتى تضيف مفتاحاً جديداً. بقية التطبيق لا تتأثر.', () => {
      setApiKey(null)
        .then(() => {
          setHasKey(false);
          setTestResult(null);
          toast('تم حذف المفتاح');
        })
        .catch((e) => toast(errorText(e)));
    }, 'حذف');

  const test = async () => {
    commitUrl();
    setTesting(true);
    setTestResult(null);
    try {
      await testConnection();
      haptic('success');
      setTestResult({ ok: true, text: 'الاتصال يعمل، المساعد جاهز.' });
    } catch (e) {
      haptic('error');
      setTestResult({ ok: false, text: errorText(e) });
    } finally {
      setTesting(false);
    }
  };

  const saveExample = () => {
    const a = said.trim();
    const b = meaning.trim();
    if (!a || !b) {
      haptic('error');
      toast('اكتب الجملة ومعناها');
      return;
    }
    addExample(a, b);
    setSaid('');
    setMeaning('');
    haptic('light');
  };

  return (
    <Screen padded={false} scroll style={styles.content}>
      <Header title="إعدادات المساعد" />

      <View style={styles.body}>
        <SectionTitle
          title="مفتاح الخدمة"
          hint="المفتاح يُحفظ في هذا الهاتف فقط، في خزنة النظام الآمنة، ولا يدخل في النسخة الاحتياطية."
        />
        <Card style={styles.card}>
          {hasKey === null ? (
            <ActivityIndicator color={colors.primary} />
          ) : hasKey ? (
            <View style={styles.keyRow}>
              <View style={[styles.keyIcon, { backgroundColor: colors.successSoft }]}>
                <Ionicons name="key" size={18} color={colors.success} />
              </View>
              <View style={styles.flex}>
                <AppText weight="semibold">المفتاح محفوظ</AppText>
                <AppText variant="caption" color={colors.textMuted}>
                  ••••••••••••••••
                </AppText>
              </View>
              <Button title="حذف" icon="trash-outline" variant="ghost" small onPress={removeKey} />
            </View>
          ) : (
            <>
              <View style={styles.keyInputRow}>
                <View style={styles.flex}>
                  <Input
                    label="الصق المفتاح هنا (اضغط مطوّلاً ثم «لصق»)"
                    value={keyText}
                    onChangeText={setKeyText}
                    secureTextEntry={!showKey}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="API key"
                    style={styles.ltr}
                  />
                </View>
                <IconButton
                  icon={showKey ? 'eye-off-outline' : 'eye-outline'}
                  soft
                  onPress={() => setShowKey((v) => !v)}
                  accessibilityLabel={showKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                />
              </View>
              <Button title="حفظ المفتاح" icon="checkmark" onPress={saveKey} loading={savingKey} disabled={!keyText.trim()} />
            </>
          )}
        </Card>

        <SectionTitle title="الاتصال" hint="أي خدمة متوافقة مع واجهة OpenAI تعمل هنا." />
        <Card style={styles.card}>
          <Input
            label="عنوان الخدمة"
            value={urlText}
            onChangeText={setUrlText}
            onBlur={commitUrl}
            onSubmitEditing={commitUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="https://"
            style={styles.ltr}
          />
          <ListRow title="نموذج المحادثة" subtitle={chatModel || 'غير محدد'} icon="chatbubbles-outline" chevron onPress={() => setModelSheet('chat')} />
          <ListRow title="نموذج تحويل الصوت إلى نص" subtitle={sttModel || 'غير محدد'} icon="mic-outline" chevron onPress={() => setModelSheet('stt')} />
          <Button title="اختبار الاتصال" icon="pulse" variant="soft" onPress={test} loading={testing} />
          {testResult ? (
            <View style={styles.testResult}>
              <Ionicons
                name={testResult.ok ? 'checkmark-circle' : 'alert-circle'}
                size={18}
                color={testResult.ok ? colors.success : colors.danger}
              />
              <AppText color={testResult.ok ? colors.success : colors.danger} style={styles.flex}>
                {testResult.text}
              </AppText>
            </View>
          ) : null}
        </Card>

        <SectionTitle title="طريقتك في الكلام" hint="كلما عرف المساعد طريقتك أكثر، فهمك أحسن." />
        <Card style={styles.card}>
          <Input
            label="ملاحظات عن كلامك"
            value={notesText}
            onChangeText={setNotesText}
            onBlur={commitNotes}
            multiline
            placeholder="مثال: أقول الأسعار بالسنتيم. «ألف» تعني 10 دنانير. أسمّي الزبائن بألقابهم."
          />
          <ListRow
            title="أسماء المنتجات كما تنطقها"
            subtitle="أضف لكل منتج الأسماء التي تقولها له"
            icon="pricetags-outline"
            chevron
            onPress={() => {
              commitNotes();
              navigation.navigate('AssistantSpokenNames');
            }}
          />
        </Card>

        <SectionTitle title="جُمل من عندك" hint="جملة كما تقولها أنت، وما تقصده بها." />
        <Card style={styles.card}>
          {examples.length === 0 ? (
            <AppText variant="caption" color={colors.textFaint}>
              لا توجد جُمل بعد.
            </AppText>
          ) : (
            examples.map((ex) => (
              <View key={ex.id} style={styles.example}>
                <View style={styles.flex}>
                  <AppText weight="semibold">{ex.said}</AppText>
                  <AppText variant="caption" color={colors.textMuted}>
                    المعنى: {ex.meaning}
                  </AppText>
                </View>
                <IconButton
                  icon="close"
                  soft
                  size={16}
                  color={colors.textMuted}
                  onPress={() => removeExample(ex.id)}
                  accessibilityLabel="حذف الجملة"
                />
              </View>
            ))
          )}
          <View style={styles.divider} />
          <Input label="ما تقوله" value={said} onChangeText={setSaid} placeholder="مثال: دّالي زوج باكيات" />
          <Input label="ما تقصده" value={meaning} onChangeText={setMeaning} placeholder="مثال: بيع 2 علبة سجائر" />
          <Button title="إضافة الجملة" icon="add" variant="soft" onPress={saveExample} disabled={!said.trim() || !meaning.trim()} />
        </Card>

        <SectionTitle title="المحادثة" />
        <Button
          title="مسح المحادثة"
          icon="trash-outline"
          variant="ghost"
          disabled={messageCount === 0}
          onPress={() =>
            confirm(
              'مسح المحادثة؟',
              'تُحذف الرسائل والبطاقات من هذه الشاشة فقط. ما سُجّل في الدفاتر يبقى كما هو.',
              () => {
                clearChat();
                toast('تم مسح المحادثة');
              },
              'مسح',
            )
          }
        />
      </View>

      <ModelSheet
        visible={modelSheet !== null}
        title={modelSheet === 'stt' ? 'نموذج تحويل الصوت إلى نص' : 'نموذج المحادثة'}
        current={modelSheet === 'stt' ? sttModel : chatModel}
        speech={modelSheet === 'stt'}
        onClose={() => setModelSheet(null)}
        onPick={(model) => {
          update(modelSheet === 'stt' ? { sttModel: model } : { chatModel: model });
          setTestResult(null);
          haptic('light');
          setModelSheet(null);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingBottom: spacing.xxl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  sectionTitle: { marginTop: spacing.lg, marginBottom: spacing.xs, marginStart: spacing.xs, gap: 2 },
  card: { gap: spacing.sm },
  ltr: { textAlign: 'left', writingDirection: 'ltr' },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  keyIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  keyInputRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  testResult: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  example: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  modelList: { marginTop: spacing.md, gap: spacing.xs },
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  model: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  modelActive: { borderWidth: 1, borderColor: colors.primary },
});

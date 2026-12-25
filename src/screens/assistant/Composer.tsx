import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useMemo, useRef } from 'react';
import { I18nManager, PanResponder, StyleSheet, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { AppText, PressableScale, toast } from '../../components/ui';
import { colors, fonts, radius, spacing } from '../../theme';
import { haptic } from '../../utils/format';
import { deleteRecording, formatTimer, MAX_RECORD_SECONDS, useMicStart, useVoiceRecorder } from './useVoiceRecorder';
import { MicPermissionSheet, PulseRings } from './VoiceParts';

const MIC = 58;
const SWIPE_CANCEL = 110;

type Props = {
  value: string;
  onChangeText: (v: string) => void;
  /** Sends the typed text. */
  onSend: () => void;
  /** A finished recording; the receiver transcribes it and deletes the file. */
  onVoice: (uri: string) => void;
  /** True while a request is in flight: sending and recording are paused, typing is still allowed. */
  busy: boolean;
};

export function Composer({ value, onChangeText, onSend, onVoice, busy }: Props) {
  const finishRef = useRef<() => void>(() => {});
  const { recording, seconds, level, start, stop, cancel } = useVoiceRecorder(() => finishRef.current());
  const secondsRef = useRef(0);
  secondsRef.current = seconds;

  const mic = useMicStart(
    start,
    useCallback(() => {
      haptic('error');
      toast('تعذّر بدء التسجيل، حاول مرة أخرى');
    }, []),
  );

  const finish = useCallback(async () => {
    const long = secondsRef.current >= 1;
    const uri = await stop();
    if (!uri) return;
    if (!long) {
      deleteRecording(uri);
      toast('التسجيل قصير جداً');
      return;
    }
    haptic('medium');
    onVoice(uri);
  }, [stop, onVoice]);
  finishRef.current = finish;

  const discard = useCallback(async () => {
    haptic('light');
    await cancel();
    toast('أُلغي التسجيل');
  }, [cancel]);
  const discardRef = useRef(discard);
  discardRef.current = discard;

  // Swipe the recording bar sideways to cancel.
  const dragX = useSharedValue(0);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderMove: (_e, g) => {
          dragX.value = g.dx;
        },
        onPanResponderRelease: (_e, g) => {
          if (Math.abs(g.dx) > SWIPE_CANCEL) {
            dragX.value = withTiming(0, { duration: 150 });
            discardRef.current();
          } else {
            dragX.value = withSpring(0, { damping: 16, stiffness: 220 });
          }
        },
        onPanResponderTerminate: () => {
          dragX.value = withSpring(0, { damping: 16, stiffness: 220 });
        },
      }),
    [dragX],
  );
  const dragStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dragX.value }],
    opacity: 1 - Math.min(0.7, Math.abs(dragX.value) / (SWIPE_CANCEL * 1.6)),
  }));

  const hasText = value.trim().length > 0;

  const onMic = () => {
    if (busy) return;
    haptic('medium');
    mic.begin();
  };

  if (recording) {
    const left = MAX_RECORD_SECONDS - seconds;
    return (
      <Animated.View style={[styles.bar, styles.recordingBar, dragStyle]} {...pan.panHandlers}>
        <PressableScale onPress={discard} style={styles.cancel} accessibilityRole="button" accessibilityLabel="إلغاء التسجيل">
          <Ionicons name="trash-outline" size={22} color={colors.textMuted} />
          <AppText variant="caption" color={colors.textMuted}>
            إلغاء
          </AppText>
        </PressableScale>

        <View style={styles.recordingInfo}>
          <View style={styles.timerRow}>
            <View style={styles.dot} />
            <AppText variant="h2" weight="bold">
              {formatTimer(seconds)}
            </AppText>
            <AppText variant="caption" color={left <= 10 ? colors.warning : colors.textFaint}>
              / {formatTimer(MAX_RECORD_SECONDS)}
            </AppText>
          </View>
          <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>
            أتكلّم… اضغط الزر للإرسال، أو اسحب للإلغاء
          </AppText>
        </View>

        <View style={styles.micWrap}>
          <PulseRings active level={level} size={MIC} />
          <PressableScale
            onPress={finish}
            scaleTo={0.9}
            style={styles.mic}
            accessibilityRole="button"
            accessibilityLabel="إيقاف التسجيل وإرسال الطلب"
          >
            <Ionicons name="stop" size={26} color={colors.white} />
          </PressableScale>
        </View>
      </Animated.View>
    );
  }

  return (
    <View style={styles.bar}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder="اكتب طلبك أو اضغط الميكروفون"
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.primary}
        cursorColor={colors.primary}
        multiline
        style={styles.input}
      />
      {hasText ? (
        <PressableScale
          onPress={() => {
            if (busy) return;
            haptic('light');
            onSend();
          }}
          disabled={busy}
          scaleTo={0.88}
          style={[styles.send, busy && styles.disabled]}
          accessibilityRole="button"
          accessibilityLabel="إرسال"
        >
          <Ionicons name="send" size={20} color={colors.white} style={I18nManager.isRTL ? styles.flip : undefined} />
        </PressableScale>
      ) : null}
      <View style={styles.micWrap}>
        <PressableScale
          onPress={onMic}
          disabled={busy}
          scaleTo={0.9}
          style={[styles.mic, busy && styles.disabled]}
          accessibilityRole="button"
          accessibilityLabel="تسجيل طلب صوتي"
        >
          <Ionicons name="mic" size={28} color={colors.white} />
        </PressableScale>
      </View>
      <MicPermissionSheet {...mic.sheet} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  recordingBar: { alignItems: 'center', gap: spacing.md },
  input: {
    flex: 1,
    minHeight: MIC,
    maxHeight: 130,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 15,
    textAlign: I18nManager.isRTL ? 'right' : 'left',
    textAlignVertical: 'center',
  },
  send: {
    width: 46,
    height: 46,
    borderRadius: 23,
    marginBottom: (MIC - 46) / 2,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flip: { transform: [{ scaleX: -1 }] },
  micWrap: { width: MIC, height: MIC, alignItems: 'center', justifyContent: 'center' },
  mic: {
    width: MIC,
    height: MIC,
    borderRadius: MIC / 2,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  disabled: { opacity: 0.4 },
  cancel: { alignItems: 'center', justifyContent: 'center', minWidth: 52, minHeight: MIC, gap: 2 },
  recordingInfo: { flex: 1, alignItems: 'center', gap: 2 },
  timerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
});

import { Ionicons } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import type { ChatMessage } from '../../assistant';
import { AppText, Button } from '../../components/ui';
import { colors, radius, spacing } from '../../theme';
import { formatTime, haptic } from '../../utils/format';
import { ActionCardView, confirmCard, isCardReady } from './ActionCardView';

function Dot({ delay }: { delay: number }) {
  const v = useSharedValue(0.3);
  useEffect(() => {
    v.value = withDelay(
      delay,
      withRepeat(withSequence(withTiming(1, { duration: 320 }), withTiming(0.3, { duration: 320 })), -1, false),
    );
    return () => cancelAnimation(v);
  }, [delay, v]);
  const style = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: -3 * (v.value - 0.3) }] }));
  return <Animated.View style={[styles.dot, style]} />;
}

/** "The assistant is thinking" bubble. */
export function TypingBubble() {
  return (
    <View style={[styles.bubble, styles.assistant, styles.typing]} accessibilityLabel="المساعد يكتب">
      <Dot delay={0} />
      <Dot delay={160} />
      <Dot delay={320} />
    </View>
  );
}

/** Placeholder for the user's bubble while the recording is being turned into text. */
export function TranscribingBubble() {
  return (
    <View style={[styles.bubble, styles.user, styles.transcribing]}>
      <ActivityIndicator size="small" color={colors.white} />
      <AppText color={colors.white}>أحوّل صوتك إلى نص…</AppText>
    </View>
  );
}

/** An engine failure: danger colour, with a retry button (and a shortcut to the settings when the key is the cause). */
export function ErrorBubble({
  message,
  onRetry,
  onSettings,
}: {
  message: string;
  onRetry?: () => void;
  onSettings?: () => void;
}) {
  return (
    <View style={[styles.bubble, styles.assistant, styles.error]}>
      <View style={styles.errorHead}>
        <Ionicons name="alert-circle" size={18} color={colors.danger} />
        <AppText color={colors.danger} style={styles.flex}>
          {message}
        </AppText>
      </View>
      {onRetry || onSettings ? (
        <View style={styles.errorActions}>
          {onRetry ? <Button title="أعد المحاولة" icon="refresh" variant="ghost" small onPress={onRetry} /> : null}
          {onSettings ? <Button title="الإعدادات" icon="settings-outline" variant="soft" small onPress={onSettings} /> : null}
        </View>
      ) : null}
    </View>
  );
}

export const MessageBubble = React.memo(function MessageBubble({
  message,
  onReuse,
}: {
  message: ChatMessage;
  /** Long press on one of the user's own messages puts its text back in the composer. */
  onReuse?: (text: string) => void;
}) {
  const isUser = message.role === 'user';
  const cards = message.cards ?? [];
  const readyCount = cards.filter(isCardReady).length;

  const confirmAll = () => {
    let saved = 0;
    let failed = 0;
    // Each card is re-checked right before it runs: an earlier one may have used up the stock.
    for (const card of cards) {
      if (card.status !== 'pending') continue;
      if (!isCardReady(card)) continue;
      if (confirmCard(message.id, card)) saved += 1;
      else failed += 1;
    }
    haptic(failed > 0 || saved === 0 ? 'error' : 'success');
  };

  if (message.error) {
    return (
      <View style={styles.wrap}>
        <ErrorBubble message={message.text} />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {message.text ? (
        <Pressable
          disabled={!isUser || !onReuse}
          onLongPress={() => onReuse?.(message.text)}
          style={[styles.bubble, isUser ? styles.user : styles.assistant]}
        >
          <AppText color={isUser ? colors.white : colors.text} selectable={!isUser}>
            {message.text}
          </AppText>
          <View style={styles.meta}>
            {message.viaVoice ? <Ionicons name="mic" size={11} color={isUser ? colors.white : colors.textFaint} /> : null}
            <AppText variant="caption" color={isUser ? colors.white : colors.textFaint} style={styles.time}>
              {formatTime(message.createdAt)}
            </AppText>
          </View>
        </Pressable>
      ) : null}

      {cards.length > 0 ? (
        <View style={styles.cards}>
          {cards.map((card) => (
            <ActionCardView key={card.id} messageId={message.id} card={card} />
          ))}
          {readyCount >= 2 ? (
            <Button title={`تأكيد الكل (${readyCount})`} icon="checkmark-done" variant="success" onPress={confirmAll} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { gap: spacing.sm, marginBottom: spacing.md },
  bubble: {
    maxWidth: '86%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
  },
  // user at the end side, assistant at the start side (the app is RTL: start = right)
  user: { alignSelf: 'flex-end', backgroundColor: colors.primaryDark, borderBottomEndRadius: radius.sm / 2 },
  assistant: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomStartRadius: radius.sm / 2,
  },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2, opacity: 0.75 },
  time: { fontSize: 10 },
  cards: { gap: spacing.sm },
  typing: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: spacing.md, marginBottom: spacing.md },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.textMuted },
  transcribing: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  error: { width: '86%', backgroundColor: colors.dangerSoft, borderColor: colors.danger, gap: spacing.sm },
  errorHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  errorActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

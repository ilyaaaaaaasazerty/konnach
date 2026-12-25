import { Ionicons } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { AppText, BottomSheet, Button } from '../../components/ui';
import { colors, spacing } from '../../theme';
import type { MicPermission } from './useVoiceRecorder';

/** Explains in Arabic why the microphone is needed, before the system dialog shows up. */
export function MicPermissionSheet({
  visible,
  status,
  onClose,
  onAllow,
}: {
  visible: boolean;
  status: MicPermission;
  onClose: () => void;
  onAllow: () => void;
}) {
  const blocked = status === 'blocked';
  return (
    <BottomSheet visible={visible} onClose={onClose} title="إذن الميكروفون">
      <View style={styles.permission}>
        <View style={styles.permissionIcon}>
          <Ionicons name="mic" size={34} color={colors.primary} />
        </View>
        <AppText weight="bold" center>
          نحتاج إذن الميكروفون
        </AppText>
        <AppText color={colors.textMuted} center>
          لتتمكن من قول طلبك بصوتك بدل كتابته. يُسجَّل صوتك فقط عندما تضغط زر الميكروفون، ويُحذف التسجيل بعد تحويله إلى نص.
        </AppText>
        {blocked ? (
          <>
            <AppText variant="caption" color={colors.warning} center>
              الإذن مرفوض. فعّل إذن الميكروفون من إعدادات الهاتف ثم أعد المحاولة.
            </AppText>
            <Button
              title="فتح إعدادات الهاتف"
              icon="settings-outline"
              variant="soft"
              onPress={() => {
                Linking.openSettings().catch(() => {});
                onClose();
              }}
              style={styles.stretch}
            />
          </>
        ) : (
          <Button title="السماح باستخدام الميكروفون" icon="mic" onPress={onAllow} style={styles.stretch} />
        )}
      </View>
    </BottomSheet>
  );
}

/** Rings that pulse behind the mic button while recording; the inner ring follows the voice level (0..1). */
export function PulseRings({ active, level, size }: { active: boolean; level: number; size: number }) {
  const pulse = useSharedValue(0);
  const loud = useSharedValue(0);

  useEffect(() => {
    if (active) {
      pulse.value = 0;
      pulse.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) }), -1, false);
    } else {
      cancelAnimation(pulse);
      pulse.value = 0;
    }
    return () => cancelAnimation(pulse);
  }, [active, pulse]);

  useEffect(() => {
    loud.value = withTiming(active ? level : 0, { duration: 110 });
  }, [active, level, loud]);

  const outer = useAnimatedStyle(() => ({
    opacity: 0.35 * (1 - pulse.value),
    transform: [{ scale: 1 + 0.75 * pulse.value }],
  }));
  const inner = useAnimatedStyle(() => ({
    opacity: 0.22 + 0.3 * loud.value,
    transform: [{ scale: 1.08 + 0.5 * loud.value }],
  }));

  if (!active) return null;
  const ring = { width: size, height: size, borderRadius: size / 2 };
  return (
    <>
      <Animated.View pointerEvents="none" style={[styles.ring, ring, outer]} />
      <Animated.View pointerEvents="none" style={[styles.ring, ring, inner]} />
    </>
  );
}

const styles = StyleSheet.create({
  permission: { alignItems: 'center', gap: spacing.md, paddingBottom: spacing.sm },
  permissionIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stretch: { alignSelf: 'stretch' },
  ring: { position: 'absolute', backgroundColor: colors.primary },
});

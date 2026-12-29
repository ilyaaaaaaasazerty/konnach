import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useAudioPlayer } from 'expo-audio';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, StatusBar, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, IconButton, safeBottomInset } from './ui';
import { colors, radius, spacing } from '../theme';
import { haptic } from '../utils/format';

type Props = {
  visible: boolean;
  onClose: () => void;
  onScanned: (code: string) => boolean | void;
  /** false: closes itself after the first code. true: stays open, ignores the same code within 1500 ms. */
  continuous?: boolean;
  title?: string;
  /** Rendered at the bottom over the camera. */
  footer?: React.ReactNode;
};

const TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39'] as const;

export function BarcodeScannerModal({ visible, onClose, onScanned, continuous = false, title, footer }: Props) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [armed, setArmed] = useState(false);
  const armedRef = useRef(false);
  const player = useAudioPlayer(require('../../assets/scan-beep.wav'));
  const [feedback, setFeedback] = useState<{ code: string; accepted: boolean; key: number } | null>(null);
  const candidate = useRef<{ code: string; count: number; at: number } | null>(null);
  const done = useRef(false);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (visible) {
      candidate.current = null;
      done.current = false;
      armedRef.current = false;
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
      feedbackTimer.current = setTimeout(() => setFeedback(null), 0);
    } else {
      candidate.current = null;
      armedRef.current = false;
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    }
  }, [visible]);

  useEffect(() => () => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
  }, []);

  const close = useCallback(() => {
    armedRef.current = false;
    setArmed(false);
    setTorch(false);
    onClose();
  }, [onClose]);

  const handle = useCallback(
    (res: BarcodeScanningResult) => {
      const code = (res.data ?? '').trim();
      if (!code || done.current || !armedRef.current) return;
      const now = Date.now();
      const current = candidate.current;
      candidate.current = current && current.code === code && now - current.at <= 900
        ? { code, count: current.count + 1, at: now }
        : { code, count: 1, at: now };
      if (candidate.current.count < 2) return;
      armedRef.current = false;
      setArmed(false);
      done.current = !continuous;
      const accepted = onScanned(code) !== false;
      if (accepted) {
        haptic('success');
        try { player.seekTo(0); player.play(); } catch { /* sound is optional */ }
      }
      candidate.current = null;
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
      setFeedback({ code, accepted, key: now });
      feedbackTimer.current = setTimeout(() => setFeedback(null), 1500);
      if (!continuous) close();
    },
    [continuous, close, onScanned, player],
  );

  const granted = permission?.granted;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close} statusBarTranslucent>
      <View style={styles.root}>
        <StatusBar barStyle="light-content" />
        {visible && granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: [...TYPES] }}
            onBarcodeScanned={armed ? handle : undefined}
          />
        ) : null}

        {feedback && continuous ? (
          <Animated.View key={feedback.key} entering={FadeIn.duration(120)} exiting={FadeOut.duration(180)} pointerEvents="none" style={styles.feedbackWrap}>
            <Animated.View entering={ZoomIn.springify().damping(14)} style={[styles.feedback, feedback.accepted ? styles.feedbackSuccess : styles.feedbackMiss]}>
              <Ionicons name={feedback.accepted ? 'checkmark-circle' : 'alert-circle'} size={38} color={colors.white} />
              <View style={styles.feedbackCopy}>
                <AppText variant="title" weight="bold" color={colors.white}>
                  {feedback.accepted ? 'تمت الإضافة إلى الفاتورة' : 'لم تتم الإضافة'}
                </AppText>
                <AppText variant="caption" color={colors.white} numberOfLines={1}>{feedback.code}</AppText>
              </View>
            </Animated.View>
          </Animated.View>
        ) : null}

        {!granted && (
          <View style={styles.permission}>
            <Ionicons name="camera-outline" size={56} color={colors.textMuted} />
            <AppText variant="title" weight="bold" center>
              نحتاج إذن الكاميرا
            </AppText>
            <AppText color={colors.textMuted} center>
              لقراءة الباركود يجب السماح للتطبيق باستخدام الكاميرا.
            </AppText>
            {permission && !permission.canAskAgain ? (
              <AppText variant="caption" color={colors.warning} center>
                فعّل إذن الكاميرا من إعدادات الهاتف ثم أعد المحاولة.
              </AppText>
            ) : (
              <Button title="السماح باستخدام الكاميرا" icon="camera" onPress={() => requestPermission()} />
            )}
          </View>
        )}

        <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
          <IconButton icon="close" onPress={close} color={colors.white} />
          <AppText weight="bold" color={colors.white} style={styles.title} numberOfLines={1}>
            {title ?? 'امسح الباركود'}
          </AppText>
          <IconButton
            icon={torch ? 'flash' : 'flash-off'}
            onPress={() => setTorch((t) => !t)}
            color={torch ? colors.warning : colors.white}
          />
        </View>

        {granted && (
          <View style={styles.frameWrap} pointerEvents="none">
            <View style={styles.frame} />
            <AppText variant="caption" color={colors.white} center style={styles.hint}>
              وجّه الكاميرا نحو الباركود
            </AppText>
          </View>
        )}

        {footer ? (
          <View style={[styles.footer, { paddingBottom: safeBottomInset(insets.bottom) + spacing.md }]}>{footer}</View>
        ) : null}
        {granted ? (
          <View style={[styles.scanButton, { bottom: footer ? 112 + safeBottomInset(insets.bottom) : 28 + safeBottomInset(insets.bottom) }]}>
            <Button title={armed ? 'وجّه الكاميرا نحو الباركود' : 'امسح قطعة واحدة'} icon="scan" disabled={armed} onPress={() => { candidate.current = null; armedRef.current = true; setArmed(true); }} />
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.black },
  scanButton: { position: 'absolute', start: spacing.lg, end: spacing.lg },
  top: {
    position: 'absolute',
    top: 0,
    start: 0,
    end: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.45)',
    gap: spacing.sm,
  },
  title: { flex: 1, textAlign: 'center' },
  frameWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  frame: {
    width: 292,
    height: 196,
    borderRadius: radius.lg,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(225,29,46,0.08)',
  },
  feedbackWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  feedback: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginHorizontal: spacing.xl, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: 'rgba(255,255,255,0.26)', elevation: 12 },
  feedbackSuccess: { backgroundColor: '#16834A' },
  feedbackMiss: { backgroundColor: '#A23A26' },
  feedbackCopy: { flex: 1, gap: 2 },
  hint: { backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: spacing.md, paddingVertical: 4, borderRadius: radius.pill },
  permission: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.md,
    backgroundColor: colors.bg,
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    start: 0,
    end: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
});

import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, StatusBar, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, IconButton } from './ui';
import { colors, radius, spacing } from '../theme';
import { haptic } from '../utils/format';

type Props = {
  visible: boolean;
  onClose: () => void;
  onScanned: (code: string) => void;
  /** false: closes itself after the first code. true: stays open, ignores the same code within 1500 ms. */
  continuous?: boolean;
  title?: string;
  /** Rendered at the bottom over the camera. */
  footer?: React.ReactNode;
};

const TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'] as const;

export function BarcodeScannerModal({ visible, onClose, onScanned, continuous = false, title, footer }: Props) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const last = useRef<{ code: string; at: number } | null>(null);
  const done = useRef(false);

  useEffect(() => {
    if (visible) {
      last.current = null;
      done.current = false;
    } else {
      setTorch(false);
    }
  }, [visible]);

  const handle = useCallback(
    (res: BarcodeScanningResult) => {
      const code = (res.data ?? '').trim();
      if (!code || done.current) return;
      const now = Date.now();
      if (continuous) {
        if (last.current && last.current.code === code && now - last.current.at < 1500) return;
        last.current = { code, at: now };
      } else {
        done.current = true;
      }
      haptic('success');
      onScanned(code);
      if (!continuous) onClose();
    },
    [continuous, onClose, onScanned],
  );

  const granted = permission?.granted;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <StatusBar barStyle="light-content" />
        {visible && granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: [...TYPES] }}
            onBarcodeScanned={handle}
          />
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
          <IconButton icon="close" onPress={onClose} color={colors.white} />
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
          <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>{footer}</View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.black },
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
    width: 260,
    height: 170,
    borderRadius: radius.lg,
    borderWidth: 3,
    borderColor: colors.primary,
  },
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

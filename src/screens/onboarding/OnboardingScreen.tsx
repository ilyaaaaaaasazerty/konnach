import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  FadeInDown,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { AppText, Button, Input, Screen } from '../../components/ui';
import { useSettingsStore } from '../../store/settings';
import { colors, radius, spacing } from '../../theme';
import { isValidActivationCode } from '../../utils/activationCode';
import { haptic } from '../../utils/format';

export default function OnboardingScreen() {
  const update = useSettingsStore((s) => s.update);
  const [businessName, setBusinessName] = useState('');
  const [phone, setPhone] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [error, setError] = useState('');
  const [codeError, setCodeError] = useState('');

  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(withTiming(1.06, { duration: 1100 }), withTiming(1, { duration: 1100 })),
      -1
    );
  }, [pulse]);
  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  const start = () => {
    const name = businessName.trim();
    if (!name) {
      setError('اكتب اسم نشاطك التجاري للمتابعة');
      haptic('error');
      return;
    }
    if (!isValidActivationCode(activationCode)) {
      setCodeError('رمز التفعيل غير صحيح');
      haptic('error');
      return;
    }
    haptic('success');
    update({ businessName: name, phone: phone.trim(), onboarded: true });
  };

  return (
    <Screen scroll padded>
      <KeyboardAvoidingView behavior="padding" style={styles.root}>
        <Animated.View entering={ZoomIn.duration(500)} style={styles.logoWrap}>
          <Animated.View style={[styles.halo, pulseStyle]} />
          <View style={styles.logo}>
            <Ionicons name="book" size={44} color={colors.white} />
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(150).duration(450)}>
          <AppText variant="h1" center>
            مرحباً بك في دفتري
          </AppText>
          <AppText color={colors.textMuted} center style={styles.subtitle}>
            دفترك الرقمي للديون والصندوق والمخزون. يعمل بدون إنترنت وبدون حساب.
          </AppText>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(300).duration(450)} style={styles.form}>
          <Input
            label="اسم النشاط التجاري"
            placeholder="مثال: بقالة الأمل"
            value={businessName}
            onChangeText={(v) => {
              setBusinessName(v);
              if (error) setError('');
            }}
            error={error || undefined}
            returnKeyType="next"
          />
          <Input
            label="رقم الهاتف (اختياري)"
            placeholder="0550 00 00 00"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            returnKeyType="next"
          />
          <Input
            label="رمز التفعيل"
            placeholder="XXXX-XXXX-XXXX"
            value={activationCode}
            onChangeText={(v) => {
              setActivationCode(v);
              if (codeError) setCodeError('');
            }}
            error={codeError || undefined}
            autoCapitalize="characters"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={start}
          />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(450).duration(450)}>
          <Button title="ابدأ الآن" icon="arrow-back" onPress={start} />
          <AppText variant="caption" color={colors.textFaint} center style={styles.note}>
            بياناتك تبقى محفوظة على هاتفك فقط
          </AppText>
        </Animated.View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, justifyContent: 'center', paddingVertical: spacing.xxl },
  logoWrap: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xl },
  halo: {
    position: 'absolute',
    width: 132,
    height: 132,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  logo: {
    width: 96,
    height: 96,
    borderRadius: radius.xl,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    margin: spacing.lg,
  },
  subtitle: { marginTop: spacing.sm, marginHorizontal: spacing.lg },
  form: { marginTop: spacing.xxl, marginBottom: spacing.xl, gap: spacing.md },
  note: { marginTop: spacing.md },
});

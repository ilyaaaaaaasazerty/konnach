import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useSettingsStore } from '../store/settings';
import { colors, fonts } from '../theme';
import { formatMoney, haptic } from '../utils/format';

type FlowType = 'in' | 'out';
type Flow = { key: number; type: FlowType; amount: number };

const DURATION = 1200;
const WALLET = 104;

/* ---------- imperative bridge ---------- */

let emit: ((f: Flow) => void) | null = null;
let counter = 0;

/** Plays the money animation. Does nothing when the host is not mounted. */
export function playCashFlow(type: 'in' | 'out', amount: number): void {
  if (!emit) return;
  counter += 1;
  emit({ key: counter, type, amount: Math.abs(Number(amount) || 0) });
}

/** Mounted once at the app root, above the navigator. Never intercepts touches. */
export function CashFlowHost(): React.JSX.Element {
  const [flow, setFlow] = useState<Flow | null>(null);

  useEffect(() => {
    const handler = (f: Flow) => setFlow(f);
    emit = handler;
    return () => {
      if (emit === handler) emit = null;
    };
  }, []);

  // A new call replaces `flow`, which re-runs this effect (clearing the old timer)
  // and remounts <Burst> through its key, so rapid calls simply restart cleanly.
  useEffect(() => {
    if (!flow) return;
    const id = setTimeout(() => setFlow(null), DURATION + 150);
    return () => clearTimeout(id);
  }, [flow]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {flow ? <Burst key={flow.key} type={flow.type} amount={flow.amount} /> : null}
    </View>
  );
}

/* ---------- pieces ---------- */

// Flying pieces: x spread (fraction of screen width), delay (fraction of timeline), size, kind.
const PIECES: { x: number; d: number; s: number; note?: boolean; r: number }[] = [
  { x: -0.3, d: 0.0, s: 34, r: -200 },
  { x: 0.24, d: 0.05, s: 28, r: 160 },
  { x: -0.08, d: 0.09, s: 44, note: true, r: -35 },
  { x: 0.36, d: 0.13, s: 30, r: 240 },
  { x: -0.2, d: 0.17, s: 26, r: -140 },
  { x: 0.1, d: 0.21, s: 36, r: 190 },
  { x: -0.38, d: 0.25, s: 40, note: true, r: 40 },
  { x: 0.02, d: 0.29, s: 30, r: -220 },
];
const FLY = 0.42; // fraction of the timeline one piece spends flying

function CoinShape({ size, tint }: { size: number; tint: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Circle cx={20} cy={20} r={19} fill="#B7791F" />
      <Circle cx={20} cy={18.5} r={18} fill="#FBBF24" />
      <Circle cx={20} cy={18.5} r={13} fill="none" stroke="#B7791F" strokeWidth={2} />
      <Rect x={18.4} y={11} width={3.2} height={15} rx={1.6} fill="#B7791F" />
      <Path d="M11 12a12 12 0 0110-5" stroke="#FFF3C4" strokeWidth={2.2} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

function NoteShape({ size, tint }: { size: number; tint: string }) {
  return (
    <Svg width={size * 1.6} height={size} viewBox="0 0 64 40">
      <Rect x={1} y={3} width={62} height={34} rx={6} fill={tint} />
      <Rect x={5} y={7} width={54} height={26} rx={3} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth={1.5} />
      <Circle cx={32} cy={20} r={8} fill="rgba(255,255,255,0.85)" />
      <Circle cx={12} cy={20} r={2.5} fill="rgba(255,255,255,0.6)" />
      <Circle cx={52} cy={20} r={2.5} fill="rgba(255,255,255,0.6)" />
    </Svg>
  );
}

function Piece({
  t,
  type,
  index,
  width,
  height,
  tint,
}: {
  t: SharedValue<number>;
  type: FlowType;
  index: number;
  width: number;
  height: number;
  tint: string;
}) {
  const p = PIECES[index];
  const farX = p.x * width;
  const farY = -(height / 2 + 80);
  const isIn = type === 'in';

  const style = useAnimatedStyle(() => {
    // out-flow starts a touch later so the wallet is visible first
    const start = isIn ? p.d : 0.12 + p.d;
    const raw = interpolate(t.value, [start, start + FLY], [0, 1], Extrapolation.CLAMP);
    // gravity feel: accelerate towards the wallet (in) / launch fast then ease (out)
    const k = isIn ? raw * raw : 1 - (1 - raw) * (1 - raw);
    const fromWallet = isIn ? 1 - k : k; // 0 = at wallet, 1 = off-screen
    const visible = raw > 0 && raw < 1;
    return {
      opacity: visible ? interpolate(raw, [0, 0.12, 0.88, 1], [0, 1, 1, 0]) : 0,
      transform: [
        { translateX: farX * fromWallet },
        { translateY: farY * fromWallet - 6 },
        { rotate: `${p.r * fromWallet}deg` },
        { scale: interpolate(fromWallet, [0, 0.25, 1], [0.45, 1, 1.1]) },
      ],
    };
  });

  return (
    <Animated.View style={[styles.piece, style]}>
      {p.note ? <NoteShape size={p.s} tint={tint} /> : <CoinShape size={p.s} tint={tint} />}
    </Animated.View>
  );
}

function Burst({ type, amount }: { type: FlowType; amount: number }) {
  const { width, height } = useWindowDimensions();
  const currency = useSettingsStore((s) => s.currency);
  const isIn = type === 'in';
  const tint = isIn ? colors.success : colors.danger;

  const t = useSharedValue(0); // master timeline 0..1, UI thread
  const pop = useSharedValue(0); // spring for the amount label

  useEffect(() => {
    t.value = withTiming(1, { duration: DURATION, easing: Easing.linear });
    pop.value = withDelay(
      isIn ? 480 : 60,
      withSpring(1, isIn ? { damping: 9, stiffness: 190, mass: 0.8 } : { damping: 14, stiffness: 220 }),
    );
    haptic(isIn ? 'light' : 'medium');
    // second tap when the coins land in the wallet
    const id = isIn ? setTimeout(() => haptic('success'), 560) : undefined;
    return () => {
      if (id) clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const backdrop = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.12, 0.8, 1], [0, 1, 1, 0]),
  }));

  const wallet = useAnimatedStyle(() => {
    const v = t.value;
    const scale = isIn
      ? // appear, then bounce as the coins drop in
        interpolate(v, [0, 0.1, 0.42, 0.52, 0.62, 0.72, 0.8, 0.9, 1], [0.3, 1, 1, 1.24, 0.92, 1.1, 1, 1, 0.7])
      : // appear, recoil while coins are thrown out, then shrink away
        interpolate(v, [0, 0.1, 0.16, 0.26, 0.4, 0.8, 1], [0.3, 1.08, 0.9, 1.05, 1, 0.96, 0.6]);
    return {
      opacity: interpolate(v, [0, 0.08, 0.86, 1], [0, 1, 1, 0]),
      transform: [{ scale }],
    };
  });

  const glow = useAnimatedStyle(() => {
    const v = t.value;
    return isIn
      ? {
          opacity: interpolate(v, [0.42, 0.52, 0.72, 0.95], [0, 0.55, 0.3, 0], Extrapolation.CLAMP),
          transform: [{ scale: interpolate(v, [0.42, 0.95], [0.7, 2.5], Extrapolation.CLAMP) }],
        }
      : {
          opacity: interpolate(v, [0.05, 0.15, 0.5], [0, 0.4, 0], Extrapolation.CLAMP),
          transform: [{ scale: interpolate(v, [0.05, 0.5], [0.8, 1.8], Extrapolation.CLAMP) }],
        };
  });

  const label = useAnimatedStyle(() => {
    const v = t.value;
    if (isIn) {
      return {
        opacity: interpolate(v, [0.38, 0.46, 0.88, 1], [0, 1, 1, 0], Extrapolation.CLAMP),
        transform: [{ translateX: 0 }, { translateY: -6 * pop.value }, { scale: 0.4 + 0.6 * pop.value }],
      };
    }
    // out: small decaying shake, then drift up and fade
    const shake = Math.sin(v * 46) * 7 * interpolate(v, [0.08, 0.5], [1, 0], Extrapolation.CLAMP);
    return {
      opacity: interpolate(v, [0, 0.08, 0.55, 0.95], [0, 1, 1, 0], Extrapolation.CLAMP),
      transform: [
        { translateX: shake },
        { translateY: interpolate(v, [0.5, 1], [0, -34], Extrapolation.CLAMP) },
        { scale: 0.7 + 0.3 * pop.value },
      ],
    };
  });

  return (
    <View style={styles.fill}>
      <Animated.View style={[styles.backdrop, backdrop]} />
      <View style={styles.center}>
        <Animated.View style={[styles.glow, { backgroundColor: tint }, glow]} />
        <Animated.View
          style={[
            styles.wallet,
            { borderColor: tint, backgroundColor: colors.surface, shadowColor: tint },
            wallet,
          ]}
        >
          <View style={[styles.walletInner, { backgroundColor: isIn ? colors.successSoft : colors.dangerSoft }]}>
            <Ionicons name="wallet" size={46} color={tint} />
          </View>
        </Animated.View>

        {PIECES.map((_, i) => (
          <Piece key={i} t={t} type={type} index={i} width={width} height={height} tint={tint} />
        ))}

        <Animated.View style={[styles.label, label]}>
          <Animated.Text style={[styles.amount, { color: tint }]} numberOfLines={1}>
            {'‎' + (isIn ? '+' : '-') + formatMoney(amount, false)}
          </Animated.Text>
          <Animated.Text style={[styles.currency, { color: tint }]}>{currency}</Animated.Text>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 },
  backdrop: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  glow: {
    position: 'absolute',
    width: WALLET * 1.3,
    height: WALLET * 1.3,
    borderRadius: WALLET,
  },
  wallet: {
    width: WALLET,
    height: WALLET,
    borderRadius: WALLET / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 12,
  },
  walletInner: {
    width: WALLET - 18,
    height: WALLET - 18,
    borderRadius: WALLET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  piece: { position: 'absolute' },
  label: {
    position: 'absolute',
    top: '50%',
    marginTop: WALLET / 2 + 22,
    flexDirection: 'row',
    alignItems: 'baseline',
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  amount: { fontFamily: fonts.bold, fontSize: 30 },
  currency: { fontFamily: fonts.semibold, fontSize: 16, marginStart: 6 },
});

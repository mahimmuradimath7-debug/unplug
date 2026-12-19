import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleProp, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { useSegments } from 'expo-router';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import Svg, { Defs, LinearGradient as SG, Path, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, shadow, space, type, useTheme } from './theme';

export function Screen({ children, scroll = false }: { children: React.ReactNode; scroll?: boolean }) {
  const { c } = useTheme();
  const i = useSafeAreaInsets();
  const segments = useSegments();
  // On web, NativeTabs renders a fixed pill bar at top (24px..64px).
  const webTabOffset = Platform.OS === 'web' && segments[0] === '(tabs)' ? 64 : 0;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: i.top + space.md + webTabOffset, paddingHorizontal: space.xl }}>
      {children}
    </View>
  );
}

export function Card({ children, style, glass }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; glass?: boolean }) {
  const { c, isDark } = useTheme();
  const base = { borderRadius: radius.lg, padding: space.lg, overflow: 'hidden' as const };
  if (glass && Platform.OS === 'ios') {
    if (isLiquidGlassAvailable()) return <GlassView style={[base, style]}>{children}</GlassView>;
    return <BlurView intensity={40} tint={isDark ? 'dark' : 'light'} style={[base, style]}>{children}</BlurView>;
  }
  return <View style={[base, { backgroundColor: c.card }, shadow, style]}>{children}</View>;
}

export const haptic = {
  light: () => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  },
  medium: () => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  },
  select: () => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
  },
  success: () => {
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  },
  warning: () => {
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  },
  error: () => {
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  },
};

export function PressableScale({ children, onPress, style, label, disabled }: { children: React.ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; label?: string; disabled?: boolean }) {
  const s = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} hitSlop={8}
      onPressIn={() => { s.set(withSpring(0.96, { damping: 15, stiffness: 300 })); }}
      onPressOut={() => { s.set(withSpring(1, { damping: 12, stiffness: 250 })); }}
      onPress={() => { haptic.light(); onPress?.(); }}>
      <Animated.View style={[a, style]}>{children}</Animated.View>
    </Pressable>
  );
}

export function Button({ title, onPress, loading, tone = 'primary' }: { title: string; onPress: () => void; loading?: boolean; tone?: 'primary' | 'danger' | 'ghost' }) {
  const { c } = useTheme();
  const colors: [string, string] = tone === 'danger' ? [c.bad, c.bad] : tone === 'ghost' ? [c.card, c.card] : [c.primary, c.accent];
  return (
    <PressableScale onPress={onPress} label={title} disabled={loading}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ minHeight: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', opacity: loading ? 0.6 : 1 }}>
        <Text style={{ color: tone === 'ghost' ? c.text : '#fff', fontSize: 17, fontWeight: '700' }}>{loading ? 'Please wait…' : title}</Text>
      </LinearGradient>
    </PressableScale>
  );
}

export function Skeleton({ h = 80 }: { h?: number }) {
  const { c } = useTheme();
  const o = useSharedValue(0.4);
  useEffect(() => { o.set(withRepeat(withSequence(withTiming(1, { duration: 700 }), withTiming(0.4, { duration: 700 })), -1)); }, [o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ height: h, borderRadius: radius.md, backgroundColor: c.line, marginBottom: space.md }, a]} />;
}

export function Empty({ title, hint }: { title: string; hint: string }) {
  const { c } = useTheme();
  return <View style={{ alignItems: 'center', padding: space.xxl }}><Text style={[type.h2, { color: c.text }]}>{title}</Text><Text style={{ color: c.muted, marginTop: 6, textAlign: 'center' }}>{hint}</Text></View>;
}

export function FloatingInput({ label, error, ...p }: TextInputProps & { label: string; error?: string }) {
  const { c } = useTheme();
  const [focus, setFocus] = useState(false);
  const up = !!p.value || focus;
  const t = useSharedValue(up ? 1 : 0);
  useEffect(() => { t.set(withTiming(up ? 1 : 0, { duration: 160 })); }, [up, t]);
  const l = useAnimatedStyle(() => ({ transform: [{ translateY: -t.value * 11 }, { scale: 1 - t.value * 0.18 }, { translateX: -t.value * 6 }] }));
  return (
    <View style={{ marginBottom: space.md }}>
      <View style={{ backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1.5, borderColor: error ? c.bad : focus ? c.primary : c.line, minHeight: 60, justifyContent: 'center', paddingHorizontal: space.lg }}>
        <Animated.Text pointerEvents="none" style={[{ position: 'absolute', left: space.lg, color: c.muted, fontSize: 16 }, l]}>{label}</Animated.Text>
        <TextInput {...p} accessibilityLabel={label} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} placeholderTextColor={c.muted} style={{ color: c.text, fontSize: 16, paddingTop: 18, minHeight: 44 }} />
      </View>
      {!!error && <Text style={{ color: c.bad, fontSize: 13, marginTop: 4, marginLeft: 4 }}>{error}</Text>}
    </View>
  );
}

export function Logo({ size = 96 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96" accessibilityLabel="Unplug logo">
      <Defs><SG id="lg" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#6C63FF" /><Stop offset="1" stopColor="#19D3B0" /></SG></Defs>
      <Rect width="96" height="96" rx="22" fill="url(#lg)" />
      <Path d="M32.4 32.4 A22 22 0 1 0 63.6 32.4" stroke="#fff" strokeWidth="7" strokeLinecap="round" fill="none" />
      <Path d="M48 22 L48 46" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
    </Svg>
  );
}

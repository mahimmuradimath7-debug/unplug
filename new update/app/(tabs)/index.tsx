import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, ZoomIn, SharedValue, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient as SG, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Active, activeStore, api, flushQueue, queueFinish } from '../../src/api';
import { useAuth } from '../../src/auth';
import { Button, Card, PressableScale, Screen } from '../../src/ui';
import { radius, space, type, useTheme } from '../../src/theme';

const AC = Animated.createAnimatedComponent(Circle);
const DURATIONS = [15, 30, 60, 90];
const GRACE_MS = 5000;
const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

function Ring({ size, progress, children }: { size: number; progress: SharedValue<number>; children: React.ReactNode }) {
  const { c } = useTheme();
  const r = (size - 24) / 2, circ = 2 * Math.PI * r;
  const props = useAnimatedProps(() => ({ strokeDashoffset: circ * progress.value }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs><SG id="ring" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={c.primary} /><Stop offset="1" stopColor={c.accent} /></SG></Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.line} strokeWidth={14} fill="none" />
        <AC cx={size / 2} cy={size / 2} r={r} stroke="url(#ring)" strokeWidth={14} strokeLinecap="round" fill="none" strokeDasharray={circ} animatedProps={props} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      {children}
    </View>
  );
}

// Only this small component re-renders every tick, not the whole screen.
function Countdown({ endsAt, onDone }: { endsAt: number; onDone: () => void }) {
  const { c } = useTheme();
  const left = () => Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
  const [s, setS] = useState(left());
  useEffect(() => {
    const t = setInterval(() => { const l = left(); setS(l); if (l === 0) { clearInterval(t); onDone(); } }, 500);
    return () => clearInterval(t);
  }, [endsAt]);
  return <Text style={[type.timer, { color: c.text }]} accessibilityLabel={`${Math.floor(s / 60)} minutes ${s % 60} seconds left`}>{fmt(s)}</Text>;
}

export default function Home() {
  const { c } = useTheme();
  const { user, setUser } = useAuth();
  const [minutes, setMinutes] = useState(30);
  const [beast, setBeast] = useState(false);
  const [intention, setIntention] = useState(user?.intention ?? '');
  const [active, setActive] = useState<Active | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const progress = useSharedValue(0);
  const ref = useRef<Active | null>(null);
  const graceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const finish = useCallback(async (completed: boolean, why?: string) => {
    const a = ref.current;
    if (!a) return;
    ref.current = null; setActive(null);
    await activeStore.clear(); deactivateKeepAwake();
    Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
    let text = completed ? '' : why ?? 'No coins this time.';
    let ok = completed;
    try {
      const r = await api(`/api/sessions/${a.id}/finish`, 'POST', { completed });
      setUser(r.user);
      ok = r.session.status === 'completed';
      text = ok ? `You earned ${r.session.coins} coins.` : text;
    } catch (e: any) {
      if (e.status === 0) { await queueFinish(a.id, completed); text = (completed ? 'Saved offline. ' : '') + 'It will sync when you are back online.'; }
      else { ok = false; text = e.message; }
    }
    Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    setResult({ ok, text });
  }, [setUser]);

  const run = useCallback((a: Active) => {
    ref.current = a; setActive(a);
    const total = a.minutes * 60000, elapsed = Date.now() - a.startedLocal;
    progress.value = Math.min(1, elapsed / total);
    progress.value = withTiming(1, { duration: Math.max(0, a.endsAt - Date.now()), easing: Easing.linear });
    activateKeepAwakeAsync();
  }, [progress]);

  useEffect(() => {
    flushQueue().catch(() => {});
    activeStore.load().then((a) => { if (!a) return; if (a.endsAt <= Date.now()) { ref.current = a; finish(true); } else run(a); });
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (!ref.current?.beast) return;
      if (st === 'active') { if (graceTimer.current) clearTimeout(graceTimer.current); graceTimer.current = null; return; }
      if (!graceTimer.current) graceTimer.current = setTimeout(() => { graceTimer.current = null; finish(false, 'Beast mode: you left the app.'); }, GRACE_MS);
    });
    return () => sub.remove();
  }, [finish]);

  const start = async () => {
    setBusy(true); setResult(null);
    try {
      if (intention !== user?.intention) setUser(await api('/api/me', 'PUT', { intention }));
      const s = await api('/api/sessions/start', 'POST', { minutes, mode: beast ? 'beast' : 'normal' });
      const now = Date.now();
      const a: Active = { id: s.id, minutes, beast, startedLocal: now, endsAt: now + minutes * 60000 };
      await activeStore.save(a);
      try {
        await Notifications.requestPermissionsAsync();
        await Notifications.scheduleNotificationAsync({ content: { title: 'Session complete', body: 'Nice focus! Open Unplug to collect your coins.' }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: minutes * 60 } });
      } catch {}
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      run(a);
    } catch (e: any) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };

  if (active) {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: c.muted, fontWeight: '700', letterSpacing: 1.2, marginBottom: 24 }}>{active.beast ? 'BEAST MODE' : 'FOCUS SESSION'}</Text>
          <Ring size={300} progress={progress}><Countdown endsAt={active.endsAt} onDone={() => finish(true)} /></Ring>
          {!!intention && <Text style={{ color: c.accent, fontSize: 17, marginTop: 28, fontStyle: 'italic', textAlign: 'center' }}>“{intention}”</Text>}
          <Text style={{ color: c.muted, marginTop: 12, textAlign: 'center' }}>Stay off: {user?.blocklist.join(', ')}</Text>
          <View style={{ marginTop: 40, width: '60%' }}><Button title="Give up" tone="danger" onPress={() => finish(false, 'You gave up early.')} /></View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 120 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[type.title, { color: c.text }]}>Focus</Text>
          <View style={{ flexDirection: 'row', gap: 14 }} accessibilityLabel={`Streak ${user?.streak}, coins ${user?.coins}, level ${user?.level}`}>
            <Text style={{ color: c.accent, fontWeight: '700' }}><Ionicons name="flame" size={16} /> {user?.streak}</Text>
            <Text style={{ color: c.accent, fontWeight: '700' }}><Ionicons name="logo-bitcoin" size={16} /> {user?.coins}</Text>
            <Text style={{ color: c.primary, fontWeight: '700' }}>Lv {user?.level}</Text>
          </View>
        </View>
        {result && (
          <Animated.View entering={ZoomIn.springify()} style={{ marginTop: space.lg }}>
            <Card glass><View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Ionicons name={result.ok ? 'checkmark-circle' : 'close-circle'} size={36} color={result.ok ? c.good : c.bad} />
              <View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '700', fontSize: 17 }}>{result.ok ? 'Great focus!' : 'Session ended'}</Text><Text style={{ color: c.muted }}>{result.text}</Text></View>
            </View></Card>
          </Animated.View>
        )}
        <Animated.View entering={FadeInDown.delay(60).springify()}>
          <Text style={[type.label, { color: c.muted, marginTop: space.xl, marginBottom: space.sm }]}>INTENTION</Text>
          <TextInput value={intention} onChangeText={setIntention} placeholder="What will you focus on?" placeholderTextColor={c.muted} accessibilityLabel="Intention"
            style={{ backgroundColor: c.card, color: c.text, padding: space.lg, minHeight: 56, borderRadius: radius.md, fontSize: 16 }} />
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(120).springify()}>
          <Text style={[type.label, { color: c.muted, marginTop: space.xl, marginBottom: space.sm }]}>DURATION</Text>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {DURATIONS.map((d) => (
              <View key={d} style={{ flex: 1 }}>
                <PressableScale label={`${d} minutes`} onPress={() => setMinutes(d)} style={{ minHeight: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: minutes === d ? c.primary : c.card }}>
                  <Text style={{ color: minutes === d ? '#fff' : c.text, fontWeight: '700', fontSize: 17 }}>{d}m</Text>
                </PressableScale>
              </View>
            ))}
          </View>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(180).springify()} style={{ marginTop: space.xl }}>
          <Card><View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 17 }}>Beast mode</Text>
              <Text style={{ color: c.muted, marginTop: 2 }}>2× coins. Leaving the app for over 5 seconds fails the session.</Text>
            </View>
            <Switch value={beast} onValueChange={(v) => { Haptics.selectionAsync(); setBeast(v); }} trackColor={{ true: c.primary }} accessibilityLabel="Beast mode" />
          </View></Card>
        </Animated.View>
        <Animated.View entering={FadeIn.delay(260)} style={{ marginTop: space.xl }}><Button title="Start focus" onPress={start} loading={busy} /></Animated.View>
      </ScrollView>
    </Screen>
  );
}

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  SharedValue,
  ZoomIn,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient as SG, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Active, activeStore, api, flushQueue, queueFinish } from '../../src/api';
import { useAuth } from '../../src/auth';
import {
  getInstalledApps,
  getPermissionStatus,
  getTodayTotalMinutes,
  PermissionStatus,
  rulesStore,
  syncNativePolicy,
} from '../../src/blocker';
import { Button, Card, PressableScale, Screen, haptic } from '../../src/ui';
import { radius, space, type, useTheme } from '../../src/theme';

const AC = Animated.createAnimatedComponent(Circle);
const DURATIONS = [15, 30, 60, 90];
const STAKES = [0, 10, 25, 50];
const GRACE_MS = 5000;
const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

function Ring({ size, progress, children }: { size: number; progress: SharedValue<number>; children: React.ReactNode }) {
  const { c } = useTheme();
  const r = (size - 24) / 2;
  const circ = 2 * Math.PI * r;
  const props = useAnimatedProps(() => ({ strokeDashoffset: circ * progress.value }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <SG id="ring" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={c.primary} />
            <Stop offset="1" stopColor={c.accent} />
          </SG>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.line} strokeWidth={14} fill="none" />
        <AC
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="url(#ring)"
          strokeWidth={14}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circ}
          animatedProps={props}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

// Only this small component re-renders on timer tick, keeping the parent screen idle.
function Countdown({ endsAt, onDone }: { endsAt: number; onDone: () => void }) {
  const { c } = useTheme();
  const [s, setS] = useState(() => Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
  useEffect(() => {
    const t = setInterval(() => {
      const l = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setS(l);
      if (l === 0) {
        clearInterval(t);
        onDone();
      }
    }, 500);
    return () => clearInterval(t);
  }, [endsAt, onDone]);
  return (
    <Text
      style={[type.timer, { color: c.text }]}
      accessibilityLabel={`${Math.floor(s / 60)} minutes ${s % 60} seconds left`}
    >
      {fmt(s)}
    </Text>
  );
}

export default function Home() {
  const { c } = useTheme();
  const { user, setUser } = useAuth();
  const params = useLocalSearchParams<{ groupId?: string; groupMinutes?: string; groupName?: string; groupSeq?: string }>();
  const [selection, setSelection] = useState<{ seq?: string; min: number }>({ min: 30 });
  const groupMin = parseInt(params.groupMinutes || '', 10);
  const minutes =
    params.groupSeq && selection.seq !== params.groupSeq && groupMin > 0
      ? groupMin
      : selection.min;
  const setMinutes = (d: number) => setSelection({ seq: params.groupSeq, min: d });
  const [beast, setBeast] = useState(false);
  const [stakeCoins, setStakeCoins] = useState(0);
  const [intention, setIntention] = useState(user?.intention ?? '');
  const [active, setActive] = useState<Active | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [perms, setPerms] = useState<PermissionStatus>(getPermissionStatus());
  const [todayScreenMin, setTodayScreenMin] = useState<number | null>(null);
  const progress = useSharedValue(0);
  const ref = useRef<Active | null>(null);
  const restoredRef = useRef(false);
  const graceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncPolicyNow = useCallback(
    async (session: { active: boolean; endsAt: number; beast: boolean } | null) => {
      const rules = await rulesStore.load();
      const installed = await getInstalledApps();
      syncNativePolicy(rules, user?.blocklist ?? [], installed, session);
    },
    [user?.blocklist]
  );

  useFocusEffect(
    useCallback(() => {
      setPerms(getPermissionStatus());
      getTodayTotalMinutes().then(setTodayScreenMin).catch(() => {});
    }, [])
  );

  const finish = useCallback(
    async (completed: boolean, why?: string) => {
      const a = ref.current;
      if (!a) return;
      ref.current = null;
      setActive(null);
      if (graceTimer.current) {
        clearTimeout(graceTimer.current);
        graceTimer.current = null;
      }
      await activeStore.clear();
      await syncPolicyNow(null);
      deactivateKeepAwake().catch(() => {});
      Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
      let text = completed ? '' : why ?? 'No coins this time.';
      let ok = completed;
      try {
        const r = await api(`/api/sessions/${a.id}/finish`, 'POST', { completed });
        setUser(r.user);
        ok = r.session.status === 'completed';
        text = ok ? `You earned ${r.session.coins} coins.` : text;
      } catch (e: any) {
        if (e.status === 0) {
          await queueFinish(a.id, completed);
          text = (completed ? 'Saved offline. ' : '') + 'It will sync when you are back online.';
        } else {
          ok = false;
          text = e.message;
        }
      }
      if (ok) haptic.success();
      else haptic.error();
      setResult({ ok, text });
    },
    [setUser, syncPolicyNow]
  );

  const run = useCallback(
    (a: Active) => {
      ref.current = a;
      setActive(a);
      const total = a.minutes * 60000;
      const elapsed = Date.now() - a.startedLocal;
      progress.set(Math.min(1, Math.max(0, elapsed / total)));
      progress.set(
        withTiming(1, {
          duration: Math.max(0, a.endsAt - Date.now()),
          easing: Easing.linear,
        })
      );
      syncPolicyNow({ active: true, endsAt: a.endsAt, beast: a.beast });
      activateKeepAwakeAsync().catch(() => {});
    },
    [progress, syncPolicyNow]
  );

  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    flushQueue().catch(() => {});
    activeStore.load().then((a) => {
      if (!a) return;
      if (a.endsAt <= Date.now()) {
        ref.current = a;
        finish(true);
      } else {
        run(a);
      }
    });
  }, [finish, run]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') setPerms(getPermissionStatus());
      if (!ref.current?.beast) return;
      if (st === 'active') {
        if (graceTimer.current) clearTimeout(graceTimer.current);
        graceTimer.current = null;
        return;
      }
      if (!graceTimer.current) {
        Notifications.scheduleNotificationAsync({
          content: {
            title: 'Return to Unplug!',
            body: 'Beast mode is active. Return within 5 seconds or your session will fail.',
          },
          trigger: null,
        }).catch(() => {});
        graceTimer.current = setTimeout(() => {
          graceTimer.current = null;
          finish(false, 'Beast mode: you left the app.');
        }, GRACE_MS);
      }
    });
    return () => sub.remove();
  }, [finish]);

  const start = async () => {
    setBusy(true);
    setResult(null);
    try {
      if (intention !== user?.intention) {
        setUser(await api('/api/me', 'PUT', { intention }));
      }
      const payload: Record<string, unknown> = {
        minutes,
        mode: beast ? 'beast' : 'normal',
      };
      if (stakeCoins > 0) payload.stakeCoins = stakeCoins;
      if (params.groupId) payload.groupId = params.groupId;

      const s = await api('/api/sessions/start', 'POST', payload);
      if (stakeCoins > 0 && user) {
        setUser({ ...user, coins: Math.max(0, user.coins - stakeCoins) });
      }
      const now = Date.now();
      const a: Active = { id: s.id, minutes, beast, startedLocal: now, endsAt: now + minutes * 60000 };
      await activeStore.save(a);
      try {
        await Notifications.requestPermissionsAsync();
        await Notifications.scheduleNotificationAsync({
          content: {
            title: 'Session complete',
            body: 'Nice focus! Open Unplug to collect your coins.',
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: minutes * 60,
          },
        });
      } catch {}
      haptic.medium();
      run(a);
    } catch (e: any) {
      setResult({ ok: false, text: e.message });
    }
    setBusy(false);
  };

  if (active) {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: c.muted, fontWeight: '700', letterSpacing: 1.2, marginBottom: 24 }}>
            {active.beast ? 'BEAST MODE' : 'FOCUS SESSION'}
          </Text>
          <Ring size={300} progress={progress}>
            <Countdown key={active.id} endsAt={active.endsAt} onDone={() => finish(true)} />
          </Ring>
          {!!intention && (
            <Text style={{ color: c.accent, fontSize: 17, marginTop: 28, fontStyle: 'italic', textAlign: 'center' }}>
              “{intention}”
            </Text>
          )}
          <Text style={{ color: c.muted, marginTop: 12, textAlign: 'center' }}>
            {perms.accessibility
              ? 'Native shield locking distracting apps'
              : `Stay off: ${user?.blocklist.join(', ')}`}
          </Text>
          {!active.beast && (
            <View style={{ marginTop: 40, width: '60%' }}>
              <Button title="Give up" tone="danger" onPress={() => finish(false, 'You gave up early.')} />
            </View>
          )}
          {active.beast && (
            <Text style={{ color: c.muted, fontSize: 13, marginTop: 32, textAlign: 'center' }}>
              Beast mode locks early cancellation. Stay focused until the timer finishes.
            </Text>
          )}
        </View>
      </Screen>
    );
  }

  const shieldReady = perms.nativeAvailable && perms.accessibility && perms.usageAccess;

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 120 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[type.title, { color: c.text }]}>Focus</Text>
          <View
            style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}
            accessibilityLabel={`Streak ${user?.streak}, coins ${user?.coins}, level ${user?.level}`}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name="flame" size={16} color={c.accent} />
              <Text style={{ color: c.accent, fontWeight: '700' }}>{user?.streak}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name="logo-bitcoin" size={16} color={c.accent} />
              <Text style={{ color: c.accent, fontWeight: '700' }}>{user?.coins}</Text>
            </View>
            <Text style={{ color: c.primary, fontWeight: '700' }}>
              {user?.tier ? `${user.tier} · ` : ''}Lv {user?.level}
            </Text>
          </View>
        </View>

        {!!params.groupName && (
          <Card style={{ marginTop: space.md, padding: space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name="people" size={20} color={c.primary} />
              <Text style={{ color: c.text, fontWeight: '700', flex: 1 }}>
                Group session: {params.groupName}
              </Text>
            </View>
          </Card>
        )}

        {perms.nativeAvailable && (
          <PressableScale
            label="Native app blocker status"
            onPress={() => router.push('/(tabs)/apps')}
            style={{ marginTop: space.md }}
          >
            <Card style={{ padding: space.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Ionicons
                  name={shieldReady ? 'shield-checkmark' : 'shield-outline'}
                  size={20}
                  color={shieldReady ? c.good : c.primary}
                />
                <Text style={{ color: c.text, fontWeight: '600', flex: 1, fontSize: 14 }}>
                  {shieldReady
                    ? 'Android app blocker active'
                    : 'Tap to enable Android app blocking permissions'}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={c.muted} />
              </View>
            </Card>
          </PressableScale>
        )}

        {todayScreenMin !== null && (
          <Card style={{ marginTop: space.md, padding: space.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: c.muted, fontSize: 12, fontWeight: '600' }}>TODAY SCREEN TIME</Text>
              <Text style={{ color: todayScreenMin > (user?.dailyGoalMinutes ?? 120) ? c.bad : c.good, fontWeight: '700', fontSize: 13 }}>
                {Math.floor(todayScreenMin / 60)}h {Math.round(todayScreenMin % 60)}m / {Math.floor((user?.dailyGoalMinutes ?? 120) / 60)}h {(user?.dailyGoalMinutes ?? 120) % 60}m goal
              </Text>
            </View>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: c.line, marginTop: 8, overflow: 'hidden' }}>
              <View
                style={{
                  width: `${Math.min(100, Math.round((todayScreenMin / Math.max(1, user?.dailyGoalMinutes ?? 120)) * 100))}%`,
                  height: '100%',
                  backgroundColor: todayScreenMin > (user?.dailyGoalMinutes ?? 120) ? c.bad : c.accent,
                }}
              />
            </View>
          </Card>
        )}

        {result && (
          <Animated.View entering={ZoomIn.springify()} style={{ marginTop: space.lg }}>
            <Card glass>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Ionicons
                  name={result.ok ? 'checkmark-circle' : 'close-circle'}
                  size={36}
                  color={result.ok ? c.good : c.bad}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 17 }}>
                    {result.ok ? 'Great focus!' : 'Session ended'}
                  </Text>
                  <Text style={{ color: c.muted }}>{result.text}</Text>
                </View>
              </View>
            </Card>
          </Animated.View>
        )}

        <Animated.View entering={FadeInDown.delay(60).springify()}>
          <Text style={[type.label, { color: c.muted, marginTop: space.xl, marginBottom: space.sm }]}>INTENTION</Text>
          <TextInput
            value={intention}
            onChangeText={setIntention}
            placeholder="What will you focus on?"
            placeholderTextColor={c.muted}
            accessibilityLabel="Intention"
            style={{
              backgroundColor: c.card,
              color: c.text,
              padding: space.lg,
              minHeight: 56,
              borderRadius: radius.md,
              fontSize: 16,
            }}
          />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(120).springify()}>
          <Text style={[type.label, { color: c.muted, marginTop: space.xl, marginBottom: space.sm }]}>DURATION</Text>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {DURATIONS.map((d) => (
              <View key={d} style={{ flex: 1 }}>
                <PressableScale
                  label={`${d} minutes`}
                  onPress={() => setMinutes(d)}
                  style={{
                    minHeight: 56,
                    borderRadius: radius.md,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: minutes === d ? c.primary : c.card,
                  }}
                >
                  <Text style={{ color: minutes === d ? '#fff' : c.text, fontWeight: '700', fontSize: 17 }}>
                    {d}m
                  </Text>
                </PressableScale>
              </View>
            ))}
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(160).springify()}>
          <Text style={[type.label, { color: c.muted, marginTop: space.xl, marginBottom: space.sm }]}>
            COIN STAKE (OPTIONAL)
          </Text>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {STAKES.map((st) => {
              const disabled = st > (user?.coins ?? 0);
              const selected = stakeCoins === st;
              return (
                <View key={st} style={{ flex: 1 }}>
                  <PressableScale
                    label={st === 0 ? 'No stake' : `Stake ${st} coins`}
                    disabled={disabled}
                    onPress={() => setStakeCoins(st)}
                    style={{
                      minHeight: 48,
                      borderRadius: radius.md,
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: disabled ? 0.38 : 1,
                      backgroundColor: selected ? c.accent : c.card,
                    }}
                  >
                    <Text style={{ color: selected ? '#fff' : c.text, fontWeight: '700', fontSize: 14 }}>
                      {st === 0 ? 'Free' : `${st} 🪙`}
                    </Text>
                  </PressableScale>
                </View>
              );
            })}
          </View>
          <Text style={{ color: c.muted, fontSize: 12, marginTop: 6 }}>
            Win 2× staked coins when you finish; forfeit the stake if you fail.
          </Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(200).springify()} style={{ marginTop: space.xl }}>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 17 }}>Beast mode</Text>
                <Text style={{ color: c.muted, marginTop: 2 }}>
                  2× coins & strict lock. Leaving the app over 5s fails the session.
                </Text>
              </View>
              <Switch
                value={beast}
                onValueChange={(v) => {
                  haptic.select();
                  setBeast(v);
                }}
                trackColor={{ true: c.primary }}
                accessibilityLabel="Beast mode"
              />
            </View>
          </Card>
        </Animated.View>

        <Animated.View entering={FadeIn.delay(260)} style={{ marginTop: space.xl }}>
          <Button title="Start focus" onPress={start} loading={busy} />
        </Animated.View>
      </ScrollView>
    </Screen>
  );
}

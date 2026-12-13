import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { api } from '../../src/api';
import { useAuth } from '../../src/auth';
import { Card, Empty, PressableScale, Screen, Skeleton } from '../../src/ui';
import { radius, space, type, useTheme } from '../../src/theme';

type StatsData = { totalMinutes: number; sessions: number; failed: number; last7: { date: string; minutes: number }[] };
type Quest = { id: string; title: string; description: string; progress: number; target: number; rewardXp: number };
type Badge = { id: string; title: string; description: string; icon: string; unlocked: boolean };
type Reward = { id: string; title: string; partner: string; cost: number; description: string };
type Redemption = { id: string; title: string; code: string; cost: number };
type Gamification = { xp: number; tier: string; coins: number; quests: Quest[]; badges: Badge[]; rewards: Reward[]; redemptions: Redemption[] };

function Bar({ v, max, i, label }: { v: number; max: number; i: number; label: string }) {
  const { c } = useTheme();
  const h = useSharedValue(0);
  useEffect(() => {
    h.value = withDelay(i * 60, withSpring(Math.max(6, (v / max) * 130), { damping: 14 }));
  }, [v, max, i, h]);
  const a = useAnimatedStyle(() => ({ height: h.value }));
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }} accessibilityLabel={`${label}: ${v} minutes`}>
      <Animated.View style={[{ width: 20, borderRadius: 8, backgroundColor: v ? c.primary : c.line }, a]} />
      <Text style={{ color: c.muted, fontSize: 11, marginTop: 6 }}>{label}</Text>
    </View>
  );
}

const Tile = ({ label, value }: { label: string; value: string }) => {
  const { c } = useTheme();
  return (
    <Card style={{ flex: 1, padding: space.md, alignItems: 'center' }}>
      <Text style={{ color: c.text, fontSize: 20, fontWeight: '800' }}>{value}</Text>
      <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>{label}</Text>
    </Card>
  );
};

export default function Stats() {
  const { c } = useTheme();
  const { user, setUser } = useAuth();
  const [tab, setTab] = useState<'overview' | 'quests' | 'rewards'>('overview');
  const [d, setD] = useState<StatsData | null>(null);
  const [gam, setGam] = useState<Gamification | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setD(await api<StatsData>('/api/stats'));
    } catch {}
    try {
      setGam(await api<Gamification>('/api/gamification'));
    } catch {}
    setBusy(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const redeem = async (rewardId: string) => {
    setMsg(null);
    try {
      const r = await api<{ redemption: Redemption; user: any }>(`/api/rewards/${rewardId}/redeem`, 'POST');
      setUser(r.user);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setMsg(`Unlocked ${r.redemption.title}: ${r.redemption.code}`);
      await load();
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setMsg(e.message);
    }
  };

  const rate = d && d.sessions + d.failed ? Math.round((d.sessions / (d.sessions + d.failed)) * 100) : 0;
  const max = Math.max(30, ...(d?.last7.map((x) => x.minutes) ?? [0]));

  return (
    <Screen>
      <ScrollView
        refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor={c.primary} />}
        contentContainerStyle={{ paddingBottom: 120 }}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[type.title, { color: c.text, marginBottom: space.md }]}>Progress</Text>

        <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.lg }}>
          {[
            ['overview', 'Stats'],
            ['quests', 'Quests'],
            ['rewards', 'Rewards'],
          ].map(([key, label]) => {
            const active = tab === key;
            return (
              <View key={key} style={{ flex: 1 }}>
                <PressableScale
                  label={label}
                  onPress={() => setTab(key as any)}
                  style={{
                    minHeight: 44,
                    borderRadius: radius.md,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: active ? c.primary : c.card,
                  }}
                >
                  <Text style={{ color: active ? '#fff' : c.text, fontWeight: '700' }}>{label}</Text>
                </PressableScale>
              </View>
            );
          })}
        </View>

        {tab === 'overview' && (
          !d ? (
            <>
              <Skeleton h={90} />
              <Skeleton h={200} />
            </>
          ) : d.sessions + d.failed === 0 ? (
            <Empty title="No sessions yet" hint="Complete your first focus session and your stats will show up here." />
          ) : (
            <Animated.View entering={FadeInDown.springify()}>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Tile label="Focus time" value={`${Math.floor(d.totalMinutes / 60)}h ${d.totalMinutes % 60}m`} />
                <Tile label="Streak" value={`${user?.streak ?? 0}d`} />
                <Tile label="Success rate" value={`${rate}%`} />
              </View>
              <Card style={{ marginTop: space.md, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View>
                  <Text style={{ color: c.muted, fontSize: 12 }}>CURRENT TIER</Text>
                  <Text style={{ color: c.text, fontSize: 20, fontWeight: '800', marginTop: 2 }}>
                    {gam?.tier ?? user?.tier ?? 'Bronze'}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: c.muted, fontSize: 12 }}>TOTAL XP</Text>
                  <Text style={{ color: c.accent, fontSize: 20, fontWeight: '800', marginTop: 2 }}>
                    {gam?.xp ?? user?.xp ?? 0} XP
                  </Text>
                </View>
              </Card>
              <Text style={[type.h2, { color: c.text, marginTop: space.xl, marginBottom: space.md }]}>Last 7 days</Text>
              <Card style={{ flexDirection: 'row', height: 200, alignItems: 'flex-end' }}>
                {d.last7.map((x, i) => (
                  <Bar key={x.date} v={x.minutes} max={max} i={i} label={x.date.slice(8)} />
                ))}
              </Card>
            </Animated.View>
          )
        )}

        {tab === 'quests' && (
          !gam ? (
            <Empty title="Quests loading" hint="Finish a focus session or pull down to sync quests & badges." />
          ) : (
            <View style={{ gap: space.md }}>
              <Text style={[type.h2, { color: c.text }]}>Active Quests</Text>
              {gam.quests.map((q) => {
                const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
                return (
                  <Card key={q.id}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>{q.title}</Text>
                      <Text style={{ color: c.accent, fontWeight: '700', fontSize: 13 }}>+{q.rewardXp} XP</Text>
                    </View>
                    <Text style={{ color: c.muted, marginTop: 4 }}>{q.description}</Text>
                    <View style={{ height: 8, backgroundColor: c.line, borderRadius: 4, marginTop: space.md, overflow: 'hidden' }}>
                      <View style={{ width: `${pct}%`, height: '100%', backgroundColor: pct === 100 ? c.good : c.primary }} />
                    </View>
                  </Card>
                );
              })}

              <Text style={[type.h2, { color: c.text, marginTop: space.md }]}>Badges</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {gam.badges.map((b) => (
                  <Card key={b.id} style={{ width: '48%', opacity: b.unlocked ? 1 : 0.45 }}>
                    <Ionicons name={b.icon as any} size={28} color={b.unlocked ? c.accent : c.muted} />
                    <Text style={{ color: c.text, fontWeight: '700', marginTop: 8 }}>{b.title}</Text>
                    <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>{b.description}</Text>
                  </Card>
                ))}
              </View>
            </View>
          )
        )}

        {tab === 'rewards' && (
          !gam ? (
            <Empty title="Rewards syncing" hint="Pull down to load available rewards." />
          ) : (
            <View style={{ gap: space.md }}>
              <Card>
                <Text style={{ color: c.muted, fontSize: 12 }}>AVAILABLE COINS</Text>
                <Text style={{ color: c.accent, fontSize: 28, fontWeight: '800', marginTop: 2 }}>
                  {user?.coins ?? gam.coins} coins
                </Text>
              </Card>
              {!!msg && (
                <Card>
                  <Text style={{ color: c.text, fontWeight: '700' }}>{msg}</Text>
                </Card>
              )}
              {gam.rewards.map((rw) => (
                <Card key={rw.id}>
                  <Text style={{ color: c.muted, fontSize: 12 }}>{rw.partner}</Text>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 17, marginTop: 2 }}>{rw.title}</Text>
                  <Text style={{ color: c.muted, marginTop: 4, marginBottom: space.md }}>{rw.description}</Text>
                  <PressableScale
                    label={`Redeem ${rw.title}`}
                    onPress={() => redeem(rw.id)}
                    style={{
                      minHeight: 44,
                      borderRadius: radius.sm,
                      backgroundColor: (user?.coins ?? 0) >= rw.cost ? c.primary : c.line,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ color: '#fff', fontWeight: '700' }}>Redeem for {rw.cost} coins</Text>
                  </PressableScale>
                </Card>
              ))}
              {gam.redemptions.length > 0 && (
                <>
                  <Text style={[type.h2, { color: c.text, marginTop: space.md }]}>Your Codes</Text>
                  {gam.redemptions.map((rd) => (
                    <Card key={rd.id}>
                      <Text style={{ color: c.text, fontWeight: '700' }}>{rd.title}</Text>
                      <Text style={{ color: c.accent, fontWeight: '800', marginTop: 4 }}>{rd.code}</Text>
                    </Card>
                  ))}
                </>
              )}
            </View>
          )
        )}
      </ScrollView>
    </Screen>
  );
}

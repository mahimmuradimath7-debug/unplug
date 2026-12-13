import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';
import { api } from '../../src/api';
import { Card, Empty, Screen, Skeleton } from '../../src/ui';
import { space, type, useTheme } from '../../src/theme';

type Data = { totalMinutes: number; sessions: number; failed: number; last7: { date: string; minutes: number }[] };

function Bar({ v, max, i, label }: { v: number; max: number; i: number; label: string }) {
  const { c } = useTheme();
  const h = useSharedValue(0);
  useEffect(() => { h.value = withDelay(i * 60, withSpring(Math.max(6, (v / max) * 130), { damping: 14 })); }, [v, max]);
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
  return <Card style={{ flex: 1, padding: space.md, alignItems: 'center' }}><Text style={{ color: c.text, fontSize: 20, fontWeight: '800' }}>{value}</Text><Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>{label}</Text></Card>;
};

export default function Stats() {
  const { c } = useTheme();
  const [d, setD] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setBusy(true); try { setD(await api('/api/stats')); } catch {} setBusy(false); }, []);
  useEffect(() => { load(); }, [load]);
  const rate = d && d.sessions + d.failed ? Math.round((d.sessions / (d.sessions + d.failed)) * 100) : 0;
  const max = Math.max(30, ...(d?.last7.map((x) => x.minutes) ?? [0]));
  return (
    <Screen>
      <ScrollView refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor={c.primary} />} contentContainerStyle={{ paddingBottom: 120 }}>
        <Text style={[type.title, { color: c.text, marginBottom: space.lg }]}>Stats</Text>
        {!d ? <><Skeleton h={90} /><Skeleton h={200} /></> : d.sessions + d.failed === 0 ? <Empty title="No sessions yet" hint="Complete your first focus session and your stats will show up here." /> : (
          <Animated.View entering={FadeInDown.springify()}>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Tile label="Focus time" value={`${Math.floor(d.totalMinutes / 60)}h ${d.totalMinutes % 60}m`} />
              <Tile label="Completed" value={String(d.sessions)} />
              <Tile label="Success rate" value={`${rate}%`} />
            </View>
            <Text style={[type.h2, { color: c.text, marginTop: space.xl, marginBottom: space.md }]}>Last 7 days</Text>
            <Card style={{ flexDirection: 'row', height: 200, alignItems: 'flex-end' }}>
              {d.last7.map((x, i) => <Bar key={x.date} v={x.minutes} max={max} i={i} label={x.date.slice(8)} />)}
            </Card>
          </Animated.View>
        )}
      </ScrollView>
    </Screen>
  );
}

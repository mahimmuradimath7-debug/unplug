import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { api } from '../../src/api';
import { Card, Empty, Screen, Skeleton } from '../../src/ui';
import { radius, space, type, useTheme } from '../../src/theme';

type Row = { id: string; name: string; streak: number; minutes: number; rank: number; you: boolean };

function Avatar({ name, size = 44, you }: { name: string; size?: number; you?: boolean }) {
  const { c } = useTheme();
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: you ? c.primary : c.line, alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ color: you ? '#fff' : c.text, fontWeight: '800', fontSize: size / 2.6 }}>{name.slice(0, 2).toUpperCase()}</Text></View>;
}

export default function Board() {
  const { c } = useTheme();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setBusy(true); try { setRows(await api('/api/leaderboard')); } catch { setRows([]); } setBusy(false); }, []);
  useEffect(() => { load(); }, [load]);
  const top = rows?.slice(0, 3) ?? [];
  const order = [top[1], top[0], top[2]];
  const heights = [90, 120, 70];
  return (
    <Screen>
      <ScrollView refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor={c.primary} />} contentContainerStyle={{ paddingBottom: 120 }}>
        <Text style={[type.title, { color: c.text, marginBottom: space.lg }]}>Ranks</Text>
        {!rows ? <><Skeleton h={150} /><Skeleton /><Skeleton /></> : rows.length === 0 ? <Empty title="No one here yet" hint="Pull down to refresh, or finish a session to join the board." /> : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, marginBottom: space.xl }}>
              {order.map((r, i) => r ? (
                <Animated.View key={r.id} entering={FadeInDown.delay(i * 100).springify()} style={{ flex: 1, alignItems: 'center' }} accessibilityLabel={`Rank ${r.rank}, ${r.name}, ${r.minutes} minutes`}>
                  <Avatar name={r.name} size={i === 1 ? 60 : 48} you={r.you} />
                  <Text numberOfLines={1} style={{ color: c.text, fontWeight: '700', marginTop: 6 }}>{r.name}</Text>
                  <View style={{ width: '100%', height: heights[i], marginTop: 6, borderTopLeftRadius: radius.sm, borderTopRightRadius: radius.sm, backgroundColor: i === 1 ? c.primary : c.card, alignItems: 'center', paddingTop: 8 }}>
                    <Text style={{ color: i === 1 ? '#fff' : c.text, fontWeight: '800', fontSize: 22 }}>{r.rank}</Text>
                    <Text style={{ color: i === 1 ? '#fff' : c.muted, fontSize: 12 }}>{r.minutes} min</Text>
                  </View>
                </Animated.View>
              ) : <View key={i} style={{ flex: 1 }} />)}
            </View>
            {rows.slice(3).map((r, i) => (
              <Animated.View key={r.id} entering={FadeInDown.delay(i * 40)} style={{ marginBottom: space.sm }}>
                <Card style={{ flexDirection: 'row', alignItems: 'center', padding: space.md, borderWidth: r.you ? 2 : 0, borderColor: c.primary }}>
                  <Text style={{ color: c.muted, width: 32, fontWeight: '800' }}>{r.rank}</Text>
                  <Avatar name={r.name} size={36} you={r.you} />
                  <Text style={{ color: c.text, flex: 1, marginLeft: 12, fontWeight: '600' }}>{r.name}{r.you ? ' (you)' : ''}</Text>
                  <Text style={{ color: c.accent, fontWeight: '700' }}>{r.minutes} min</Text>
                </Card>
              </Animated.View>
            ))}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

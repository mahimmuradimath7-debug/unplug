import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, RefreshControl, ScrollView } from 'react-native';
import { api } from '../api';
import { C } from '../theme';

export default function Stats() {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    try { setD(await api('/api/stats')); } catch {}
    setBusy(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!d) return null;
  const max = Math.max(30, ...d.last7.map((x) => x.minutes));
  return (
    <ScrollView contentContainerStyle={{ padding: 20 }} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor={C.primary} />}>
      <View style={s.grid}>
        <Box label="Focus time" value={`${Math.floor(d.totalMinutes / 60)}h ${d.totalMinutes % 60}m`} />
        <Box label="Completed" value={d.sessions} />
        <Box label="Failed" value={d.failed} />
      </View>
      <Text style={s.h}>Last 7 days</Text>
      <View style={s.chart}>
        {d.last7.map((x) => (
          <View key={x.date} style={s.col}>
            <View style={[s.bar, { height: Math.max(4, (x.minutes / max) * 120) }]} />
            <Text style={s.lbl}>{x.date.slice(8)}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
const Box = ({ label, value }) => (
  <View style={s.box}><Text style={s.val}>{value}</Text><Text style={s.lbl}>{label}</Text></View>
);
const s = StyleSheet.create({
  grid: { flexDirection: 'row', gap: 10 },
  box: { flex: 1, backgroundColor: C.card, borderRadius: 14, padding: 14, alignItems: 'center' },
  val: { color: C.text, fontSize: 20, fontWeight: '800' },
  lbl: { color: C.muted, fontSize: 11, marginTop: 4 },
  h: { color: C.text, fontWeight: '700', fontSize: 16, marginTop: 24, marginBottom: 12 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', backgroundColor: C.card, borderRadius: 14, padding: 16, height: 170 },
  col: { alignItems: 'center', justifyContent: 'flex-end', flex: 1 },
  bar: { width: 18, backgroundColor: C.primary, borderRadius: 6 },
});

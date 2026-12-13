import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet } from 'react-native';
import { api } from '../api';
import { C } from '../theme';

export default function Board() {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    try { setRows(await api('/api/leaderboard')); } catch {}
    setBusy(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  return (
    <FlatList
      data={rows} keyExtractor={(r) => r.id} refreshing={busy} onRefresh={load}
      contentContainerStyle={{ padding: 20 }}
      ListHeaderComponent={<Text style={s.h}>This week's top focusers</Text>}
      renderItem={({ item }) => (
        <View style={[s.row, item.you && { borderColor: C.primary, borderWidth: 1.5 }]}>
          <Text style={s.rank}>{item.rank <= 3 ? ['🥇', '🥈', '🥉'][item.rank - 1] : item.rank}</Text>
          <Text style={s.name}>{item.name}{item.you ? ' (you)' : ''}</Text>
          <Text style={s.min}>{item.minutes} min · 🔥{item.streak}</Text>
        </View>
      )}
    />
  );
}
const s = StyleSheet.create({
  h: { color: C.text, fontWeight: '700', fontSize: 16, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, padding: 14, borderRadius: 12, marginBottom: 8 },
  rank: { color: C.text, width: 36, fontWeight: '800', fontSize: 16 },
  name: { color: C.text, flex: 1, fontWeight: '600' },
  min: { color: C.accent, fontWeight: '700' },
});

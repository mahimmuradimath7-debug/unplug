import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, StyleSheet, Alert, AppState } from 'react-native';
import { api } from '../api';
import { C } from '../theme';

const DURATIONS = [15, 30, 60, 90];
const fmt = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

export default function Home({ user, setUser }) {
  const [minutes, setMinutes] = useState(30);
  const [beast, setBeast] = useState(false);
  const [session, setSession] = useState(null);
  const [left, setLeft] = useState(0);
  const [intention, setIntention] = useState(user.intention || '');
  const ref = useRef(null);
  const beastRef = useRef(false);

  const finish = async (completed, msg) => {
    if (!ref.current) return;
    const id = ref.current;
    ref.current = null;
    setSession(null);
    try {
      const r = await api(`/api/sessions/${id}/finish`, 'POST', { completed });
      setUser(r.user);
      Alert.alert(r.session.status === 'completed' ? '🎉 Nice focus!' : 'Session ended',
        r.session.status === 'completed' ? `You earned ${r.session.coins} coins.` : msg || 'No coins this time.');
    } catch (e) { Alert.alert('Error', e.message); }
  };

  useEffect(() => {
    if (!session) return;
    const t = setInterval(() => {
      const remain = Math.max(0, Math.round((session.startedAt + session.minutes * 60000 - Date.now()) / 1000));
      setLeft(remain);
      if (remain === 0) { clearInterval(t); finish(true); }
    }, 1000);
    return () => clearInterval(t);
  }, [session]);

  // Beast mode: leaving the app during a session fails it.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active' && ref.current && beastRef.current) finish(false, 'Beast mode: you left the app.');
    });
    return () => sub.remove();
  }, []);

  const start = async () => {
    try {
      if (intention !== user.intention) setUser(await api('/api/me', 'PUT', { intention }));
      const s = await api('/api/sessions/start', 'POST', { minutes, mode: beast ? 'beast' : 'normal' });
      ref.current = s.id; beastRef.current = beast;
      setLeft(s.minutes * 60); setSession(s);
    } catch (e) { Alert.alert('Error', e.message); }
  };

  if (session) {
    return (
      <View style={s.center}>
        <Text style={s.mode}>{beast ? '🦁 BEAST MODE' : 'Focus session'}</Text>
        <Text style={s.timer}>{fmt(left)}</Text>
        {!!intention && <Text style={s.intent}>“{intention}”</Text>}
        <Text style={s.hint}>Stay off: {user.blocklist.join(', ')}</Text>
        <TouchableOpacity style={s.giveUp} onPress={() => finish(false, 'You gave up early.')}>
          <Text style={s.giveUpText}>Give up</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={s.wrap}>
      <Text style={s.h}>What's your intention today?</Text>
      <TextInput style={s.input} placeholder="e.g. Finish my assignment" placeholderTextColor={C.muted} value={intention} onChangeText={setIntention} />
      <Text style={s.h}>Duration</Text>
      <View style={s.row}>
        {DURATIONS.map((d) => (
          <TouchableOpacity key={d} style={[s.chip, minutes === d && s.chipOn]} onPress={() => setMinutes(d)}>
            <Text style={s.chipText}>{d}m</Text>
          </TouchableOpacity>
        ))}
      </View>
      <TouchableOpacity style={[s.beast, beast && { borderColor: C.warn }]} onPress={() => setBeast(!beast)}>
        <Text style={{ color: beast ? C.warn : C.muted, fontWeight: '700' }}>
          {beast ? '🦁 Beast mode ON — 2× coins, leave the app = fail' : '🦁 Enable Beast mode'}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity style={s.start} onPress={start}><Text style={s.startText}>Start focus</Text></TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  h: { color: C.text, fontWeight: '700', fontSize: 16, marginTop: 14, marginBottom: 8 },
  input: { backgroundColor: C.card, color: C.text, padding: 14, borderRadius: 12 },
  row: { flexDirection: 'row', gap: 10 },
  chip: { flex: 1, backgroundColor: C.card, padding: 14, borderRadius: 12, alignItems: 'center' },
  chipOn: { backgroundColor: C.primary },
  chipText: { color: C.text, fontWeight: '700' },
  beast: { borderWidth: 1.5, borderColor: C.card, borderRadius: 12, padding: 14, marginTop: 18 },
  start: { backgroundColor: C.accent, padding: 18, borderRadius: 14, alignItems: 'center', marginTop: 22 },
  startText: { color: '#06281F', fontWeight: '800', fontSize: 18 },
  mode: { color: C.muted, fontWeight: '700', letterSpacing: 1 },
  timer: { color: C.text, fontSize: 72, fontWeight: '800', marginVertical: 12 },
  intent: { color: C.accent, fontStyle: 'italic', marginBottom: 8 },
  hint: { color: C.muted, marginTop: 8 },
  giveUp: { marginTop: 40, padding: 14 },
  giveUpText: { color: C.warn, fontWeight: '700' },
});

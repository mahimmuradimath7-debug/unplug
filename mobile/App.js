import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, SafeAreaView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { api, store } from './src/api';
import { C } from './src/theme';
import Auth from './src/screens/Auth';
import Home from './src/screens/Home';
import Stats from './src/screens/Stats';
import Board from './src/screens/Board';
import Blocklist from './src/screens/Blocklist';

const TABS = [
  ['home', '🎯', 'Focus'],
  ['stats', '📊', 'Stats'],
  ['board', '🏆', 'Ranks'],
  ['apps', '🚫', 'Apps'],
];

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState('home');

  useEffect(() => {
    (async () => {
      try {
        if (await store.get()) setUser(await api('/api/me'));
      } catch {
        await store.clear();
      }
      setReady(true);
    })();
  }, []);

  const logout = async () => { await store.clear(); setUser(null); };

  if (!ready) return <View style={s.center}><ActivityIndicator color={C.primary} size="large" /></View>;
  if (!user) return <Auth onAuth={setUser} />;

  return (
    <SafeAreaView style={s.root}>
      <StatusBar style="light" />
      <View style={s.header}>
        <Text style={s.logo}>Unplug</Text>
        <Text style={s.coins}>🔥 {user.streak}   🪙 {user.coins}   Lv {user.level}</Text>
      </View>
      <View style={{ flex: 1 }}>
        {tab === 'home' && <Home user={user} setUser={setUser} />}
        {tab === 'stats' && <Stats />}
        {tab === 'board' && <Board />}
        {tab === 'apps' && <Blocklist user={user} setUser={setUser} onLogout={logout} />}
      </View>
      <View style={s.tabs}>
        {TABS.map(([k, icon, label]) => (
          <TouchableOpacity key={k} style={s.tab} onPress={() => setTab(k)}>
            <Text style={{ fontSize: 22 }}>{icon}</Text>
            <Text style={[s.tabLabel, tab === k && { color: C.primary }]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, paddingTop: 36 },
  logo: { color: C.text, fontSize: 24, fontWeight: '800' },
  coins: { color: C.accent, fontWeight: '700' },
  tabs: { flexDirection: 'row', backgroundColor: C.card, paddingVertical: 8 },
  tab: { flex: 1, alignItems: 'center' },
  tabLabel: { color: C.muted, fontSize: 11, marginTop: 2 },
});

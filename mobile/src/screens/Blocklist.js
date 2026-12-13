import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet } from 'react-native';
import { api } from '../api';
import { C } from '../theme';

export default function Blocklist({ user, setUser, onLogout }) {
  const [name, setName] = useState('');
  const save = async (list) => setUser(await api('/api/me', 'PUT', { blocklist: list }));
  const add = async () => {
    const n = name.trim();
    if (!n || user.blocklist.includes(n)) return;
    setName('');
    await save([...user.blocklist, n]);
  };
  return (
    <View style={{ flex: 1, padding: 20 }}>
      <Text style={s.h}>Apps to stay away from</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput style={s.input} placeholder="Add an app (e.g. Snapchat)" placeholderTextColor={C.muted} value={name} onChangeText={setName} onSubmitEditing={add} />
        <TouchableOpacity style={s.add} onPress={add}><Text style={s.addT}>Add</Text></TouchableOpacity>
      </View>
      <FlatList
        data={user.blocklist} keyExtractor={(x) => x} style={{ marginTop: 14 }}
        renderItem={({ item }) => (
          <View style={s.row}>
            <Text style={s.t}>🚫 {item}</Text>
            <TouchableOpacity onPress={() => save(user.blocklist.filter((x) => x !== item))}><Text style={{ color: C.warn }}>Remove</Text></TouchableOpacity>
          </View>
        )}
      />
      <TouchableOpacity onPress={onLogout} style={{ padding: 14, alignItems: 'center' }}><Text style={{ color: C.muted }}>Log out ({user.name})</Text></TouchableOpacity>
    </View>
  );
}
const s = StyleSheet.create({
  h: { color: C.text, fontWeight: '700', fontSize: 16, marginBottom: 10 },
  input: { flex: 1, backgroundColor: C.card, color: C.text, padding: 12, borderRadius: 12 },
  add: { backgroundColor: C.primary, paddingHorizontal: 18, borderRadius: 12, justifyContent: 'center' },
  addT: { color: C.text, fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: C.card, padding: 14, borderRadius: 12, marginBottom: 8 },
  t: { color: C.text },
});

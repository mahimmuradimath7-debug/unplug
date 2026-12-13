import React, { useState } from 'react';
import { FlatList, Text, TextInput, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { api } from '../../src/api';
import { useAuth } from '../../src/auth';
import { Button, Card, Empty, PressableScale, Screen } from '../../src/ui';
import { radius, space, type, useTheme } from '../../src/theme';

export default function Apps() {
  const { c } = useTheme();
  const { user, setUser, logout } = useAuth();
  const [name, setName] = useState('');
  const save = async (list: string[]) => setUser(await api('/api/me', 'PUT', { blocklist: list }));
  const add = async () => {
    const n = name.trim();
    if (!n || user!.blocklist.includes(n)) return;
    setName(''); Haptics.selectionAsync();
    await save([...user!.blocklist, n]);
  };
  const remove = async (n: string) => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); await save(user!.blocklist.filter((x) => x !== n)); };
  return (
    <Screen>
      <Text style={[type.title, { color: c.text, marginBottom: space.sm }]}>Apps</Text>
      <Text style={{ color: c.muted, marginBottom: space.lg }}>Apps you want to stay away from during focus. Swipe left to remove.</Text>
      <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.lg }}>
        <TextInput value={name} onChangeText={setName} onSubmitEditing={add} placeholder="Add an app (e.g. Snapchat)" placeholderTextColor={c.muted} accessibilityLabel="App name"
          style={{ flex: 1, backgroundColor: c.card, color: c.text, borderRadius: radius.md, paddingHorizontal: space.lg, minHeight: 56, fontSize: 16 }} />
        <PressableScale onPress={add} label="Add app" style={{ width: 56, height: 56, borderRadius: radius.md, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="add" size={28} color="#fff" />
        </PressableScale>
      </View>
      <FlatList data={user?.blocklist ?? []} keyExtractor={(x) => x} contentContainerStyle={{ paddingBottom: 120 }}
        ListEmptyComponent={<Empty title="Nothing blocked" hint="Add the apps that steal your time." />}
        ListFooterComponent={<View style={{ marginTop: space.xl }}><Button title={`Log out (${user?.name})`} tone="ghost" onPress={logout} /></View>}
        renderItem={({ item }) => (
          <ReanimatedSwipeable overshootRight={false} onSwipeableOpen={() => remove(item)}
            renderRightActions={() => <View style={{ width: 90, backgroundColor: c.bad, borderRadius: radius.md, marginBottom: space.sm, marginLeft: space.sm, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="trash" size={24} color="#fff" /></View>}>
            <Card style={{ marginBottom: space.sm, padding: space.md, flexDirection: 'row', alignItems: 'center', borderRadius: radius.md }}>
              <Ionicons name="ban" size={20} color={c.bad} />
              <Text style={{ color: c.text, marginLeft: 12, fontSize: 16, fontWeight: '600' }}>{item}</Text>
            </Card>
          </ReanimatedSwipeable>
        )} />
    </Screen>
  );
}

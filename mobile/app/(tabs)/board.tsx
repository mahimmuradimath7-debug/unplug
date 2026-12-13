import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Share, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { api } from '../../src/api';
import { Button, Card, Empty, PressableScale, Screen, Skeleton } from '../../src/ui';
import { radius, space, type, useTheme } from '../../src/theme';

type Row = { id: string; name: string; streak: number; xp?: number; tier?: string; minutes: number; rank: number; you: boolean };
type Group = {
  id: string;
  name: string;
  inviteCode: string;
  members: { id: string; name: string; streak: number; minutes: number; tier: string; you: boolean }[];
  activeSession: { id: string; hostName: string; minutes: number; endsAt: number } | null;
};

function Avatar({ name, size = 44, you }: { name: string; size?: number; you?: boolean }) {
  const { c } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: you ? c.primary : c.line,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: you ? '#fff' : c.text, fontWeight: '800', fontSize: size / 2.6 }}>
        {name.slice(0, 2).toUpperCase()}
      </Text>
    </View>
  );
}

export default function Board() {
  const { c } = useTheme();
  const [tab, setTab] = useState<'ranks' | 'groups'>('ranks');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setRows(await api<Row[]>('/api/leaderboard'));
    } catch {
      setRows([]);
    }
    try {
      setGroups(await api<Group[]>('/api/groups'));
    } catch {
      setGroups([]);
    }
    setBusy(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const createGroup = async () => {
    setErr(null);
    if (groupName.trim().length < 2) return setErr('Enter a group name (2+ chars)');
    try {
      await api('/api/groups', 'POST', { name: groupName.trim() });
      setGroupName('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const joinGroup = async () => {
    setErr(null);
    if (inviteCode.trim().length < 4) return setErr('Enter a valid invite code');
    try {
      await api('/api/groups/join', 'POST', { inviteCode: inviteCode.trim() });
      setInviteCode('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const startGroupFocus = async (g: Group) => {
    try {
      await api(`/api/groups/${g.id}/session`, 'POST', { minutes: 25, mode: 'normal' });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      router.push({ pathname: '/(tabs)', params: { groupId: g.id, groupMinutes: '25', groupName: g.name } });
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const top = rows?.slice(0, 3) ?? [];
  const order = [top[1], top[0], top[2]];
  const heights = [90, 120, 70];

  return (
    <Screen>
      <ScrollView
        refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor={c.primary} />}
        contentContainerStyle={{ paddingBottom: 120 }}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[type.title, { color: c.text, marginBottom: space.md }]}>Social</Text>

        <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.lg }}>
          {[
            ['ranks', 'Leaderboard'],
            ['groups', 'Friends & Family'],
          ].map(([k, label]) => {
            const active = tab === k;
            return (
              <View key={k} style={{ flex: 1 }}>
                <PressableScale
                  label={label}
                  onPress={() => setTab(k as any)}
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

        {tab === 'ranks' && (
          !rows ? (
            <>
              <Skeleton h={150} />
              <Skeleton />
              <Skeleton />
            </>
          ) : rows.length === 0 ? (
            <Empty title="No one here yet" hint="Pull down to refresh, or finish a session to join the board." />
          ) : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, marginBottom: space.xl }}>
                {order.map((r, i) =>
                  r ? (
                    <Animated.View
                      key={r.id}
                      entering={FadeInDown.delay(i * 100).springify()}
                      style={{ flex: 1, alignItems: 'center' }}
                      accessibilityLabel={`Rank ${r.rank}, ${r.name}, ${r.minutes} minutes`}
                    >
                      <Avatar name={r.name} size={i === 1 ? 60 : 48} you={r.you} />
                      <Text numberOfLines={1} style={{ color: c.text, fontWeight: '700', marginTop: 6 }}>
                        {r.name}
                      </Text>
                      <Text style={{ color: c.muted, fontSize: 11 }}>{r.tier ?? 'Bronze'}</Text>
                      <View
                        style={{
                          width: '100%',
                          height: heights[i],
                          marginTop: 6,
                          borderTopLeftRadius: radius.sm,
                          borderTopRightRadius: radius.sm,
                          backgroundColor: i === 1 ? c.primary : c.card,
                          alignItems: 'center',
                          paddingTop: 8,
                        }}
                      >
                        <Text style={{ color: i === 1 ? '#fff' : c.text, fontWeight: '800', fontSize: 22 }}>{r.rank}</Text>
                        <Text style={{ color: i === 1 ? '#fff' : c.muted, fontSize: 12 }}>{r.minutes} min</Text>
                      </View>
                    </Animated.View>
                  ) : (
                    <View key={i} style={{ flex: 1 }} />
                  )
                )}
              </View>
              {rows.slice(3).map((r, i) => (
                <Animated.View key={r.id} entering={FadeInDown.delay(i * 40)} style={{ marginBottom: space.sm }}>
                  <Card
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      padding: space.md,
                      borderWidth: r.you ? 2 : 0,
                      borderColor: c.primary,
                    }}
                  >
                    <Text style={{ color: c.muted, width: 32, fontWeight: '800' }}>{r.rank}</Text>
                    <Avatar name={r.name} size={36} you={r.you} />
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={{ color: c.text, fontWeight: '600' }}>
                        {r.name}
                        {r.you ? ' (you)' : ''}
                      </Text>
                      <Text style={{ color: c.muted, fontSize: 12 }}>{r.tier ?? 'Bronze'}</Text>
                    </View>
                    <Text style={{ color: c.accent, fontWeight: '700' }}>{r.minutes} min</Text>
                  </Card>
                </Animated.View>
              ))}
            </>
          )
        )}

        {tab === 'groups' && (
          <View style={{ gap: space.md }}>
            {!!err && <Text style={{ color: c.bad }}>{err}</Text>}
            <Card>
              <Text style={{ color: c.text, fontWeight: '700', marginBottom: space.sm }}>Create a group</Text>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <TextInput
                  value={groupName}
                  onChangeText={setGroupName}
                  placeholder="Group name (e.g. Family)"
                  placeholderTextColor={c.muted}
                  style={{ flex: 1, backgroundColor: c.bg, color: c.text, borderRadius: radius.sm, paddingHorizontal: 12, minHeight: 44 }}
                />
                <PressableScale
                  label="Create group"
                  onPress={createGroup}
                  style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: radius.sm, backgroundColor: c.primary, justifyContent: 'center' }}
                >
                  <Text style={{ color: '#fff', fontWeight: '700' }}>Create</Text>
                </PressableScale>
              </View>
            </Card>

            <Card>
              <Text style={{ color: c.text, fontWeight: '700', marginBottom: space.sm }}>Join with invite code</Text>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <TextInput
                  value={inviteCode}
                  onChangeText={setInviteCode}
                  autoCapitalize="characters"
                  placeholder="Code (e.g. A1B2C3)"
                  placeholderTextColor={c.muted}
                  style={{ flex: 1, backgroundColor: c.bg, color: c.text, borderRadius: radius.sm, paddingHorizontal: 12, minHeight: 44 }}
                />
                <PressableScale
                  label="Join group"
                  onPress={joinGroup}
                  style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: radius.sm, backgroundColor: c.accent, justifyContent: 'center' }}
                >
                  <Text style={{ color: '#fff', fontWeight: '700' }}>Join</Text>
                </PressableScale>
              </View>
            </Card>

            {!groups ? (
              <Skeleton h={120} />
            ) : groups.length === 0 ? (
              <Empty title="No groups yet" hint="Create a group and share the invite code with friends or family." />
            ) : (
              groups.map((g) => (
                <Card key={g.id}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.sm }}>
                    <View>
                      <Text style={{ color: c.text, fontWeight: '800', fontSize: 18 }}>{g.name}</Text>
                      <Text style={{ color: c.muted, fontSize: 12 }}>Invite code: {g.inviteCode}</Text>
                    </View>
                    <PressableScale
                      label={`Share invite code ${g.inviteCode}`}
                      onPress={() => Share.share({ message: `Join my Unplug focus group "${g.name}" with code: ${g.inviteCode}` })}
                      style={{ minHeight: 44, paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: c.bg, justifyContent: 'center' }}
                    >
                      <Text style={{ color: c.primary, fontWeight: '700' }}>Share</Text>
                    </PressableScale>
                  </View>

                  {g.members.map((m) => (
                    <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
                      <Avatar name={m.name} size={32} you={m.you} />
                      <Text style={{ color: c.text, flex: 1, marginLeft: 10, fontWeight: m.you ? '700' : '500' }}>
                        {m.name}{m.you ? ' (you)' : ''} · {m.tier}
                      </Text>
                      <Text style={{ color: c.accent, fontWeight: '700' }}>{m.minutes}m</Text>
                    </View>
                  ))}

                  <View style={{ marginTop: space.md }}>
                    <Button
                      title={g.activeSession ? `Join ${g.activeSession.hostName}'s 25m focus` : 'Start 25m Group Focus'}
                      onPress={() => startGroupFocus(g)}
                    />
                  </View>
                </Card>
              ))
            )}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

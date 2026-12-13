import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { api, flushQueue, store } from '../src/api';
import { User, useAuth } from '../src/auth';
import {
  assessmentStore,
  BlockerRules,
  deviceTimeZone,
  getInstalledApps,
  rulesStore,
  syncNativePolicy,
} from '../src/blocker';
import { Button, FloatingInput, Logo, Screen } from '../src/ui';
import { type, useTheme } from '../src/theme';

export default function Login() {
  const { c } = useTheme();
  const { setUser } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (mode === 'register' && !f.name.trim()) e.name = 'Enter your name';
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = 'Enter a valid email';
    if (f.password.length < 6) e.password = 'At least 6 characters';
    setErr(e);
    if (Object.keys(e).length) return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    setBusy(true);
    try {
      const r = await api<{ token: string; user: User }>(`/api/auth/${mode}`, 'POST', {
        ...f,
        email: f.email.trim(),
        timezone: deviceTimeZone(),
      });
      await store.set(r.token);

      let u = r.user;
      const pending = await assessmentStore.load();
      if (pending?.assessmentDone) {
        try {
          u = await api<User>('/api/me', 'PUT', pending);
          await assessmentStore.clear();
        } catch {}
      }

      const localRules = await rulesStore.load();
      let activeRules: BlockerRules = localRules;
      try {
        activeRules = await api<BlockerRules>('/api/rules');
        await rulesStore.save(activeRules);
      } catch {}
      const installed = await getInstalledApps();
      syncNativePolicy(activeRules, u.blocklist || [], installed, null);
      flushQueue();
      setUser(u);
    } catch (x: any) {
      setErr({ form: x.message });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
    setBusy(false);
  };

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
          <Animated.View entering={FadeInDown.duration(500)} style={{ alignItems: 'center', marginBottom: 32 }}>
            <Logo size={88} />
            <Text style={[type.title, { color: c.text, marginTop: 16 }]}>Unplug</Text>
            <Text style={{ color: c.muted, marginTop: 4 }}>Put the phone down. Get your life back.</Text>
          </Animated.View>
          {mode === 'register' && (
            <FloatingInput label="Name" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} error={err.name} />
          )}
          <FloatingInput
            label="Email"
            value={f.email}
            autoCapitalize="none"
            keyboardType="email-address"
            onChangeText={(v) => setF({ ...f, email: v })}
            error={err.email}
          />
          <FloatingInput
            label="Password"
            value={f.password}
            secureTextEntry
            onChangeText={(v) => setF({ ...f, password: v })}
            error={err.password}
          />
          {!!err.form && <Text style={{ color: c.bad, marginBottom: 12 }} accessibilityLiveRegion="polite">{err.form}</Text>}
          <Button title={mode === 'login' ? 'Log in' : 'Create account'} onPress={submit} loading={busy} />
          <Pressable
            onPress={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr({}); }}
            style={{ padding: 20, alignItems: 'center', minHeight: 44 }}
          >
            <Text style={{ color: c.primary, fontWeight: '600' }}>
              {mode === 'login' ? 'New here? Create an account' : 'Have an account? Log in'}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

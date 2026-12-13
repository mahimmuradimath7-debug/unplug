import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { api, store, flushQueue } from '../src/api';
import { AuthCtx, User } from '../src/auth';
import {
  assessmentStore,
  BlockerRules,
  getInstalledApps,
  rulesStore,
  syncNativePolicy,
} from '../src/blocker';
import { Button, Screen } from '../src/ui';
import { space, type, useTheme } from '../src/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  const { c } = useTheme();
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center', gap: space.lg }}>
        <Text style={[type.title, { color: c.text }]}>Something slipped</Text>
        <Text style={{ color: c.muted, fontSize: 16 }}>{error.message || 'An unexpected error occurred.'}</Text>
        <Button title="Try again" onPress={retry} />
      </View>
    </Screen>
  );
}

export default function Root() {
  const [ready, setReady] = useState(false);
  const [onboarded, setOnboarded] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    (async () => {
      setOnboarded((await AsyncStorage.getItem('onboarded')) === '1');
      try {
        if (await store.get()) {
          let me = await api<User>('/api/me');
          const pendingAssessment = await assessmentStore.load();
          if (pendingAssessment?.assessmentDone) {
            try {
              me = await api<User>('/api/me', 'PUT', pendingAssessment);
              await assessmentStore.clear();
            } catch {}
          }
          setUser(me);
          flushQueue();

          const localRules = await rulesStore.load();
          let activeRules: BlockerRules = localRules;
          try {
            const remote = await api<BlockerRules>('/api/rules');
            activeRules = remote;
            await rulesStore.save(remote);
          } catch {}
          const installed = await getInstalledApps();
          syncNativePolicy(activeRules, me.blocklist || [], installed, null);
        }
      } catch (e: any) {
        if (e?.status === 401) await store.clear();
      }
      setReady(true);
      SplashScreen.hideAsync().catch(() => {});
    })();
  }, []);

  const logout = useCallback(async () => {
    await store.clear();
    setUser(null);
  }, []);

  const completeOnboarding = useCallback(async () => {
    await AsyncStorage.setItem('onboarded', '1');
    setOnboarded(true);
  }, []);

  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <AuthCtx.Provider value={{ user, setUser, logout, completeOnboarding }}>
          <StatusBar style="auto" />
          <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
            <Stack.Protected guard={!onboarded}><Stack.Screen name="onboarding" /></Stack.Protected>
            <Stack.Protected guard={onboarded && !user}><Stack.Screen name="login" /></Stack.Protected>
            <Stack.Protected guard={onboarded && !!user}><Stack.Screen name="(tabs)" /></Stack.Protected>
          </Stack>
        </AuthCtx.Provider>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}

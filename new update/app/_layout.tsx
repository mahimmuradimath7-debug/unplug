import React, { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import { api, store, flushQueue } from '../src/api';
import { AuthCtx, User } from '../src/auth';

SplashScreen.preventAutoHideAsync();

export default function Root() {
  const [ready, setReady] = useState(false);
  const [onboarded, setOnboarded] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    (async () => {
      setOnboarded((await AsyncStorage.getItem('onboarded')) === '1');
      try { if (await store.get()) { setUser(await api('/api/me')); flushQueue(); } }
      catch (e: any) { if (e?.status === 401) await store.clear(); }
      setReady(true);
      SplashScreen.hideAsync();
    })();
  }, []);

  if (!ready) return null;
  const logout = async () => { await store.clear(); setUser(null); };
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthCtx.Provider value={{ user, setUser, logout }}>
        <StatusBar style="auto" />
        <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
          <Stack.Protected guard={!onboarded}><Stack.Screen name="onboarding" /></Stack.Protected>
          <Stack.Protected guard={onboarded && !user}><Stack.Screen name="login" /></Stack.Protected>
          <Stack.Protected guard={onboarded && !!user}><Stack.Screen name="(tabs)" /></Stack.Protected>
        </Stack>
      </AuthCtx.Provider>
    </GestureHandlerRootView>
  );
}

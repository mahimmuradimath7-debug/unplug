import React, { useRef, useState } from 'react';
import { FlatList, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Button, Logo, Screen } from '../src/ui';
import { type, useTheme } from '../src/theme';

const SLIDES = [
  { icon: 'timer-outline', title: 'Focus on purpose', body: 'Set an intention, pick a duration, and start a focus session.' },
  { icon: 'flame-outline', title: 'Build streaks', body: 'Finish sessions to earn coins, level up and keep your daily streak alive.' },
  { icon: 'trophy-outline', title: 'Beat the leaderboard', body: 'Try Beast mode for double coins. Leave the app and the session fails.' },
] as const;

export default function Onboarding() {
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const [i, setI] = useState(0);
  const ref = useRef<FlatList>(null);
  const done = async () => { await AsyncStorage.setItem('onboarded', '1'); router.replace('/login'); };
  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: 24 }}><Logo size={72} /></View>
      <FlatList ref={ref} data={SLIDES as any} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={(s) => s.title}
        onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          <View style={{ width: width - 48, marginRight: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View entering={FadeInDown.duration(500)} style={{ alignItems: 'center' }}>
              <Ionicons name={item.icon} size={96} color={c.primary} />
              <Text style={[type.title, { color: c.text, marginTop: 24, textAlign: 'center' }]}>{item.title}</Text>
              <Text style={{ color: c.muted, fontSize: 17, textAlign: 'center', marginTop: 12, lineHeight: 24 }}>{item.body}</Text>
            </Animated.View>
          </View>
        )} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', marginBottom: 16 }}>
        {SLIDES.map((_, n) => <View key={n} style={{ width: n === i ? 22 : 8, height: 8, borderRadius: 4, marginHorizontal: 4, backgroundColor: n === i ? c.primary : c.line }} />)}
      </View>
      <View style={{ marginBottom: 32 }}>
        <Button title={i === SLIDES.length - 1 ? 'Get started' : 'Next'} onPress={() => (i === SLIDES.length - 1 ? done() : ref.current?.scrollToIndex({ index: i + 1 }))} />
      </View>
    </Screen>
  );
}

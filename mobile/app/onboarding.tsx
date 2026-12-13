import React, { useRef, useState } from 'react';
import { FlatList, Platform, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../src/auth';
import { assessmentStore } from '../src/blocker';
import { Button, Card, Logo, PressableScale, Screen } from '../src/ui';
import { radius, space, type, useTheme } from '../src/theme';

const USAGE_OPTS = [
  { label: '1–2h', minutes: 90 },
  { label: '3–4h', minutes: 210 },
  { label: '5–6h', minutes: 330 },
  { label: '7h+', minutes: 450 },
];

const DISTRACTIONS = ['Social Media', 'Short Video', 'Games', 'News & Web', 'Messaging'];

const GOAL_OPTS = [
  { label: '1h', minutes: 60 },
  { label: '2h', minutes: 120 },
  { label: '3h', minutes: 180 },
  { label: '4h', minutes: 240 },
];

export default function Onboarding() {
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { completeOnboarding } = useAuth();
  const [slide, setSlide] = useState(0);
  const [baselineMinutes, setBaselineMinutes] = useState(210);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(120);
  const [distractions, setDistractions] = useState<string[]>(['Social Media', 'Short Video']);
  const ref = useRef<FlatList>(null);

  const toggleDistraction = (item: string) => {
    Haptics.selectionAsync();
    setDistractions((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const done = async () => {
    await assessmentStore.save({
      baselineMinutes,
      dailyGoalMinutes,
      distractions: distractions.length ? distractions : ['Social Media'],
      assessmentDone: true,
    });
    await completeOnboarding();
  };

  const slides = [
    { key: 'welcome' },
    { key: 'baseline' },
    { key: 'goal' },
  ];

  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: space.lg }}><Logo size={64} /></View>
      <FlatList
        ref={ref}
        data={slides}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -space.xl }}
        keyExtractor={(s) => s.key}
        onMomentumScrollEnd={(e) => setSlide(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width)))}
        renderItem={({ item }) => (
          <ScrollView
            style={{ width }}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: space.xl, paddingVertical: space.lg }}
            showsVerticalScrollIndicator={false}
          >
            {item.key === 'welcome' && (
              <Animated.View entering={FadeInDown.duration(400)} style={{ alignItems: 'center' }}>
                <Ionicons name="timer-outline" size={88} color={c.primary} />
                <Text style={[type.title, { color: c.text, marginTop: 24, textAlign: 'center' }]}>Focus on purpose</Text>
                <Text style={{ color: c.muted, fontSize: 17, textAlign: 'center', marginTop: 12, lineHeight: 24 }}>
                  Set daily app limits, block distractions during deep focus, build streaks, and compete with friends.
                </Text>
              </Animated.View>
            )}

            {item.key === 'baseline' && (
              <Animated.View entering={FadeInDown.duration(400)}>
                <Text style={[type.h2, { color: c.text, textAlign: 'center' }]}>Quick baseline check</Text>
                <Text style={{ color: c.muted, textAlign: 'center', marginTop: 6, marginBottom: space.xl }}>
                  How much time do you spend on your phone daily?
                </Text>
                <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.xl }}>
                  {USAGE_OPTS.map((o) => {
                    const active = baselineMinutes === o.minutes;
                    return (
                      <View key={o.label} style={{ flex: 1 }}>
                        <PressableScale
                          label={`Daily usage ${o.label}`}
                          onPress={() => { Haptics.selectionAsync(); setBaselineMinutes(o.minutes); }}
                          style={{
                            minHeight: 52,
                            borderRadius: radius.md,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: active ? c.primary : c.card,
                          }}
                        >
                          <Text style={{ color: active ? '#fff' : c.text, fontWeight: '700' }}>{o.label}</Text>
                        </PressableScale>
                      </View>
                    );
                  })}
                </View>

                <Text style={[type.label, { color: c.muted, marginBottom: space.sm }]}>WHAT DISTRACTS YOU MOST?</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {DISTRACTIONS.map((d) => {
                    const on = distractions.includes(d);
                    return (
                      <PressableScale
                        key={d}
                        label={d}
                        onPress={() => toggleDistraction(d)}
                        style={{
                          paddingHorizontal: space.lg,
                          minHeight: 44,
                          borderRadius: radius.md,
                          justifyContent: 'center',
                          backgroundColor: on ? c.accent : c.card,
                        }}
                      >
                        <Text style={{ color: on ? '#fff' : c.text, fontWeight: '600' }}>{d}</Text>
                      </PressableScale>
                    );
                  })}
                </View>
              </Animated.View>
            )}

            {item.key === 'goal' && (
              <Animated.View entering={FadeInDown.duration(400)}>
                <Text style={[type.h2, { color: c.text, textAlign: 'center' }]}>Pick your daily target</Text>
                <Text style={{ color: c.muted, textAlign: 'center', marginTop: 6, marginBottom: space.xl }}>
                  Max distracting screen time per day
                </Text>
                <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.xl }}>
                  {GOAL_OPTS.map((g) => {
                    const active = dailyGoalMinutes === g.minutes;
                    return (
                      <View key={g.label} style={{ flex: 1 }}>
                        <PressableScale
                          label={`Goal ${g.label}`}
                          onPress={() => { Haptics.selectionAsync(); setDailyGoalMinutes(g.minutes); }}
                          style={{
                            minHeight: 52,
                            borderRadius: radius.md,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: active ? c.primary : c.card,
                          }}
                        >
                          <Text style={{ color: active ? '#fff' : c.text, fontWeight: '700' }}>{g.label}</Text>
                        </PressableScale>
                      </View>
                    );
                  })}
                </View>
                <Card>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                    <Ionicons name="shield-checkmark-outline" size={28} color={c.accent} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>Privacy-first permissions</Text>
                      <Text style={{ color: c.muted, marginTop: 4, fontSize: 13, lineHeight: 18 }}>
                        {Platform.OS === 'android'
                          ? 'In the Blocks tab you can grant Android Usage Access & Accessibility to lock distracting apps locally—never reading keystrokes or personal content.'
                          : 'Focus sessions, quests, and social leaderboards work right away.'}
                      </Text>
                    </View>
                  </View>
                </Card>
              </Animated.View>
            )}
          </ScrollView>
        )}
      />

      <View style={{ flexDirection: 'row', justifyContent: 'center', marginBottom: 16 }}>
        {slides.map((_, n) => (
          <View
            key={n}
            style={{
              width: n === slide ? 22 : 8,
              height: 8,
              borderRadius: 4,
              marginHorizontal: 4,
              backgroundColor: n === slide ? c.primary : c.line,
            }}
          />
        ))}
      </View>
      <View style={{ marginBottom: 32 }}>
        <Button
          title={slide === slides.length - 1 ? 'Get started' : 'Next'}
          onPress={() => (slide === slides.length - 1 ? done() : ref.current?.scrollToIndex({ index: slide + 1 }))}
        />
      </View>
    </Screen>
  );
}

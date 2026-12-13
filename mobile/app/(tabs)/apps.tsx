import React, { memo, useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Modal,
  Platform,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { api } from '../../src/api';
import { User, useAuth } from '../../src/auth';
import {
  AppLimitRule,
  AppUsageStat,
  BlockerRules,
  DEFAULT_RULES,
  InstalledApp,
  PermissionStatus,
  ScheduleRule,
  getInstalledApps,
  getPermissionStatus,
  getTodayAppUsage,
  openAccessibilitySettings,
  openOverlaySettings,
  openUsageAccessSettings,
  rulesStore,
  syncNativePolicy,
} from '../../src/blocker';
import { Button, Card, Empty, PressableScale, Screen } from '../../src/ui';
import { radius, space, type, useTheme } from '../../src/theme';

const LIMIT_PRESETS = [0, 15, 30, 60];
const OPEN_PRESETS = [0, 5, 10, 20];
const NUDGE_PRESETS = [10, 15, 20, 30];

const AppRuleRow = memo(function AppRuleRow({
  item,
  usage,
  onCycleLimit,
  onCycleOpens,
  onRemove,
}: {
  item: AppLimitRule;
  usage?: AppUsageStat;
  onCycleLimit: () => void;
  onCycleOpens: () => void;
  onRemove: () => void;
}) {
  const { c } = useTheme();
  return (
    <ReanimatedSwipeable
      overshootRight={false}
      onSwipeableOpen={onRemove}
      renderRightActions={() => (
        <View
          style={{
            width: 84,
            backgroundColor: c.bad,
            borderRadius: radius.md,
            marginBottom: space.sm,
            marginLeft: space.sm,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="trash" size={22} color="#fff" />
        </View>
      )}
    >
      <Card style={{ marginBottom: space.sm, padding: space.md, borderRadius: radius.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
            <Ionicons name="ban" size={20} color={c.bad} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>{item.appName}</Text>
              <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
                {usage
                  ? `Today: ${Math.round(usage.minutes)}m · ${usage.opens} opens`
                  : item.packageName !== item.appName
                  ? item.packageName
                  : 'Included in focus shield'}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <PressableScale
              label={`Time limit for ${item.appName}`}
              onPress={onCycleLimit}
              style={{
                minHeight: 44,
                minWidth: 56,
                paddingHorizontal: 10,
                borderRadius: radius.sm,
                backgroundColor: item.dailyLimitMin > 0 ? c.primary : c.bg,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: item.dailyLimitMin > 0 ? '#fff' : c.muted, fontWeight: '700', fontSize: 12 }}>
                {item.dailyLimitMin > 0 ? `${item.dailyLimitMin}m/d` : 'No cap'}
              </Text>
            </PressableScale>
            <PressableScale
              label={`Open limit for ${item.appName}`}
              onPress={onCycleOpens}
              style={{
                minHeight: 44,
                minWidth: 58,
                paddingHorizontal: 10,
                borderRadius: radius.sm,
                backgroundColor: item.dailyOpenLimit > 0 ? c.accent : c.bg,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: item.dailyOpenLimit > 0 ? '#fff' : c.muted, fontWeight: '700', fontSize: 12 }}>
                {item.dailyOpenLimit > 0 ? `${item.dailyOpenLimit} opens` : '∞ opens'}
              </Text>
            </PressableScale>
          </View>
        </View>
      </Card>
    </ReanimatedSwipeable>
  );
});

export default function Apps() {
  const { c } = useTheme();
  const { user, setUser, logout } = useAuth();
  const [name, setName] = useState('');
  const [rules, setRules] = useState<BlockerRules>(DEFAULT_RULES);
  const [installedApps, setInstalledApps] = useState<InstalledApp[]>([]);
  const [usageMap, setUsageMap] = useState<Record<string, AppUsageStat>>({});
  const [perms, setPerms] = useState<PermissionStatus>(getPermissionStatus());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');

  const refreshNative = useCallback(async () => {
    const p = getPermissionStatus();
    setPerms(p);
    if (p.nativeAvailable) {
      const [apps, usage] = await Promise.all([getInstalledApps(), getTodayAppUsage()]);
      setInstalledApps(apps);
      setUsageMap(usage);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const local = await rulesStore.load();
      setRules(local);
      try {
        const remote = await api<BlockerRules>('/api/rules');
        setRules(remote);
        await rulesStore.save(remote);
      } catch {}
      await refreshNative();
    })();
  }, [refreshNative]);

  useFocusEffect(
    useCallback(() => {
      refreshNative();
    }, [refreshNative])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') refreshNative();
    });
    return () => sub.remove();
  }, [refreshNative]);

  const persistAll = useCallback(
    async (nextRules: BlockerRules, nextNames: string[]) => {
      setRules(nextRules);
      await rulesStore.save(nextRules);
      syncNativePolicy(nextRules, nextNames, installedApps, null);
      try {
        const updated = await api<User>('/api/me', 'PUT', {
          blocklist: nextNames,
          nudgeThresholdMin: nextRules.nudgeThresholdMin,
        });
        setUser(updated);
      } catch {}
      try {
        await api('/api/rules', 'PUT', nextRules);
      } catch {}
    },
    [installedApps, setUser]
  );

  const addAppRule = async (appName: string, packageName: string) => {
    if (rules.appLimits.some((l) => l.packageName === packageName || l.appName.toLowerCase() === appName.toLowerCase())) {
      return;
    }
    Haptics.selectionAsync();
    const nextLimits = [...rules.appLimits, { packageName, appName, dailyLimitMin: 30, dailyOpenLimit: 0 }];
    const nextNames = Array.from(new Set([...(user?.blocklist ?? []), appName]));
    await persistAll({ ...rules, appLimits: nextLimits }, nextNames);
  };

  const addManual = async () => {
    const n = name.trim();
    if (!n) return;
    setName('');
    const matched = installedApps.find((a) => a.appName.toLowerCase() === n.toLowerCase());
    await addAppRule(matched?.appName ?? n, matched?.packageName ?? n);
  };

  const removeRule = async (item: AppLimitRule) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    const nextLimits = rules.appLimits.filter((x) => x.packageName !== item.packageName);
    const nextNames = (user?.blocklist ?? []).filter((x) => x.toLowerCase() !== item.appName.toLowerCase());
    await persistAll({ ...rules, appLimits: nextLimits }, nextNames);
  };

  const cycleLimit = async (pkg: string) => {
    Haptics.selectionAsync();
    const nextLimits = rules.appLimits.map((l) => {
      if (l.packageName !== pkg) return l;
      const idx = LIMIT_PRESETS.indexOf(l.dailyLimitMin);
      return { ...l, dailyLimitMin: LIMIT_PRESETS[(idx + 1) % LIMIT_PRESETS.length] };
    });
    await persistAll({ ...rules, appLimits: nextLimits }, user?.blocklist ?? []);
  };

  const cycleOpens = async (pkg: string) => {
    Haptics.selectionAsync();
    const nextLimits = rules.appLimits.map((l) => {
      if (l.packageName !== pkg) return l;
      const idx = OPEN_PRESETS.indexOf(l.dailyOpenLimit);
      return { ...l, dailyOpenLimit: OPEN_PRESETS[(idx + 1) % OPEN_PRESETS.length] };
    });
    await persistAll({ ...rules, appLimits: nextLimits }, user?.blocklist ?? []);
  };

  const togglePresetSchedule = async (preset: { id: string; name: string; startMin: number; endMin: number; days: number[] }) => {
    Haptics.selectionAsync();
    const pkgs = rules.appLimits.map((l) => l.packageName);
    const exists = rules.schedules.find((s) => s.id === preset.id);
    let nextSchedules: ScheduleRule[];
    if (exists) {
      nextSchedules = rules.schedules.map((s) =>
        s.id === preset.id ? { ...s, enabled: !s.enabled, packages: pkgs } : s
      );
    } else {
      nextSchedules = [...rules.schedules, { ...preset, packages: pkgs, enabled: true }];
    }
    await persistAll({ ...rules, schedules: nextSchedules }, user?.blocklist ?? []);
  };

  const schedulePresets = [
    { id: 'work_hours', name: 'Work Hours (09:00–17:00)', days: [1, 2, 3, 4, 5], startMin: 9 * 60, endMin: 17 * 60 },
    { id: 'bedtime', name: 'Bedtime Lock (22:30–07:00)', days: [0, 1, 2, 3, 4, 5, 6], startMin: 22 * 60 + 30, endMin: 7 * 60 },
  ];

  // Merge legacy string blocklist entries that don't yet have an appLimit entry.
  const displayedRules: AppLimitRule[] = [
    ...rules.appLimits,
    ...(user?.blocklist ?? [])
      .filter((b) => !rules.appLimits.some((l) => l.appName.toLowerCase() === b.toLowerCase() || l.packageName === b))
      .map((b) => {
        const matched = installedApps.find((a) => a.appName.toLowerCase() === b.toLowerCase());
        return {
          packageName: matched?.packageName ?? b,
          appName: matched?.appName ?? b,
          dailyLimitMin: 0,
          dailyOpenLimit: 0,
        };
      }),
  ];

  const filteredInstalled = installedApps.filter((a) =>
    a.appName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 120 }}>
        <Text style={[type.title, { color: c.text, marginBottom: space.xs }]}>Apps & Limits</Text>
        <Text style={{ color: c.muted, marginBottom: space.lg }}>
          Set daily time caps, open limits, schedules, and focus shields. Swipe an app left to remove.
        </Text>

        {Platform.OS === 'android' && (
          <Card style={{ marginBottom: space.xl }}>
            <Text style={[type.h2, { color: c.text, marginBottom: space.sm }]}>Android Blocking Setup</Text>
            {!perms.nativeAvailable ? (
              <Text style={{ color: c.muted, lineHeight: 20 }}>
                Running inside Expo Go. Install the Unplug Android APK build to enable native Usage Access, Accessibility blocking, and Overlays.
              </Text>
            ) : (
              <View style={{ gap: space.sm }}>
                {[
                  { label: 'Usage Access (Time & Opens)', ok: perms.usageAccess, onPress: openUsageAccessSettings },
                  { label: 'Accessibility Service (App Shield)', ok: perms.accessibility, onPress: openAccessibilitySettings },
                  { label: 'Display Over Apps (Lock Overlay)', ok: perms.overlay, onPress: openOverlaySettings },
                ].map((row) => (
                  <View key={row.label} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <Ionicons
                        name={row.ok ? 'checkmark-circle' : 'alert-circle-outline'}
                        size={20}
                        color={row.ok ? c.good : c.muted}
                      />
                      <Text style={{ color: c.text, fontWeight: '600', fontSize: 14, flex: 1 }}>{row.label}</Text>
                    </View>
                    <PressableScale
                      label={row.ok ? `${row.label} granted` : `Grant ${row.label}`}
                      onPress={row.onPress}
                      style={{
                        minHeight: 44,
                        paddingHorizontal: 14,
                        borderRadius: radius.sm,
                        backgroundColor: row.ok ? c.bg : c.primary,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ color: row.ok ? c.good : '#fff', fontWeight: '700', fontSize: 13 }}>
                        {row.ok ? 'Active' : 'Enable'}
                      </Text>
                    </PressableScale>
                  </View>
                ))}
              </View>
            )}
          </Card>
        )}

        <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.lg }}>
          <TextInput
            value={name}
            onChangeText={setName}
            onSubmitEditing={addManual}
            placeholder="Add app (e.g. Instagram)"
            placeholderTextColor={c.muted}
            accessibilityLabel="App name"
            style={{
              flex: 1,
              backgroundColor: c.card,
              color: c.text,
              borderRadius: radius.md,
              paddingHorizontal: space.lg,
              minHeight: 56,
              fontSize: 16,
            }}
          />
          <PressableScale
            onPress={addManual}
            label="Add app"
            style={{
              width: 56,
              height: 56,
              borderRadius: radius.md,
              backgroundColor: c.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="add" size={28} color="#fff" />
          </PressableScale>
          {installedApps.length > 0 && (
            <PressableScale
              onPress={() => setPickerOpen(true)}
              label="Browse installed apps"
              style={{
                width: 56,
                height: 56,
                borderRadius: radius.md,
                backgroundColor: c.accent,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="apps" size={24} color="#fff" />
            </PressableScale>
          )}
        </View>

        {displayedRules.length === 0 ? (
          <Empty title="Nothing blocked" hint="Add the distracting apps you want to cap or block." />
        ) : (
          displayedRules.map((item) => (
            <AppRuleRow
              key={item.packageName}
              item={item}
              usage={usageMap[item.packageName]}
              onCycleLimit={() => cycleLimit(item.packageName)}
              onCycleOpens={() => cycleOpens(item.packageName)}
              onRemove={() => removeRule(item)}
            />
          ))
        )}

        <Text style={[type.label, { color: c.muted, marginTop: space.xl, marginBottom: space.sm }]}>
          SCHEDULED BLOCKS
        </Text>
        <Card style={{ marginBottom: space.xl }}>
          <View style={{ gap: space.md }}>
            {schedulePresets.map((preset) => {
              const found = rules.schedules.find((s) => s.id === preset.id);
              const enabled = !!found?.enabled;
              return (
                <View key={preset.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
                  <View style={{ flex: 1, paddingRight: 12 }}>
                    <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{preset.name}</Text>
                    <Text style={{ color: c.muted, fontSize: 12 }}>
                      Locks your blocked apps automatically
                    </Text>
                  </View>
                  <Switch
                    value={enabled}
                    onValueChange={() => togglePresetSchedule(preset)}
                    trackColor={{ true: c.primary }}
                    accessibilityLabel={preset.name}
                  />
                </View>
              );
            })}
          </View>
        </Card>

        <Text style={[type.label, { color: c.muted, marginBottom: space.sm }]}>
          MINDLESS SCROLLING NUDGE
        </Text>
        <Card style={{ marginBottom: space.xl }}>
          <Text style={{ color: c.text, fontWeight: '600', marginBottom: space.sm }}>
            Send an awareness nudge after continuous use of:
          </Text>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {NUDGE_PRESETS.map((m) => {
              const selected = rules.nudgeThresholdMin === m;
              return (
                <View key={m} style={{ flex: 1 }}>
                  <PressableScale
                    label={`Nudge after ${m} minutes`}
                    onPress={() => persistAll({ ...rules, nudgeThresholdMin: m }, user?.blocklist ?? [])}
                    style={{
                      minHeight: 44,
                      borderRadius: radius.sm,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: selected ? c.primary : c.bg,
                    }}
                  >
                    <Text style={{ color: selected ? '#fff' : c.text, fontWeight: '700' }}>{m}m</Text>
                  </PressableScale>
                </View>
              );
            })}
          </View>
        </Card>

        <Button title={`Log out (${user?.name})`} tone="ghost" onPress={logout} />
      </ScrollView>

      <Modal visible={pickerOpen} animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <Screen>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md }}>
            <Text style={[type.h2, { color: c.text }]}>Choose Installed Apps</Text>
            <PressableScale
              label="Close app picker"
              onPress={() => setPickerOpen(false)}
              style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="close" size={26} color={c.text} />
            </PressableScale>
          </View>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search apps..."
            placeholderTextColor={c.muted}
            style={{
              backgroundColor: c.card,
              color: c.text,
              borderRadius: radius.md,
              paddingHorizontal: space.lg,
              minHeight: 50,
              marginBottom: space.md,
            }}
          />
          <ScrollView>
            {filteredInstalled.map((app) => {
              const added = displayedRules.some((r) => r.packageName === app.packageName);
              return (
                <Card key={app.packageName} style={{ marginBottom: space.sm, padding: space.md }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={{ color: c.text, fontWeight: '700' }}>{app.appName}</Text>
                      <Text style={{ color: c.muted, fontSize: 12 }}>{app.packageName}</Text>
                    </View>
                    <PressableScale
                      label={added ? `${app.appName} added` : `Add ${app.appName}`}
                      disabled={added}
                      onPress={() => addAppRule(app.appName, app.packageName)}
                      style={{
                        minHeight: 44,
                        paddingHorizontal: 14,
                        borderRadius: radius.sm,
                        backgroundColor: added ? c.bg : c.primary,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ color: added ? c.good : '#fff', fontWeight: '700' }}>
                        {added ? 'Added' : 'Block'}
                      </Text>
                    </PressableScale>
                  </View>
                </Card>
              );
            })}
          </ScrollView>
        </Screen>
      </Modal>
    </Screen>
  );
}

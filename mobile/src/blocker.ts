import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

export type InstalledApp = {
  packageName: string;
  appName: string;
};

export type AppUsageStat = {
  minutes: number;
  opens: number;
};

export type AppLimitRule = {
  packageName: string;
  appName: string;
  dailyLimitMin: number;
  dailyOpenLimit: number;
};

export type ScheduleRule = {
  id: string;
  name: string;
  days: number[];
  startMin: number;
  endMin: number;
  packages: string[];
  enabled: boolean;
};

export type BlockerRules = {
  appLimits: AppLimitRule[];
  schedules: ScheduleRule[];
  nudgeThresholdMin: number;
};

export type PermissionStatus = {
  nativeAvailable: boolean;
  usageAccess: boolean;
  accessibility: boolean;
  overlay: boolean;
};

export type BaselineAssessment = {
  baselineMinutes: number;
  dailyGoalMinutes: number;
  distractions: string[];
  assessmentDone: boolean;
};

type NativeBlockerType = {
  hasUsageAccess(): boolean;
  openUsageAccessSettings(): void;
  isAccessibilityEnabled(): boolean;
  openAccessibilitySettings(): void;
  hasOverlayPermission(): boolean;
  openOverlaySettings(): void;
  getInstalledApps(): Promise<InstalledApp[]>;
  getTodayAppUsage(): Promise<Record<string, AppUsageStat>>;
  getTodayTotalMinutes(): Promise<number>;
  syncPolicy(policyJson: string): boolean;
};

const NativeBlocker =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<NativeBlockerType>('UnplugBlocker')
    : null;

export const isNativeBlockerAvailable = !!NativeBlocker;

export function getPermissionStatus(): PermissionStatus {
  if (!NativeBlocker) {
    return { nativeAvailable: false, usageAccess: false, accessibility: false, overlay: false };
  }
  return {
    nativeAvailable: true,
    usageAccess: NativeBlocker.hasUsageAccess(),
    accessibility: NativeBlocker.isAccessibilityEnabled(),
    overlay: NativeBlocker.hasOverlayPermission(),
  };
}

export function openUsageAccessSettings() {
  NativeBlocker?.openUsageAccessSettings();
}

export function openAccessibilitySettings() {
  NativeBlocker?.openAccessibilitySettings();
}

export function openOverlaySettings() {
  NativeBlocker?.openOverlaySettings();
}

export async function getInstalledApps(): Promise<InstalledApp[]> {
  if (!NativeBlocker) return [];
  try {
    return await NativeBlocker.getInstalledApps();
  } catch {
    return [];
  }
}

export async function getTodayAppUsage(): Promise<Record<string, AppUsageStat>> {
  if (!NativeBlocker) return {};
  try {
    return await NativeBlocker.getTodayAppUsage();
  } catch {
    return {};
  }
}

export async function getTodayTotalMinutes(): Promise<number | null> {
  if (!NativeBlocker || !NativeBlocker.hasUsageAccess()) return null;
  try {
    return await NativeBlocker.getTodayTotalMinutes();
  } catch {
    return null;
  }
}

export function syncNativePolicy(
  rules: BlockerRules,
  blocklistNames: string[],
  installedApps: InstalledApp[],
  session?: { active: boolean; endsAt: number; beast: boolean } | null
) {
  if (!NativeBlocker) return false;
  const nameToPkg = new Map(installedApps.map((a) => [a.appName.toLowerCase(), a.packageName]));
  const pkgSet = new Set<string>(rules.appLimits.map((l) => l.packageName));
  for (const name of blocklistNames) {
    const matched = nameToPkg.get(name.toLowerCase());
    if (matched) pkgSet.add(matched);
    if (name.includes('.')) pkgSet.add(name);
  }
  const packages = Array.from(pkgSet);
  const payload = {
    blockedPackages: packages,
    appLimits: rules.appLimits,
    schedules: rules.schedules,
    nudgeThresholdMin: rules.nudgeThresholdMin || 15,
    session: session?.active
      ? { active: true, endsAt: session.endsAt, beast: session.beast, packages }
      : { active: false, endsAt: 0, beast: false, packages: [] },
  };
  try {
    return NativeBlocker.syncPolicy(JSON.stringify(payload));
  } catch {
    return false;
  }
}

const RULES_KEY = 'blocker_rules';
const ASSESSMENT_KEY = 'baseline_assessment';

export const DEFAULT_RULES: BlockerRules = {
  appLimits: [],
  schedules: [],
  nudgeThresholdMin: 15,
};

export const rulesStore = {
  load: async (): Promise<BlockerRules> => {
    try {
      const raw = await AsyncStorage.getItem(RULES_KEY);
      if (!raw) return DEFAULT_RULES;
      return { ...DEFAULT_RULES, ...JSON.parse(raw) };
    } catch {
      return DEFAULT_RULES;
    }
  },
  save: async (rules: BlockerRules) => {
    await AsyncStorage.setItem(RULES_KEY, JSON.stringify(rules));
  },
};

export const assessmentStore = {
  load: async (): Promise<BaselineAssessment | null> => {
    try {
      const raw = await AsyncStorage.getItem(ASSESSMENT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  save: async (data: BaselineAssessment) => {
    await AsyncStorage.setItem(ASSESSMENT_KEY, JSON.stringify(data));
  },
  clear: () => AsyncStorage.removeItem(ASSESSMENT_KEY),
};

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

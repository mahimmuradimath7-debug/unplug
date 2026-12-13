import { useColorScheme } from 'react-native';

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 12, md: 16, lg: 24 };
const dark = { bg: '#0A0D1F', card: '#141935', text: '#F5F6FF', muted: '#9AA3C7', line: '#252C55', primary: '#6C63FF', accent: '#19D3B0', good: '#34D399', bad: '#FB7185' };
const light = { bg: '#F6F7FB', card: '#FFFFFF', text: '#0B1030', muted: '#555C80', line: '#E3E6F2', primary: '#4F46E5', accent: '#0B7F6B', good: '#047857', bad: '#BE123C' };
export type Colors = typeof dark;
export const type = {
  title: { fontSize: 34, fontWeight: '800' as const, letterSpacing: -0.5 },
  h2: { fontSize: 20, fontWeight: '700' as const },
  body: { fontSize: 16, fontWeight: '400' as const },
  label: { fontSize: 13, fontWeight: '600' as const },
  timer: { fontSize: 64, fontWeight: '800' as const, fontVariant: ['tabular-nums' as const] },
};
export const shadow = { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 4 };
export function useTheme() {
  const s = useColorScheme();
  const isDark = s !== 'light';
  return { c: (isDark ? dark : light) as Colors, isDark };
}

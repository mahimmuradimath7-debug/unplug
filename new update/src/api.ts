import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from './config';

export class ApiError extends Error {
  status: number;
  constructor(m: string, s: number) { super(m); this.status = s; }
}
export const store = {
  get: () => AsyncStorage.getItem('token'),
  set: (t: string) => AsyncStorage.setItem('token', t),
  clear: () => AsyncStorage.removeItem('token'),
};

export async function api<T = any>(path: string, method = 'GET', body?: unknown, timeout = 10000): Promise<T> {
  const token = await store.get();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(API_URL + path, {
      method, signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(data.error || 'Something went wrong', res.status);
    return data as T;
  } catch (e: any) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(e?.name === 'AbortError' ? 'Request timed out' : 'No connection', 0);
  } finally { clearTimeout(timer); }
}

// Offline queue: finished sessions that could not be sent are retried later.
const QKEY = 'finishQueue';
export async function queueFinish(id: string, completed: boolean) {
  const q = JSON.parse((await AsyncStorage.getItem(QKEY)) || '[]');
  q.push({ id, completed });
  await AsyncStorage.setItem(QKEY, JSON.stringify(q));
}
export async function flushQueue() {
  const q: { id: string; completed: boolean }[] = JSON.parse((await AsyncStorage.getItem(QKEY)) || '[]');
  const left = [];
  for (const j of q) {
    try { await api(`/api/sessions/${j.id}/finish`, 'POST', { completed: j.completed }); }
    catch (e) { if (!(e instanceof ApiError) || e.status === 0) left.push(j); }
  }
  await AsyncStorage.setItem(QKEY, JSON.stringify(left));
}

// Active session persisted by timestamps, so it survives lock / background / app kill.
export type Active = { id: string; endsAt: number; minutes: number; beast: boolean; startedLocal: number };
export const activeStore = {
  save: (a: Active) => AsyncStorage.setItem('active', JSON.stringify(a)),
  load: async (): Promise<Active | null> => JSON.parse((await AsyncStorage.getItem('active')) || 'null'),
  clear: () => AsyncStorage.removeItem('active'),
};

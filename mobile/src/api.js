import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from './config';

export const store = {
  get: () => AsyncStorage.getItem('token'),
  set: (t) => AsyncStorage.setItem('token', t),
  clear: () => AsyncStorage.removeItem('token'),
};

export async function api(path, method = 'GET', body) {
  const token = await store.get();
  const res = await fetch(API_URL + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

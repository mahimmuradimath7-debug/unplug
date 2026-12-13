import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { api, store } from '../api';
import { C } from '../theme';

export default function Auth({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      const r = await api(`/api/auth/${mode}`, 'POST', { name, email, password });
      await store.set(r.token);
      onAuth(r.user);
    } catch (e) {
      Alert.alert('Oops', e.message);
    }
    setBusy(false);
  };

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Text style={s.logo}>Unplug</Text>
      <Text style={s.tag}>Put the phone down. Get your life back.</Text>
      {mode === 'register' && <TextInput style={s.input} placeholder="Name" placeholderTextColor={C.muted} value={name} onChangeText={setName} />}
      <TextInput style={s.input} placeholder="Email" placeholderTextColor={C.muted} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={s.input} placeholder="Password" placeholderTextColor={C.muted} secureTextEntry value={password} onChangeText={setPassword} />
      <TouchableOpacity style={s.btn} onPress={submit} disabled={busy}>
        <Text style={s.btnText}>{busy ? '...' : mode === 'login' ? 'Log in' : 'Create account'}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => setMode(mode === 'login' ? 'register' : 'login')}>
        <Text style={s.link}>{mode === 'login' ? 'New here? Sign up' : 'Have an account? Log in'}</Text>
      </TouchableOpacity>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, justifyContent: 'center', padding: 24 },
  logo: { color: C.text, fontSize: 44, fontWeight: '800', textAlign: 'center' },
  tag: { color: C.muted, textAlign: 'center', marginBottom: 32, marginTop: 6 },
  input: { backgroundColor: C.card, color: C.text, padding: 14, borderRadius: 12, marginBottom: 12 },
  btn: { backgroundColor: C.primary, padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 4 },
  btnText: { color: C.text, fontWeight: '700', fontSize: 16 },
  link: { color: C.accent, textAlign: 'center', marginTop: 18 },
});

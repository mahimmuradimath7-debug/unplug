import React, { createContext, useContext } from 'react';

export type User = { id: string; name: string; email: string; coins: number; streak: number; level: number; intention: string; blocklist: string[] };
type Ctx = { user: User | null; setUser: (u: User | null) => void; logout: () => void };
export const AuthCtx = createContext<Ctx>({ user: null, setUser: () => {}, logout: () => {} });
export const useAuth = () => useContext(AuthCtx);

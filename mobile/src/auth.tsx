import React, { createContext, useContext } from 'react';

export type User = {
  id: string;
  name: string;
  email: string;
  coins: number;
  xp?: number;
  tier?: string;
  streak: number;
  level: number;
  timezone?: string;
  intention: string;
  blocklist: string[];
  dailyGoalMinutes?: number;
  baselineMinutes?: number;
  distractions?: string[];
  assessmentDone?: boolean;
  nudgeThresholdMin?: number;
};

type Ctx = {
  user: User | null;
  setUser: (u: User | null) => void;
  logout: () => void;
  completeOnboarding: () => Promise<void>;
};

export const AuthCtx = createContext<Ctx>({
  user: null,
  setUser: () => {},
  logout: () => {},
  completeOnboarding: async () => {},
});

export const useAuth = () => useContext(AuthCtx);

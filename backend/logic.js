const crypto = require('crypto');

const TIERS = [
  { name: 'Obsidian', minXp: 3000 },
  { name: 'Platinum', minXp: 1500 },
  { name: 'Gold', minXp: 600 },
  { name: 'Silver', minXp: 200 },
  { name: 'Bronze', minXp: 0 },
];

const BADGE_CATALOG = [
  { id: 'first_focus', title: 'First Unplug', description: 'Complete your first focus session', icon: 'sparkles' },
  { id: 'beast_tamer', title: 'Beast Tamer', description: 'Finish a strict Beast Mode session', icon: 'flash' },
  { id: 'streak_3', title: '3-Day Streak', description: 'Focus 3 days in a row', icon: 'flame' },
  { id: 'streak_7', title: 'Week Warrior', description: 'Reach a 7-day focus streak', icon: 'ribbon' },
  { id: 'century_focus', title: '100-Minute Club', description: 'Log 100 total focus minutes', icon: 'timer' },
  { id: 'high_roller', title: 'High Conviction', description: 'Win a coin-staked focus session', icon: 'shield-checkmark' },
];

const REWARD_CATALOG = [
  { id: 'perk_wellness', title: 'Meditation Audio Pack', partner: 'Unplug Wellness', cost: 100, description: 'Unlock guided deep-focus breathwork tracks.' },
  { id: 'perk_streak', title: 'Streak Freeze Pass', partner: 'Unplug Club', cost: 180, description: 'Redeemable code for one streak protection token.' },
  { id: 'perk_coffee', title: 'Focus Café 20% Perk (Code)', partner: 'Partner Perk', cost: 250, description: 'Sample partner discount voucher generated on redemption.' },
  { id: 'perk_fitness', title: '7-Day Fitness Trial Pass', partner: 'Partner Wellness', cost: 400, description: 'Sample fitness partner pass code unlocked via XP & coins.' },
];

function safeTimeZone(tz) {
  if (!tz || typeof tz !== 'string') return 'UTC';
  try {
    Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return 'UTC';
  }
}

/**
 * Formats a timestamp/Date as YYYY-MM-DD in the user's IANA timezone.
 */
function dayInTz(input = Date.now(), tz = 'UTC') {
  const safeTz = safeTimeZone(tz);
  const d = input instanceof Date ? input : new Date(input);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/**
 * Computes the calendar day immediately prior to YYYY-MM-DD without DST drift.
 */
function prevCalendarDay(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  return dt.toISOString().slice(0, 10);
}

function tierForXp(xp) {
  const found = TIERS.find((t) => xp >= t.minXp);
  return found ? found.name : 'Bronze';
}

function levelForCoins(coins) {
  return Math.floor((coins || 0) / 100) + 1;
}

/**
 * Updates daily streak using the user's local calendar day.
 */
function nextStreak(currentStreak, lastActiveDay, todayYmd) {
  if (lastActiveDay === todayYmd) return currentStreak || 1;
  const yesterday = prevCalendarDay(todayYmd);
  return lastActiveDay === yesterday ? (currentStreak || 0) + 1 : 1;
}

/**
 * Pure timestamp-based remaining seconds helper (shared logic verified by tests).
 */
function computeRemainingSeconds(endsAtMs, nowMs = Date.now()) {
  return Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000));
}

function calculateSessionReward(minutes, mode, stakeCoins = 0) {
  const mult = mode === 'beast' ? 2 : 1;
  const baseCoins = minutes * mult;
  const stakeBonus = stakeCoins > 0 ? stakeCoins * 2 : 0;
  const xpGain = minutes * (mode === 'beast' ? 3 : 2);
  return { baseCoins, stakeBonus, totalCoinsAwarded: baseCoins + stakeBonus, xpGain };
}

function makeInviteCode() {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

module.exports = {
  TIERS,
  BADGE_CATALOG,
  REWARD_CATALOG,
  safeTimeZone,
  dayInTz,
  prevCalendarDay,
  tierForXp,
  levelForCoins,
  nextStreak,
  computeRemainingSeconds,
  calculateSessionReward,
  makeInviteCode,
};

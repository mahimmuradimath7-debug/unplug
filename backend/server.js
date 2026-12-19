const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { rateLimit } = require('express-rate-limit');
const { z } = require('zod');
const { openDatabase } = require('./db');
const {
  BADGE_CATALOG,
  REWARD_CATALOG,
  calculateSessionReward,
  dayInTz,
  levelForCoins,
  makeInviteCode,
  nextStreak,
  prevCalendarDay,
  safeTimeZone,
  tierForXp,
} = require('./logic');

function parseOr400(schema, body, res) {
  const parsed = schema.safeParse(body || {});
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    res.status(400).json({ error: first?.message || 'Invalid request data' });
    return null;
  }
  return parsed.data;
}

function publicUser(u) {
  let blocklist = [];
  let distractions = [];
  try { blocklist = JSON.parse(u.blocklistJson || '[]'); } catch {}
  try { distractions = JSON.parse(u.distractionsJson || '[]'); } catch {}
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    coins: u.coins,
    xp: u.xp || 0,
    tier: tierForXp(u.xp || 0),
    streak: u.streak,
    level: levelForCoins(u.coins),
    timezone: u.timezone || 'UTC',
    intention: u.intention || '',
    blocklist,
    dailyGoalMinutes: u.dailyGoalMinutes || 120,
    baselineMinutes: u.baselineMinutes || 240,
    distractions,
    assessmentDone: !!u.assessmentDone,
    nudgeThresholdMin: u.nudgeThresholdMin || 15,
  };
}

function createApp(options = {}) {
  const SECRET = options.jwtSecret || process.env.JWT_SECRET || 'dev-secret-change-me';
  const db = openDatabase(options.dbPath);

  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '256kb' }));

  const isTest = process.env.NODE_ENV === 'test' || options.disableRateLimit;
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: isTest ? 10000 : 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again in a moment.' },
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: isTest ? 10000 : 40,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many auth attempts. Please wait a few minutes.' },
  });
  app.use('/api', apiLimiter);

  function auth(req, res, next) {
    const h = req.headers.authorization || '';
    try {
      req.uid = jwt.verify(h.replace('Bearer ', ''), SECRET).uid;
      next();
    } catch {
      res.status(401).json({ error: 'Unauthorized' });
    }
  }

  const signToken = (u) => jwt.sign({ uid: u.id }, SECRET, { expiresIn: '30d' });

  function getUser(uid) {
    return db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
  }

  function unlockBadge(uid, badgeId) {
    db.prepare('INSERT OR IGNORE INTO badges (uid, badgeId, unlockedAt) VALUES (?, ?, ?)').run(uid, badgeId, Date.now());
  }

  function evaluateBadges(uid) {
    const u = getUser(uid);
    if (!u) return;
    const completedCount = db.prepare("SELECT COUNT(*) AS c FROM sessions WHERE uid = ? AND status = 'completed'").get(uid).c;
    const totalMinutes = db.prepare("SELECT COALESCE(SUM(minutes), 0) AS m FROM sessions WHERE uid = ? AND status = 'completed'").get(uid).m;
    const beastDone = db.prepare("SELECT COUNT(*) AS c FROM sessions WHERE uid = ? AND status = 'completed' AND mode = 'beast'").get(uid).c;
    const stakeWon = db.prepare("SELECT COUNT(*) AS c FROM sessions WHERE uid = ? AND status = 'completed' AND stakeCoins > 0").get(uid).c;

    if (completedCount >= 1) unlockBadge(uid, 'first_focus');
    if (beastDone >= 1) unlockBadge(uid, 'beast_tamer');
    if (u.streak >= 3) unlockBadge(uid, 'streak_3');
    if (u.streak >= 7) unlockBadge(uid, 'streak_7');
    if (totalMinutes >= 100) unlockBadge(uid, 'century_focus');
    if (stakeWon >= 1) unlockBadge(uid, 'high_roller');
  }

  // --- Auth ---
  const registerSchema = z.object({
    name: z.string().trim().min(1, 'Name is required').max(60),
    email: z.string().trim().email('Enter a valid email').max(120),
    password: z.string().min(6, 'Password must be at least 6 characters').max(128),
    timezone: z.string().max(64).optional(),
  });

  app.post('/api/auth/register', authLimiter, (req, res) => {
    const body = parseOr400(registerSchema, req.body, res);
    if (!body) return;
    const email = body.email.toLowerCase();
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
      return res.status(409).json({ error: 'Email already registered' });
    }
    const id = crypto.randomUUID();
    const tz = safeTimeZone(body.timezone);
    db.prepare(`
      INSERT INTO users (id, name, email, hash, timezone, createdAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, body.name, email, bcrypt.hashSync(body.password, 10), tz, Date.now());
    const user = getUser(id);
    res.json({ token: signToken(user), user: publicUser(user) });
  });

  const loginSchema = z.object({
    email: z.string().trim().email('Enter a valid email'),
    password: z.string().min(1, 'Password is required'),
    timezone: z.string().max(64).optional(),
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const body = parseOr400(loginSchema, req.body, res);
    if (!body) return;
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(body.email.toLowerCase());
    if (!user || !bcrypt.compareSync(body.password, user.hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if (body.timezone) {
      db.prepare('UPDATE users SET timezone = ? WHERE id = ?').run(safeTimeZone(body.timezone), user.id);
    }
    const updated = getUser(user.id);
    res.json({ token: signToken(updated), user: publicUser(updated) });
  });

  // --- Profile & Onboarding Baseline Assessment ---
  app.get('/api/me', auth, (req, res) => {
    const u = getUser(req.uid);
    if (!u) return res.status(404).json({ error: 'Not found' });
    res.json(publicUser(u));
  });

  const updateMeSchema = z.object({
    intention: z.string().max(200).optional(),
    blocklist: z.array(z.string().max(120)).max(80).optional(),
    timezone: z.string().max(64).optional(),
    dailyGoalMinutes: z.number().int().min(15).max(720).optional(),
    baselineMinutes: z.number().int().min(15).max(1440).optional(),
    distractions: z.array(z.string().max(60)).max(20).optional(),
    assessmentDone: z.boolean().optional(),
    nudgeThresholdMin: z.number().int().min(5).max(120).optional(),
  });

  app.put('/api/me', auth, (req, res) => {
    const body = parseOr400(updateMeSchema, req.body, res);
    if (!body) return;
    const u = getUser(req.uid);
    if (!u) return res.status(404).json({ error: 'Not found' });

    db.prepare(`
      UPDATE users SET
        intention = COALESCE(@intention, intention),
        blocklistJson = COALESCE(@blocklistJson, blocklistJson),
        timezone = COALESCE(@timezone, timezone),
        dailyGoalMinutes = COALESCE(@dailyGoalMinutes, dailyGoalMinutes),
        baselineMinutes = COALESCE(@baselineMinutes, baselineMinutes),
        distractionsJson = COALESCE(@distractionsJson, distractionsJson),
        assessmentDone = COALESCE(@assessmentDone, assessmentDone),
        nudgeThresholdMin = COALESCE(@nudgeThresholdMin, nudgeThresholdMin)
      WHERE id = @uid
    `).run({
      uid: req.uid,
      intention: body.intention ?? null,
      blocklistJson: body.blocklist ? JSON.stringify(body.blocklist) : null,
      timezone: body.timezone ? safeTimeZone(body.timezone) : null,
      dailyGoalMinutes: body.dailyGoalMinutes ?? null,
      baselineMinutes: body.baselineMinutes ?? null,
      distractionsJson: body.distractions ? JSON.stringify(body.distractions) : null,
      assessmentDone: body.assessmentDone === undefined ? null : (body.assessmentDone ? 1 : 0),
      nudgeThresholdMin: body.nudgeThresholdMin ?? null,
    });
    res.json(publicUser(getUser(req.uid)));
  });

  // --- Blocking Rules (App Limits, Daily Open Caps, Schedules, Nudges) ---
  app.get('/api/rules', auth, (req, res) => {
    const u = getUser(req.uid);
    if (!u) return res.status(404).json({ error: 'Not found' });
    const appLimits = db.prepare('SELECT packageName, appName, dailyLimitMin, dailyOpenLimit FROM app_limits WHERE uid = ?').all(req.uid);
    const schedules = db.prepare('SELECT id, name, daysJson, startMin, endMin, packagesJson, enabled FROM schedules WHERE uid = ?').all(req.uid).map((s) => ({
      id: s.id,
      name: s.name,
      days: JSON.parse(s.daysJson || '[]'),
      startMin: s.startMin,
      endMin: s.endMin,
      packages: JSON.parse(s.packagesJson || '[]'),
      enabled: !!s.enabled,
    }));
    res.json({ appLimits, schedules, nudgeThresholdMin: u.nudgeThresholdMin || 15 });
  });

  const rulesSchema = z.object({
    appLimits: z.array(z.object({
      packageName: z.string().min(1).max(200),
      appName: z.string().min(1).max(120),
      dailyLimitMin: z.number().int().min(0).max(1440),
      dailyOpenLimit: z.number().int().min(0).max(500),
    })).max(80).optional(),
    schedules: z.array(z.object({
      id: z.string().min(1).max(80),
      name: z.string().min(1).max(80),
      days: z.array(z.number().int().min(0).max(6)).max(7),
      startMin: z.number().int().min(0).max(1439),
      endMin: z.number().int().min(0).max(1439),
      packages: z.array(z.string().min(1).max(200)).max(80),
      enabled: z.boolean(),
    })).max(30).optional(),
    nudgeThresholdMin: z.number().int().min(5).max(120).optional(),
  });

  app.put('/api/rules', auth, (req, res) => {
    const body = parseOr400(rulesSchema, req.body, res);
    if (!body) return;
    db.transaction(() => {
      if (body.appLimits) {
        db.prepare('DELETE FROM app_limits WHERE uid = ?').run(req.uid);
        const ins = db.prepare('INSERT INTO app_limits (uid, packageName, appName, dailyLimitMin, dailyOpenLimit) VALUES (?, ?, ?, ?, ?)');
        for (const l of body.appLimits) ins.run(req.uid, l.packageName, l.appName, l.dailyLimitMin, l.dailyOpenLimit);
      }
      if (body.schedules) {
        db.prepare('DELETE FROM schedules WHERE uid = ?').run(req.uid);
        const insS = db.prepare('INSERT INTO schedules (id, uid, name, daysJson, startMin, endMin, packagesJson, enabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        for (const s of body.schedules) insS.run(s.id, req.uid, s.name, JSON.stringify(s.days), s.startMin, s.endMin, JSON.stringify(s.packages), s.enabled ? 1 : 0);
      }
      if (body.nudgeThresholdMin !== undefined) {
        db.prepare('UPDATE users SET nudgeThresholdMin = ? WHERE id = ?').run(body.nudgeThresholdMin, req.uid);
      }
    })();
    res.json({ ok: true });
  });

  // --- Focus Sessions (Validated, Idempotent, Timezone-Aware, Optional Coin Stake) ---
  const startSessionSchema = z.object({
    minutes: z.number().int().min(1, 'Duration must be 1 to 480 minutes').max(480, 'Duration cannot exceed 480 minutes'),
    mode: z.enum(['normal', 'beast']).default('normal'),
    stakeCoins: z.number().int().min(0).max(500).optional().default(0),
    groupId: z.string().max(80).optional(),
  });

  app.post('/api/sessions/start', auth, (req, res) => {
    const body = parseOr400(startSessionSchema, req.body, res);
    if (!body) return;
    const u = getUser(req.uid);
    if (!u) return res.status(404).json({ error: 'Not found' });
    if (body.stakeCoins > u.coins) {
      return res.status(400).json({ error: 'Not enough coins for that stake' });
    }

    const now = Date.now();
    const s = {
      id: crypto.randomUUID(),
      uid: req.uid,
      minutes: body.minutes,
      mode: body.mode,
      status: 'active',
      startedAt: now,
      endsAt: now + body.minutes * 60000,
      date: dayInTz(now, u.timezone),
      coins: 0,
      xp: 0,
      stakeCoins: body.stakeCoins,
      groupId: body.groupId || null,
    };

    db.transaction(() => {
      if (body.stakeCoins > 0) {
        db.prepare('UPDATE users SET coins = coins - ? WHERE id = ?').run(body.stakeCoins, req.uid);
      }
      db.prepare(`
        INSERT INTO sessions (id, uid, minutes, mode, status, startedAt, endsAt, date, coins, xp, stakeCoins, groupId)
        VALUES (@id, @uid, @minutes, @mode, @status, @startedAt, @endsAt, @date, @coins, @xp, @stakeCoins, @groupId)
      `).run(s);
    })();
    res.json(s);
  });

  const finishSessionSchema = z.object({
    completed: z.boolean().optional(),
  });

  app.post('/api/sessions/:id/finish', auth, (req, res) => {
    const body = parseOr400(finishSessionSchema, req.body, res);
    if (!body) return;

    const s = db.prepare('SELECT * FROM sessions WHERE id = ? AND uid = ?').get(req.params.id, req.uid);
    if (!s) return res.status(404).json({ error: 'Session not found' });

    const u = getUser(req.uid);
    if (!u) return res.status(404).json({ error: 'User not found' });

    // Idempotent: safe for offline retry queue re-delivery.
    if (s.status !== 'active') {
      return res.json({ session: s, user: publicUser(u), idempotent: true });
    }

    const now = Date.now();
    const elapsedMin = (now - s.startedAt) / 60000;
    const completed = !!body.completed && elapsedMin >= s.minutes * 0.9;
    const nextStatus = completed ? 'completed' : 'failed';

    let coinsAwarded = 0;
    let xpAwarded = 0;
    let updatedStreak = u.streak;
    let updatedLastActive = u.lastActive;

    if (completed) {
      const reward = calculateSessionReward(s.minutes, s.mode, s.stakeCoins || 0);
      coinsAwarded = reward.totalCoinsAwarded;
      xpAwarded = reward.xpGain;
      const today = dayInTz(now, u.timezone);
      updatedStreak = nextStreak(u.streak, u.lastActive, today);
      updatedLastActive = today;
    }

    db.transaction(() => {
      db.prepare('UPDATE sessions SET status = ?, coins = ?, xp = ? WHERE id = ?').run(nextStatus, coinsAwarded, xpAwarded, s.id);
      if (completed) {
        db.prepare('UPDATE users SET coins = coins + ?, xp = xp + ?, streak = ?, lastActive = ? WHERE id = ?')
          .run(coinsAwarded, xpAwarded, updatedStreak, updatedLastActive, req.uid);
      }
    })();

    if (completed) evaluateBadges(req.uid);

    const updatedSession = db.prepare('SELECT * FROM sessions WHERE id = ?').get(s.id);
    const updatedUser = publicUser(getUser(req.uid));
    res.json({ session: updatedSession, user: updatedUser });
  });

  // --- Stats ---
  app.get('/api/stats', auth, (req, res) => {
    const u = getUser(req.uid);
    if (!u) return res.status(404).json({ error: 'Not found' });
    const today = dayInTz(Date.now(), u.timezone);
    const days = [today];
    for (let i = 0; i < 6; i++) days.unshift(prevCalendarDay(days[0]));

    const mine = db.prepare("SELECT minutes, date FROM sessions WHERE uid = ? AND status = 'completed'").all(req.uid);
    const failed = db.prepare("SELECT COUNT(*) AS c FROM sessions WHERE uid = ? AND status = 'failed'").get(req.uid).c;
    const last7 = days.map((d) => ({
      date: d,
      minutes: mine.filter((s) => s.date === d).reduce((a, s) => a + s.minutes, 0),
    }));

    res.json({
      totalMinutes: mine.reduce((a, s) => a + s.minutes, 0),
      sessions: mine.length,
      failed,
      last7,
    });
  });

  // --- Gamification: Quests, Badges, Rewards ---
  app.get('/api/gamification', auth, (req, res) => {
    const u = getUser(req.uid);
    if (!u) return res.status(404).json({ error: 'Not found' });
    const today = dayInTz(Date.now(), u.timezone);

    const todayCompleted = db.prepare("SELECT COUNT(*) AS c FROM sessions WHERE uid = ? AND status = 'completed' AND date = ?").get(req.uid, today).c;
    const beastCompleted = db.prepare("SELECT COUNT(*) AS c FROM sessions WHERE uid = ? AND status = 'completed' AND mode = 'beast'").get(req.uid).c;
    const totalMinutes = db.prepare("SELECT COALESCE(SUM(minutes), 0) AS m FROM sessions WHERE uid = ? AND status = 'completed'").get(req.uid).m;

    const quests = [
      { id: 'q_daily', title: 'Daily Focus', description: 'Complete 1 focus session today', progress: Math.min(1, todayCompleted), target: 1, rewardXp: 30 },
      { id: 'q_beast', title: 'Beast Mode', description: 'Finish 1 strict Beast Mode session', progress: Math.min(1, beastCompleted), target: 1, rewardXp: 60 },
      { id: 'q_streak', title: 'Streak Builder', description: 'Reach a 3-day focus streak', progress: Math.min(3, u.streak), target: 3, rewardXp: 90 },
      { id: 'q_deep', title: 'Deep Work', description: 'Log 120 total focus minutes', progress: Math.min(120, totalMinutes), target: 120, rewardXp: 150 },
    ];

    const unlockedRows = db.prepare('SELECT badgeId, unlockedAt FROM badges WHERE uid = ?').all(req.uid);
    const unlockedMap = new Map(unlockedRows.map((r) => [r.badgeId, r.unlockedAt]));
    const badges = BADGE_CATALOG.map((b) => ({
      ...b,
      unlocked: unlockedMap.has(b.id),
      unlockedAt: unlockedMap.get(b.id) || null,
    }));

    const redemptions = db.prepare('SELECT id, rewardId, title, cost, code, createdAt FROM redemptions WHERE uid = ? ORDER BY createdAt DESC').all(req.uid);
    res.json({
      xp: u.xp || 0,
      tier: tierForXp(u.xp || 0),
      coins: u.coins,
      quests,
      badges,
      rewards: REWARD_CATALOG,
      redemptions,
    });
  });

  app.post('/api/rewards/:id/redeem', auth, (req, res) => {
    const reward = REWARD_CATALOG.find((r) => r.id === req.params.id);
    if (!reward) return res.status(404).json({ error: 'Reward not found' });
    const u = getUser(req.uid);
    if (!u) return res.status(404).json({ error: 'User not found' });
    if (u.coins < reward.cost) return res.status(400).json({ error: `Need ${reward.cost} coins to redeem` });

    const entry = {
      id: crypto.randomUUID(),
      uid: req.uid,
      rewardId: reward.id,
      title: reward.title,
      cost: reward.cost,
      code: `UNPLUG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      createdAt: Date.now(),
    };

    db.transaction(() => {
      db.prepare('UPDATE users SET coins = coins - ? WHERE id = ?').run(reward.cost, req.uid);
      db.prepare('INSERT INTO redemptions (id, uid, rewardId, title, cost, code, createdAt) VALUES (@id, @uid, @rewardId, @title, @cost, @code, @createdAt)').run(entry);
    })();

    res.json({ redemption: entry, user: publicUser(getUser(req.uid)) });
  });

  // --- Tiered Weekly Leaderboard ---
  app.get('/api/leaderboard', auth, (req, res) => {
    const u = getUser(req.uid);
    const today = dayInTz(Date.now(), u?.timezone || 'UTC');
    let since = today;
    for (let i = 0; i < 6; i++) since = prevCalendarDay(since);

    const rows = db.prepare(`
      SELECT u.id, u.name, u.streak, u.xp,
        COALESCE(SUM(CASE WHEN s.status = 'completed' AND s.date >= ? THEN s.minutes ELSE 0 END), 0) AS minutes
      FROM users u
      LEFT JOIN sessions s ON s.uid = u.id
      GROUP BY u.id
      ORDER BY minutes DESC, u.xp DESC
      LIMIT 20
    `).all(since);

    res.json(rows.map((r, i) => ({
      id: r.id,
      name: r.name,
      streak: r.streak,
      xp: r.xp || 0,
      tier: tierForXp(r.xp || 0),
      minutes: r.minutes,
      rank: i + 1,
      you: r.id === req.uid,
    })));
  });

  // --- Friend & Family Groups ---
  app.get('/api/groups', auth, (req, res) => {
    const u = getUser(req.uid);
    const today = dayInTz(Date.now(), u?.timezone || 'UTC');
    let since = today;
    for (let i = 0; i < 6; i++) since = prevCalendarDay(since);

    const myGroups = db.prepare(`
      SELECT g.* FROM groups g
      JOIN group_members gm ON gm.groupId = g.id
      WHERE gm.uid = ?
      ORDER BY g.createdAt DESC
    `).all(req.uid);

    const now = Date.now();
    const enriched = myGroups.map((g) => {
      const members = db.prepare(`
        SELECT u.id, u.name, u.streak, u.xp,
          COALESCE(SUM(CASE WHEN s.status = 'completed' AND s.date >= ? THEN s.minutes ELSE 0 END), 0) AS minutes
        FROM group_members gm
        JOIN users u ON u.id = gm.uid
        LEFT JOIN sessions s ON s.uid = u.id
        WHERE gm.groupId = ?
        GROUP BY u.id
        ORDER BY minutes DESC
      `).all(since, g.id).map((m) => ({ ...m, tier: tierForXp(m.xp || 0), you: m.id === req.uid }));

      const activeSession = db.prepare('SELECT * FROM group_sessions WHERE groupId = ? AND endsAt > ? ORDER BY startedAt DESC LIMIT 1').get(g.id, now) || null;
      return { ...g, members, activeSession };
    });

    res.json(enriched);
  });

  const groupCreateSchema = z.object({ name: z.string().trim().min(2, 'Group name too short').max(40) });

  app.post('/api/groups', auth, (req, res) => {
    const body = parseOr400(groupCreateSchema, req.body, res);
    if (!body) return;
    const id = crypto.randomUUID();
    const inviteCode = makeInviteCode();
    const now = Date.now();
    db.transaction(() => {
      db.prepare('INSERT INTO groups (id, name, inviteCode, ownerId, createdAt) VALUES (?, ?, ?, ?, ?)').run(id, body.name, inviteCode, req.uid, now);
      db.prepare('INSERT INTO group_members (groupId, uid, joinedAt) VALUES (?, ?, ?)').run(id, req.uid, now);
    })();
    res.json({ id, name: body.name, inviteCode, ownerId: req.uid, createdAt: now });
  });

  const groupJoinSchema = z.object({ inviteCode: z.string().trim().min(4).max(12) });

  app.post('/api/groups/join', auth, (req, res) => {
    const body = parseOr400(groupJoinSchema, req.body, res);
    if (!body) return;
    const group = db.prepare('SELECT * FROM groups WHERE inviteCode = ?').get(body.inviteCode.toUpperCase());
    if (!group) return res.status(404).json({ error: 'Invite code not found' });
    db.prepare('INSERT OR IGNORE INTO group_members (groupId, uid, joinedAt) VALUES (?, ?, ?)').run(group.id, req.uid, Date.now());
    res.json(group);
  });

  const groupSessionSchema = z.object({
    minutes: z.number().int().min(5).max(180).default(25),
    mode: z.enum(['normal', 'beast']).default('normal'),
  });

  app.post('/api/groups/:id/session', auth, (req, res) => {
    const body = parseOr400(groupSessionSchema, req.body, res);
    if (!body) return;
    const isMember = db.prepare('SELECT 1 FROM group_members WHERE groupId = ? AND uid = ?').get(req.params.id, req.uid);
    if (!isMember) return res.status(403).json({ error: 'Not a member of this group' });
    const u = getUser(req.uid);
    const now = Date.now();
    const gs = {
      id: crypto.randomUUID(),
      groupId: req.params.id,
      hostUid: req.uid,
      hostName: u.name,
      minutes: body.minutes,
      mode: body.mode,
      startedAt: now,
      endsAt: now + body.minutes * 60000,
    };
    db.prepare('INSERT INTO group_sessions (id, groupId, hostUid, hostName, minutes, mode, startedAt, endsAt) VALUES (@id, @groupId, @hostUid, @hostName, @minutes, @mode, @startedAt, @endsAt)').run(gs);
    res.json(gs);
  });

  app.get('/health', (_, res) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({ ok: true, db: 'ok', uptime: Math.round(process.uptime()) });
    } catch {
      res.status(503).json({ ok: false, db: 'error' });
    }
  });

  app.get('/', (_, res) => res.json({ app: 'Unplug API', ok: true }));

  app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
  });

  app.use((err, _req, res, _next) => {
    console.error('Unhandled API error:', err?.message || err);
    res.status(err?.status || 500).json({ error: 'Internal server error' });
  });

  app.locals.db = db;
  return app;
}

if (require.main === module) {
  if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
    console.warn('Warning: JWT_SECRET is not set; using insecure fallback');
  }
  const PORT = process.env.PORT || 4000;
  const app = createApp();
  const server = app.listen(PORT, () => console.log(`Unplug API running on port ${PORT}`));

  const shutdown = () => {
    server.close(() => {
      try { app.locals.db.close(); } catch {}
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createApp };

const request = require('supertest');
const { createApp } = require('../server');
const {
  calculateSessionReward,
  computeRemainingSeconds,
  dayInTz,
  nextStreak,
  prevCalendarDay,
  tierForXp,
} = require('../logic');

describe('Unplug logic & timer calculations', () => {
  test('computeRemainingSeconds derives exact remaining seconds from endsAt', () => {
    const now = 1_700_000_000_000;
    expect(computeRemainingSeconds(now + 90_000, now)).toBe(90);
    expect(computeRemainingSeconds(now + 1500, now)).toBe(2);
    expect(computeRemainingSeconds(now - 5000, now)).toBe(0);
  });

  test('timezone streak helpers handle user timezone and calendar rollovers', () => {
    // 2026-06-15T22:00:00Z is already 2026-06-16 in Asia/Tokyo (+9) and still 2026-06-15 in UTC
    const utcMoment = new Date('2026-06-15T22:00:00Z');
    expect(dayInTz(utcMoment, 'UTC')).toBe('2026-06-15');
    expect(dayInTz(utcMoment, 'Asia/Tokyo')).toBe('2026-06-16');

    expect(prevCalendarDay('2026-03-01')).toBe('2026-02-28');
    expect(nextStreak(3, '2026-06-15', '2026-06-15')).toBe(3); // same day
    expect(nextStreak(3, '2026-06-15', '2026-06-16')).toBe(4); // consecutive day
    expect(nextStreak(3, '2026-06-13', '2026-06-16')).toBe(1); // missed day resets
  });

  test('coins, XP, stakes, and tiers calculate accurately', () => {
    expect(calculateSessionReward(30, 'normal', 0)).toEqual({
      baseCoins: 30,
      stakeBonus: 0,
      totalCoinsAwarded: 30,
      xpGain: 60,
    });
    expect(calculateSessionReward(30, 'beast', 20)).toEqual({
      baseCoins: 60,
      stakeBonus: 40,
      totalCoinsAwarded: 100,
      xpGain: 90,
    });
    expect(tierForXp(0)).toBe('Bronze');
    expect(tierForXp(250)).toBe('Silver');
    expect(tierForXp(700)).toBe('Gold');
    expect(tierForXp(1600)).toBe('Platinum');
    expect(tierForXp(3200)).toBe('Obsidian');
  });
});

describe('Unplug API integration', () => {
  let app;

  beforeEach(() => {
    app = createApp({ dbPath: ':memory:', jwtSecret: 'test-secret', disableRateLimit: true });
  });

  afterEach(() => {
    app.locals.db.close();
  });

  test('health endpoint, security headers, and 404 handler', async () => {
    const h = await request(app).get('/health').expect(200);
    expect(h.body.ok).toBe(true);
    expect(h.body.db).toBe('ok');
    expect(h.headers['x-content-type-options']).toBe('nosniff');

    const miss = await request(app).get('/api/does-not-exist').expect(404);
    expect(miss.body.error).toBe('Route not found');
  });

  test('auth, baseline assessment, rules sync, sessions, idempotency, gamification, and groups', async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Alice', email: 'alice@example.com', password: 'password123', timezone: 'Asia/Karachi' })
      .expect(200);
    const token = reg.body.token;
    expect(reg.body.user.timezone).toBe('Asia/Karachi');
    expect(reg.body.user.tier).toBe('Bronze');

    // Reject impossible session durations
    await request(app)
      .post('/api/sessions/start')
      .set('Authorization', `Bearer ${token}`)
      .send({ minutes: 999, mode: 'normal' })
      .expect(400);

    // Reject stake larger than user coins
    await request(app)
      .post('/api/sessions/start')
      .set('Authorization', `Bearer ${token}`)
      .send({ minutes: 30, mode: 'normal', stakeCoins: 50 })
      .expect(400);

    // Baseline assessment update
    const me = await request(app)
      .put('/api/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ dailyGoalMinutes: 90, baselineMinutes: 300, distractions: ['Instagram'], assessmentDone: true })
      .expect(200);
    expect(me.body.assessmentDone).toBe(true);
    expect(me.body.dailyGoalMinutes).toBe(90);

    // Rules sync (limits + schedules + nudge threshold)
    await request(app)
      .put('/api/rules')
      .set('Authorization', `Bearer ${token}`)
      .send({
        appLimits: [{ packageName: 'com.instagram.android', appName: 'Instagram', dailyLimitMin: 15, dailyOpenLimit: 5 }],
        schedules: [{ id: 's1', name: 'Deep Work', days: [1, 2, 3, 4, 5], startMin: 540, endMin: 1020, packages: ['com.instagram.android'], enabled: true }],
        nudgeThresholdMin: 10,
      })
      .expect(200);
    const rules = await request(app).get('/api/rules').set('Authorization', `Bearer ${token}`).expect(200);
    expect(rules.body.appLimits).toHaveLength(1);
    expect(rules.body.schedules).toHaveLength(1);
    expect(rules.body.nudgeThresholdMin).toBe(10);

    // Start and complete a 30m beast session (backdate startedAt in SQLite to simulate elapsed time)
    const start = await request(app)
      .post('/api/sessions/start')
      .set('Authorization', `Bearer ${token}`)
      .send({ minutes: 30, mode: 'beast' })
      .expect(200);
    app.locals.db.prepare('UPDATE sessions SET startedAt = ? WHERE id = ?').run(Date.now() - 31 * 60000, start.body.id);

    const fin1 = await request(app)
      .post(`/api/sessions/${start.body.id}/finish`)
      .set('Authorization', `Bearer ${token}`)
      .send({ completed: true })
      .expect(200);
    expect(fin1.body.session.status).toBe('completed');
    expect(fin1.body.session.coins).toBe(60);
    expect(fin1.body.user.coins).toBe(60);
    expect(fin1.body.user.xp).toBe(90);
    expect(fin1.body.user.streak).toBe(1);

    // Idempotent second finish call should NOT double-award coins
    const fin2 = await request(app)
      .post(`/api/sessions/${start.body.id}/finish`)
      .set('Authorization', `Bearer ${token}`)
      .send({ completed: true })
      .expect(200);
    expect(fin2.body.idempotent).toBe(true);
    expect(fin2.body.user.coins).toBe(60);

    // Check gamification badges & quests
    const gam = await request(app).get('/api/gamification').set('Authorization', `Bearer ${token}`).expect(200);
    expect(gam.body.badges.find((b) => b.id === 'first_focus').unlocked).toBe(true);
    expect(gam.body.badges.find((b) => b.id === 'beast_tamer').unlocked).toBe(true);

    // Stake session (stake 20 coins -> finish -> +30 base + 40 stake return = +70 net over post-deduction 40 -> 110 coins)
    const staked = await request(app)
      .post('/api/sessions/start')
      .set('Authorization', `Bearer ${token}`)
      .send({ minutes: 30, mode: 'normal', stakeCoins: 20 })
      .expect(200);
    app.locals.db.prepare('UPDATE sessions SET startedAt = ? WHERE id = ?').run(Date.now() - 31 * 60000, staked.body.id);
    const finStake = await request(app)
      .post(`/api/sessions/${staked.body.id}/finish`)
      .set('Authorization', `Bearer ${token}`)
      .send({ completed: true })
      .expect(200);
    expect(finStake.body.user.coins).toBe(110);

    // Redeem reward (cost 100 coins -> 10 remaining)
    const redeem = await request(app)
      .post('/api/rewards/perk_wellness/redeem')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(redeem.body.redemption.code).toMatch(/^UNPLUG-/);
    expect(redeem.body.user.coins).toBe(10);

    // Friend & Family group flow
    const bob = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Bob', email: 'bob@example.com', password: 'password123' })
      .expect(200);
    const grp = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Study Crew' })
      .expect(200);
    await request(app)
      .post('/api/groups/join')
      .set('Authorization', `Bearer ${bob.body.token}`)
      .send({ inviteCode: grp.body.inviteCode })
      .expect(200);
    await request(app)
      .post(`/api/groups/${grp.body.id}/session`)
      .set('Authorization', `Bearer ${token}`)
      .send({ minutes: 25, mode: 'normal' })
      .expect(200);
    const groups = await request(app).get('/api/groups').set('Authorization', `Bearer ${bob.body.token}`).expect(200);
    expect(groups.body).toHaveLength(1);
    expect(groups.body[0].members).toHaveLength(2);
    expect(groups.body[0].activeSession.hostName).toBe('Alice');

    // Leaderboard includes tier & xp
    const board = await request(app).get('/api/leaderboard').set('Authorization', `Bearer ${token}`).expect(200);
    expect(board.body[0].tier).toBeDefined();
    expect(board.body[0].xp).toBeGreaterThan(0);
  });
});

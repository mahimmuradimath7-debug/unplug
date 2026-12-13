const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { dayInTz } = require('./logic');

const MIGRATIONS = [
  {
    version: 1,
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          hash TEXT NOT NULL,
          coins INTEGER NOT NULL DEFAULT 0,
          xp INTEGER NOT NULL DEFAULT 0,
          streak INTEGER NOT NULL DEFAULT 0,
          lastActive TEXT,
          timezone TEXT NOT NULL DEFAULT 'UTC',
          intention TEXT NOT NULL DEFAULT '',
          blocklistJson TEXT NOT NULL DEFAULT '["Instagram","TikTok","YouTube"]',
          dailyGoalMinutes INTEGER NOT NULL DEFAULT 120,
          baselineMinutes INTEGER NOT NULL DEFAULT 240,
          distractionsJson TEXT NOT NULL DEFAULT '["Social Media","Short Video"]',
          assessmentDone INTEGER NOT NULL DEFAULT 0,
          nudgeThresholdMin INTEGER NOT NULL DEFAULT 15,
          createdAt INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          uid TEXT NOT NULL,
          minutes INTEGER NOT NULL,
          mode TEXT NOT NULL,
          status TEXT NOT NULL,
          startedAt INTEGER NOT NULL,
          endsAt INTEGER NOT NULL,
          date TEXT NOT NULL,
          coins INTEGER NOT NULL DEFAULT 0,
          xp INTEGER NOT NULL DEFAULT 0,
          stakeCoins INTEGER NOT NULL DEFAULT 0,
          groupId TEXT,
          FOREIGN KEY (uid) REFERENCES users(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_sessions_uid_date ON sessions(uid, date);

        CREATE TABLE IF NOT EXISTS app_limits (
          uid TEXT NOT NULL,
          packageName TEXT NOT NULL,
          appName TEXT NOT NULL,
          dailyLimitMin INTEGER NOT NULL DEFAULT 0,
          dailyOpenLimit INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (uid, packageName),
          FOREIGN KEY (uid) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS schedules (
          id TEXT PRIMARY KEY,
          uid TEXT NOT NULL,
          name TEXT NOT NULL,
          daysJson TEXT NOT NULL,
          startMin INTEGER NOT NULL,
          endMin INTEGER NOT NULL,
          packagesJson TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          FOREIGN KEY (uid) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS badges (
          uid TEXT NOT NULL,
          badgeId TEXT NOT NULL,
          unlockedAt INTEGER NOT NULL,
          PRIMARY KEY (uid, badgeId),
          FOREIGN KEY (uid) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS redemptions (
          id TEXT PRIMARY KEY,
          uid TEXT NOT NULL,
          rewardId TEXT NOT NULL,
          title TEXT NOT NULL,
          cost INTEGER NOT NULL,
          code TEXT NOT NULL,
          createdAt INTEGER NOT NULL,
          FOREIGN KEY (uid) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS groups (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          inviteCode TEXT NOT NULL UNIQUE,
          ownerId TEXT NOT NULL,
          createdAt INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS group_members (
          groupId TEXT NOT NULL,
          uid TEXT NOT NULL,
          joinedAt INTEGER NOT NULL,
          PRIMARY KEY (groupId, uid),
          FOREIGN KEY (groupId) REFERENCES groups(id) ON DELETE CASCADE,
          FOREIGN KEY (uid) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS group_sessions (
          id TEXT PRIMARY KEY,
          groupId TEXT NOT NULL,
          hostUid TEXT NOT NULL,
          hostName TEXT NOT NULL,
          minutes INTEGER NOT NULL,
          mode TEXT NOT NULL,
          startedAt INTEGER NOT NULL,
          endsAt INTEGER NOT NULL,
          FOREIGN KEY (groupId) REFERENCES groups(id) ON DELETE CASCADE
        );
      `);
    },
  },
];

function migrateLegacyJsonIfNeeded(db, legacyJsonPath) {
  if (!legacyJsonPath || !fs.existsSync(legacyJsonPath)) return;
  const existingUsers = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (existingUsers > 0) return;

  try {
    const raw = JSON.parse(fs.readFileSync(legacyJsonPath, 'utf8'));
    const insertUser = db.prepare(`
      INSERT OR IGNORE INTO users (id, name, email, hash, coins, xp, streak, lastActive, intention, blocklistJson, createdAt)
      VALUES (@id, @name, @email, @hash, @coins, @xp, @streak, @lastActive, @intention, @blocklistJson, @createdAt)
    `);
    const insertSession = db.prepare(`
      INSERT OR IGNORE INTO sessions (id, uid, minutes, mode, status, startedAt, endsAt, date, coins, xp)
      VALUES (@id, @uid, @minutes, @mode, @status, @startedAt, @endsAt, @date, @coins, @xp)
    `);
    const tx = db.transaction(() => {
      for (const u of raw.users || []) {
        insertUser.run({
          id: u.id,
          name: u.name,
          email: u.email,
          hash: u.hash,
          coins: u.coins || 0,
          xp: (u.coins || 0) * 2,
          streak: u.streak || 0,
          lastActive: u.lastActive || null,
          intention: u.intention || '',
          blocklistJson: JSON.stringify(u.blocklist || ['Instagram', 'TikTok', 'YouTube']),
          createdAt: Date.now(),
        });
      }
      for (const s of raw.sessions || []) {
        const startedAt = s.startedAt || Date.now();
        insertSession.run({
          id: s.id,
          uid: s.uid,
          minutes: s.minutes || 30,
          mode: s.mode === 'beast' ? 'beast' : 'normal',
          status: s.status || 'completed',
          startedAt,
          endsAt: startedAt + (s.minutes || 30) * 60000,
          date: s.date || dayInTz(startedAt, 'UTC'),
          coins: s.coins || 0,
          xp: (s.coins || 0) * 2,
        });
      }
    });
    tx();
  } catch (err) {
    console.warn('Skipping legacy db.json migration:', err.message);
  }
}

function openDatabase(dbPath = process.env.DB_PATH || path.join(__dirname, 'unplug.db')) {
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec('CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY, appliedAt INTEGER NOT NULL)');

  const applied = new Set(db.prepare('SELECT version FROM migrations').all().map((r) => r.version));
  for (const m of MIGRATIONS) {
    if (!applied.has(m.version)) {
      db.transaction(() => {
        m.up(db);
        db.prepare('INSERT INTO migrations (version, appliedAt) VALUES (?, ?)').run(m.version, Date.now());
      })();
    }
  }

  if (dbPath !== ':memory:') {
    migrateLegacyJsonIfNeeded(db, path.join(path.dirname(dbPath), 'db.json'));
  }
  return db;
}

module.exports = { openDatabase };

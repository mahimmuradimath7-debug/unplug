const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const PORT = process.env.PORT || 4000;
const DB = path.join(__dirname, 'db.json');

const load = () => (fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, 'utf8')) : { users: [], sessions: [] });
const save = (d) => fs.writeFileSync(DB, JSON.stringify(d, null, 2));
const day = (d = new Date()) => d.toISOString().slice(0, 10);
const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, coins: u.coins, streak: u.streak,
  level: Math.floor(u.coins / 100) + 1, intention: u.intention, blocklist: u.blocklist,
});

const app = express();
app.use(cors());
app.use(express.json());

function auth(req, res, next) {
  const h = req.headers.authorization || '';
  try {
    req.uid = jwt.verify(h.replace('Bearer ', ''), SECRET).uid;
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized' });
  }
}
const token = (u) => jwt.sign({ uid: u.id }, SECRET, { expiresIn: '30d' });

app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password || password.length < 6)
    return res.status(400).json({ error: 'Name, email and a 6+ char password are required' });
  const db = load();
  if (db.users.find((u) => u.email === email.toLowerCase()))
    return res.status(409).json({ error: 'Email already registered' });
  const user = {
    id: crypto.randomUUID(), name, email: email.toLowerCase(),
    hash: bcrypt.hashSync(password, 10), coins: 0, streak: 0, lastActive: null,
    intention: '', blocklist: ['Instagram', 'TikTok', 'YouTube'],
  };
  db.users.push(user);
  save(db);
  res.json({ token: token(user), user: publicUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const user = load().users.find((u) => u.email === (email || '').toLowerCase());
  if (!user || !bcrypt.compareSync(password || '', user.hash))
    return res.status(401).json({ error: 'Invalid email or password' });
  res.json({ token: token(user), user: publicUser(user) });
});

app.get('/api/me', auth, (req, res) => {
  const u = load().users.find((x) => x.id === req.uid);
  if (!u) return res.status(404).json({ error: 'Not found' });
  res.json(publicUser(u));
});

app.put('/api/me', auth, (req, res) => {
  const db = load();
  const u = db.users.find((x) => x.id === req.uid);
  if (!u) return res.status(404).json({ error: 'Not found' });
  if (typeof req.body.intention === 'string') u.intention = req.body.intention.slice(0, 200);
  if (Array.isArray(req.body.blocklist)) u.blocklist = req.body.blocklist.slice(0, 50).map(String);
  save(db);
  res.json(publicUser(u));
});

app.post('/api/sessions/start', auth, (req, res) => {
  const minutes = Math.min(Math.max(parseInt(req.body.minutes, 10) || 0, 1), 480);
  const mode = req.body.mode === 'beast' ? 'beast' : 'normal';
  const db = load();
  const s = { id: crypto.randomUUID(), uid: req.uid, minutes, mode, status: 'active', startedAt: Date.now(), date: day(), coins: 0 };
  db.sessions.push(s);
  save(db);
  res.json(s);
});

app.post('/api/sessions/:id/finish', auth, (req, res) => {
  const db = load();
  const s = db.sessions.find((x) => x.id === req.params.id && x.uid === req.uid);
  if (!s) return res.status(404).json({ error: 'Session not found' });
  if (s.status !== 'active') return res.status(400).json({ error: 'Already finished' });
  const u = db.users.find((x) => x.id === req.uid);
  // Server-side check: completion is only valid if (almost) the full time has elapsed.
  const elapsedMin = (Date.now() - s.startedAt) / 60000;
  const completed = !!req.body.completed && elapsedMin >= s.minutes * 0.9;
  s.status = completed ? 'completed' : 'failed';
  if (completed) {
    s.coins = s.minutes * (s.mode === 'beast' ? 2 : 1);
    u.coins += s.coins;
    const today = day();
    if (u.lastActive !== today) {
      const y = day(new Date(Date.now() - 86400000));
      u.streak = u.lastActive === y ? u.streak + 1 : 1;
      u.lastActive = today;
    }
  }
  save(db);
  res.json({ session: s, user: publicUser(u) });
});

app.get('/api/stats', auth, (req, res) => {
  const db = load();
  const mine = db.sessions.filter((s) => s.uid === req.uid && s.status === 'completed');
  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const d = day(new Date(Date.now() - i * 86400000));
    last7.push({ date: d, minutes: mine.filter((s) => s.date === d).reduce((a, s) => a + s.minutes, 0) });
  }
  res.json({
    totalMinutes: mine.reduce((a, s) => a + s.minutes, 0),
    sessions: mine.length,
    failed: db.sessions.filter((s) => s.uid === req.uid && s.status === 'failed').length,
    last7,
  });
});

app.get('/api/leaderboard', auth, (req, res) => {
  const db = load();
  const since = day(new Date(Date.now() - 6 * 86400000));
  const rows = db.users.map((u) => ({
    id: u.id, name: u.name, streak: u.streak,
    minutes: db.sessions.filter((s) => s.uid === u.id && s.status === 'completed' && s.date >= since).reduce((a, s) => a + s.minutes, 0),
  }));
  rows.sort((a, b) => b.minutes - a.minutes);
  res.json(rows.slice(0, 20).map((r, i) => ({ ...r, rank: i + 1, you: r.id === req.uid })));
});

app.get('/', (_, res) => res.json({ app: 'Unplug API', ok: true }));
app.listen(PORT, () => console.log(`Unplug API running on port ${PORT}`));

const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const { pool, tx } = require('../db');
const { issue, requireAuth, wrap, COOKIE, cookieOpts } = require('../middleware');
const { username, password, toCamel } = require('../lib/validate');

const router = express.Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many attempts, try again later' } });

const EMOJIS = ['🦊', '🐼', '🦉', '🐱', '🐶', '🦁', '🐸', '🦄', '🐧', '🐨'];
const COLORS = ['#8b7cf6', '#f472b6', '#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#a78bfa', '#2dd4bf'];

async function me(userId) {
  const u = await pool.query(
    `SELECT u.id, u.username, u.created_at, p.display_name, p.avatar_emoji, p.avatar_color, p.bio
       FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`, [userId]);
  if (!u.rowCount) return null;
  const s = (await pool.query('SELECT * FROM user_settings WHERE user_id=$1', [userId])).rows[0];
  const settings = {};
  for (const [k, v] of Object.entries(s)) if (!['user_id', 'updated_at'].includes(k)) settings[toCamel(k)] = v;
  const r = u.rows[0];
  return { user: { id: r.id, username: r.username, displayName: r.display_name, avatarEmoji: r.avatar_emoji,
    avatarColor: r.avatar_color, bio: r.bio, createdAt: r.created_at }, settings };
}

router.post('/register', limiter, wrap(async (req, res) => {
  const body = z.object({ username, password, displayName: z.string().trim().min(1).max(40).optional(),
    timezone: z.string().max(60).optional() }).parse(req.body);
  const hash = await bcrypt.hash(body.password, 12);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  let tz = 'UTC';
  try { if (body.timezone) { new Intl.DateTimeFormat('en', { timeZone: body.timezone }); tz = body.timezone; } } catch { /* keep UTC */ }
  try {
    const id = await tx(async (c) => {
      const u = await c.query('INSERT INTO users (username, password_hash) VALUES ($1,$2) RETURNING id', [body.username, hash]);
      const uid = u.rows[0].id;
      await c.query('INSERT INTO profiles (user_id, display_name, avatar_emoji, avatar_color) VALUES ($1,$2,$3,$4)',
        [uid, body.displayName || body.username, pick(EMOJIS), pick(COLORS)]);
      await c.query('INSERT INTO user_settings (user_id, timezone) VALUES ($1,$2)', [uid, tz]);
      return uid;
    });
    issue(res, id);
    res.status(201).json(await me(id));
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'That username is already taken' });
    throw e;
  }
}));

router.post('/login', limiter, wrap(async (req, res) => {
  const body = z.object({ username: z.string().trim().toLowerCase().max(40), password: z.string().max(100) }).parse(req.body);
  const r = await pool.query('SELECT id, password_hash FROM users WHERE lower(username)=$1', [body.username]);
  const ok = r.rowCount && (await bcrypt.compare(body.password, r.rows[0].password_hash));
  if (!ok) return res.status(401).json({ error: 'Wrong username or password' });
  issue(res, r.rows[0].id);
  res.json(await me(r.rows[0].id));
}));

router.post('/logout', (req, res) => { res.clearCookie(COOKIE, { ...cookieOpts(), maxAge: undefined }); res.json({ ok: true }); });

router.get('/me', requireAuth, wrap(async (req, res) => {
  const m = await me(req.userId);
  if (!m) return res.status(401).json({ error: 'Account not found' });
  res.json(m);
}));

router.post('/password', requireAuth, limiter, wrap(async (req, res) => {
  const body = z.object({ current: z.string().max(100), next: password }).parse(req.body);
  const r = await pool.query('SELECT password_hash FROM users WHERE id=$1', [req.userId]);
  if (!(await bcrypt.compare(body.current, r.rows[0].password_hash))) return res.status(400).json({ error: 'Current password is wrong' });
  await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [await bcrypt.hash(body.next, 12), req.userId]);
  res.json({ ok: true });
}));

module.exports = router;
module.exports.me = me;

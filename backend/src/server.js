require('dotenv').config();
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { ZodError } = require('zod');
const { csrfGuard, requireAuth, wrap } = require('./middleware');
const { pool } = require('./db');

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24) {
  console.error('JWT_SECRET is missing or too short. Copy .env.example to backend/.env and set it.');
  process.exit(1);
}

const app = express();
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'blob:'], mediaSrc: ["'self'", 'blob:', 'data:'], connectSrc: ["'self'"],
  } },
}));
const origins = (process.env.FRONTEND_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({ origin: origins, credentials: true }));
app.use(express.json({ limit: '50kb' }));
app.use(cookieParser());

app.get('/api/health', wrap(async (req, res) => { await pool.query('SELECT 1'); res.json({ ok: true, time: Date.now() }); }));

app.use('/api', csrfGuard);
app.use('/api/auth', require('./routes/auth'));
app.use('/api/timer', require('./routes/timer'));
app.use('/api/leaderboard', require('./routes/leaderboard'));
app.use('/api', require('./routes/stats'));
app.use('/api', require('./routes/settings'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

if (process.env.SERVE_FRONTEND === 'true') {
  app.use(express.static(path.join(__dirname, '../../frontend')));
}

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0].message, field: err.issues[0].path.join('.') });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side' });
});

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`Studyverse API on http://localhost:${port}`));

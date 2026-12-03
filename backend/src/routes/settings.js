const express = require('express');
const { pool } = require('../db');
const { requireAuth, wrap } = require('../middleware');
const { settingsSchema, profileSchema, toSnake } = require('../lib/validate');

const router = express.Router();
router.use(requireAuth);

router.put('/settings', wrap(async (req, res) => {
  const data = settingsSchema.parse(req.body);
  const keys = Object.keys(data);
  if (keys.length) {
    const sets = keys.map((k, i) => `${toSnake(k)} = $${i + 2}`); // keys are whitelisted by the zod schema
    await pool.query(`UPDATE user_settings SET ${sets.join(', ')}, updated_at = now() WHERE user_id = $1`,
      [req.userId, ...keys.map((k) => data[k])]);
  }
  res.json({ ok: true });
}));

router.put('/profile', wrap(async (req, res) => {
  const data = profileSchema.parse(req.body);
  const keys = Object.keys(data);
  if (keys.length) {
    const sets = keys.map((k, i) => `${toSnake(k)} = $${i + 2}`);
    await pool.query(`UPDATE profiles SET ${sets.join(', ')} WHERE user_id = $1`, [req.userId, ...keys.map((k) => data[k])]);
  }
  res.json({ ok: true });
}));

module.exports = router;

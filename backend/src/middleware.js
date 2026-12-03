const jwt = require('jsonwebtoken');

const COOKIE = 'sv_token';
const cookieOpts = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.COOKIE_SAMESITE || 'lax',
  maxAge: 30 * 24 * 3600 * 1000,
  path: '/',
});

function issue(res, userId) {
  const token = jwt.sign({ sub: userId }, process.env.JWT_SECRET, { expiresIn: '30d' });
  res.cookie(COOKIE, token, cookieOpts());
}

function requireAuth(req, res, next) {
  try {
    const payload = jwt.verify(req.cookies[COOKIE] || '', process.env.JWT_SECRET);
    req.userId = payload.sub;
    next();
  } catch {
    res.status(401).json({ error: 'Please log in' });
  }
}

/** CSRF defence for cookie auth: mutating requests must carry a custom header (cross-site forms/simple fetches can't). */
function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Requested-With') !== 'studyverse') return res.status(403).json({ error: 'Missing request header' });
  next();
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { COOKIE, cookieOpts, issue, requireAuth, csrfGuard, wrap };

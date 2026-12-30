// Admin auth: single password → HMAC-signed session cookie.
const crypto = require('crypto');
const { ADMIN_PASSWORD, SESSION_SECRET, IS_PROD } = require('./config');

const COOKIE = 'f1nl_admin';
const MAX_AGE_S = 30 * 24 * 3600;

const sign = v => crypto.createHmac('sha256', SESSION_SECRET).update(v).digest('base64url');
const safeEq = (a, b) => {
  const A = Buffer.from(String(a)), B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) { try { out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } catch (_) {} }
  });
  return out;
}

function isAdmin(req) {
  const c = parseCookies(req)[COOKIE];
  if (!c) return false;
  const [payload, sig] = c.split('.');
  if (!payload || !sig || !safeEq(sign(payload), sig)) return false;
  const exp = +Buffer.from(payload, 'base64url').toString();
  return exp > Date.now();
}

function setSession(res) {
  const payload = Buffer.from(String(Date.now() + MAX_AGE_S * 1000)).toString('base64url');
  res.setHeader('Set-Cookie', `${COOKIE}=${payload}.${sign(payload)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_S}${IS_PROD ? '; Secure' : ''}`);
}
function clearSession(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${IS_PROD ? '; Secure' : ''}`);
}

// Generic signed cookies (reader accounts). The name is part of the signed
// text, so none of these can ever pass as the admin cookie or as each other.
function setSigned(res, name, data, maxAgeS) {
  const payload = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + maxAgeS * 1000 })).toString('base64url');
  res.append('Set-Cookie', `${name}=${payload}.${sign(`${name}:${payload}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeS}${IS_PROD ? '; Secure' : ''}`);
}
function readSigned(req, name) {
  const [payload, sig] = (parseCookies(req)[name] || '').split('.');
  if (!payload || !sig || !safeEq(sign(`${name}:${payload}`), sig)) return null;
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
  return data.exp > Date.now() ? data : null;
}
const clear = (res, name) => res.append('Set-Cookie', `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${IS_PROD ? '; Secure' : ''}`);

// Brute-force guard: 8 failed logins per IP per 15 min
const attempts = new Map();
function loginAllowed(ip) {
  const a = attempts.get(ip);
  if (!a || a.reset < Date.now()) return true;
  return a.n < 8;
}
function recordFail(ip) {
  const a = attempts.get(ip);
  if (!a || a.reset < Date.now()) attempts.set(ip, { n: 1, reset: Date.now() + 15 * 60000 });
  else a.n++;
}
const checkPassword = pw => safeEq(pw || '', ADMIN_PASSWORD);

// Page guard → redirect to login
function requireAdminPage(req, res, next) {
  if (isAdmin(req)) return next();
  res.redirect(`/admin/login?next=${encodeURIComponent(req.originalUrl)}`);
}
module.exports = { setSigned, readSigned, clear, isAdmin, setSession, clearSession, loginAllowed, recordFail, checkPassword, requireAdminPage };

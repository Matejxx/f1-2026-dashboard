// Whop: "Sign in with Whop" (OAuth 2.1 + PKCE) and the membership check.
// Docs: docs.whop.com/developer/guides/oauth, /api-reference/users/check-user-access
const crypto = require('crypto');
const { SITE_URL } = require('./config');

const API = (process.env.WHOP_API_BASE || 'https://api.whop.com').replace(/\/$/, ''); // sandbox: https://sandbox-api.whop.com
const CLIENT_ID = process.env.WHOP_CLIENT_ID || '';
const API_KEY = (process.env.WHOP_API_KEY || '').trim();
const CLIENT_SECRET = process.env.WHOP_CLIENT_SECRET || API_KEY; // Whop uses the app API key as the OAuth secret
const PRODUCT_ID = process.env.WHOP_PRODUCT_ID || '';
const CHECKOUT_URL = process.env.WHOP_CHECKOUT_URL || '';
const PRICE = process.env.WHOP_PRICE_LABEL || 'The first week is free, then it is $5 a month.';

// The whole discussion stays hidden until everything is configured
const enabled = !!(CLIENT_ID && API_KEY && PRODUCT_ID && CHECKOUT_URL);
const REDIRECT_URI = `${SITE_URL}/account/whop`;

const rnd = () => crypto.randomBytes(32).toString('base64url');

async function call(url, opts = {}) {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(8000) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Whop ${new URL(url).pathname}: ${r.status} ${typeof data.error === 'string' ? data.error : data.error?.type || ''}`);
  return data;
}

function startLogin() {
  const flow = { state: rnd(), nonce: rnd(), verifier: rnd() };
  const p = new URLSearchParams({
    response_type: 'code', client_id: CLIENT_ID, redirect_uri: REDIRECT_URI, scope: 'openid profile',
    state: flow.state, nonce: flow.nonce, code_challenge_method: 'S256',
    code_challenge: crypto.createHash('sha256').update(flow.verifier).digest('base64url'),
  });
  return { flow, url: `${API}/oauth/authorize?${p}` };
}

async function finishLogin(code, flow) {
  const tok = await call(`${API}/oauth/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI, client_id: CLIENT_ID, client_secret: CLIENT_SECRET, code_verifier: flow.verifier,
    }),
  });
  // The id_token comes straight from Whop over TLS, so only the nonce needs checking
  if (tok.id_token) {
    const claims = JSON.parse(Buffer.from(tok.id_token.split('.')[1], 'base64url').toString());
    if (claims.nonce !== flow.nonce) throw new Error('Whop: nonce mismatch');
  }
  const u = await call(`${API}/oauth/userinfo`, { headers: { Authorization: `Bearer ${tok.access_token}` } });
  if (!u.sub) throw new Error('Whop: missing user ID');
  return { id: String(u.sub), username: String(u.preferred_username || '') };
}

async function hasAccess(userId) {
  const r = await call(`${API}/api/v1/users/${encodeURIComponent(userId)}/access/${encodeURIComponent(PRODUCT_ID)}`,
    { headers: { Authorization: `Bearer ${API_KEY}` } });
  if (typeof r.has_access !== 'boolean') throw new Error('Whop: unexpected access response');
  // admin = team member of our Whop business (the owner) → writes as F1newsletter.com
  return { access: r.has_access, admin: r.has_access && r.access_level === 'admin' };
}

module.exports = { enabled, PRICE, CHECKOUT_URL, startLogin, finishLogin, hasAccess };

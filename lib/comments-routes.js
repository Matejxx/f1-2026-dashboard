// /account/* (Whop sign-in), /api/discussion/* (comments), /admin (moderation)
const express = require('express');
const whop = require('./whop');
const auth = require('./auth');
const c = require('./comments');
const { bySlug, esc } = require('./stories');
const { CONTACT_EMAIL } = require('./config');

const r = express.Router();
const json = express.json({ limit: '20kb' });
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const DAY = 86400;
const SESSION = 'f1nl_member', FLOW = 'f1nl_oauth', BACK = 'f1nl_back';

// Only ever return to our own article pages
const safeBack = s => (/^\/news\/[a-z0-9-]+$/.test(s || '') ? s : '');
const backTo = (res, path, state = '') => res.redirect(`${path || '/'}${state ? `?discussion=${state}` : ''}#discussion`);

async function currentMe(req, { force = false } = {}) {
  if (auth.isAdmin(req)) return { editorial: true };
  const s = auth.readSigned(req, SESSION);
  const m = s && c.memberById(s.id);
  const me = m ? await c.refreshAccess(m, force) : null;
  return me?.editor && !me.banned ? { editorial: true, whop: true } : me;
}

r.use(['/account', '/api/discussion', '/admin'], (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

r.get('/account/membership', (req, res) => {
  const back = safeBack(req.query.back);
  if (back) auth.setSigned(res, BACK, { back }, DAY);
  res.redirect(whop.CHECKOUT_URL);
});

// Whop also sends buyers here after payment, hence the remembered article
r.get('/account/login', (req, res) => {
  const back = safeBack(req.query.back) || safeBack(auth.readSigned(req, BACK)?.back);
  const { flow, url } = whop.startLogin();
  auth.setSigned(res, FLOW, { ...flow, back }, 600);
  res.redirect(url);
});

r.get('/account/whop', wrap(async (req, res) => {
  const flow = auth.readSigned(req, FLOW);
  auth.clear(res, FLOW);
  if (!flow || !req.query.state || req.query.state !== flow.state) return backTo(res, flow?.back, 'error');
  if (!req.query.code) return backTo(res, flow.back, 'cancelled');
  try {
    const m = c.upsertMember(await whop.finishLogin(String(req.query.code), flow));
    await c.refreshAccess(m, true);
    auth.setSigned(res, SESSION, { id: m.id }, 30 * DAY);
    auth.clear(res, BACK);
    backTo(res, flow.back);
  } catch (e) {
    console.error('[whop login]', e.message);
    backTo(res, flow.back, 'error');
  }
}));

// ── API ──────────────────────────────────────────────────────────────────────
const api = express.Router();
api.use((req, res, next) => { // custom header → no cross-site writes
  if (req.method !== 'GET' && req.get('X-F1NL') !== '1') return res.status(403).json({ error: 'Invalid request' });
  next();
}, json);

const published = slug => {
  const a = bySlug(slug);
  if (!a) throw c.fail(404, 'Story not found.');
  return a;
};
const mustMember = async (req, opts) => {
  const me = await currentMe(req, opts);
  if (!me || me.editorial) throw c.fail(401, 'Please log in first.');
  if (me.banned) throw c.fail(403, 'Your account is blocked from the discussion.');
  return me;
};

api.post('/nickname', wrap(async (req, res) => {
  const me = await mustMember(req);
  if (!me.has_access) throw c.fail(403, 'You do not have an active membership.');
  c.setNick(me, req.body?.nick);
  res.json({ ok: true });
}));
api.post('/check', wrap(async (req, res) => {
  const me = await mustMember(req, { force: true });
  res.json({ ok: true, member: !!me.has_access });
}));
api.post('/logout', (req, res) => { auth.clear(res, SESSION); res.json({ ok: true }); });
api.post('/block/:id', wrap(async (req, res) => {
  if (!(await currentMe(req))?.editorial) throw c.fail(403, 'Editors only.');
  c.setBanned(+req.params.id, req.body?.on !== false);
  res.json({ ok: true });
}));
api.delete('/comment/:id', wrap(async (req, res) => {
  const row = c.get(+req.params.id);
  const me = await currentMe(req);
  if (!row || !me || !(me.editorial || row.member_id === me.id)) throw c.fail(403, 'You cannot delete this comment.');
  c.remove(row.id);
  res.json({ ok: true });
}));
api.get('/story/:id', wrap(async (req, res) => {
  const a = published(req.params.id);
  res.json(c.render({ story: a.slug, me: await currentMe(req), contact: CONTACT_EMAIL }));
}));
api.post('/story/:id', wrap(async (req, res) => {
  const a = published(req.params.id);
  let member = null;
  if (!(await currentMe(req))?.editorial) {
    member = await mustMember(req);
    if (!member.has_access) throw c.fail(403, 'You do not have an active membership.');
    if (!member.nick) throw c.fail(400, 'Please choose a nickname first.');
  }
  const id = c.add({ story: a.slug, member, parentId: req.body?.parent, text: req.body?.text });
  res.status(201).json({ ok: true, id });
}));
r.use('/api/discussion', api);

// ── Moderation (Slovak: only the owner sees it) ──────────────────────────────
const page = (title, body) => `<!DOCTYPE html><html lang="sk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>body{font:15px/1.55 system-ui;background:#0e1117;color:#e6edf3;max-width:760px;margin:0 auto;padding:28px 18px}a{color:#58a6ff}h1{font-size:22px}article{border-top:1px solid #30363d;padding:12px 0}small{color:#8b949e}input,button{font:inherit;padding:9px 13px;border-radius:8px;border:1px solid #30363d;background:#161b22;color:inherit}button{cursor:pointer}.err{color:#f85149}p{white-space:pre-wrap;overflow-wrap:anywhere;margin:6px 0}</style></head><body>${body}</body></html>`;
const loginPage = err => page('Prihlásenie', `<h1>F1newsletter.com: redakcia</h1>${err ? `<p class="err">${err}</p>` : ''}<form method="post" action="/admin/login"><input type="password" name="password" placeholder="Heslo" autocomplete="current-password" required autofocus> <button>Prihlásiť</button></form>`);

r.get('/admin/login', (req, res) => res.send(loginPage('')));
r.post('/admin/login', express.urlencoded({ extended: false }), (req, res) => {
  if (!auth.loginAllowed(req.ip)) return res.status(429).send(loginPage('Príliš veľa pokusov. Skús to o 15 minút.'));
  if (!auth.checkPassword(req.body.password)) { auth.recordFail(req.ip); return res.status(401).send(loginPage('Nesprávne heslo.')); }
  auth.setSession(res);
  res.redirect('/admin');
});
r.post('/admin/logout', (req, res) => { auth.clearSession(res); res.redirect('/admin/login'); });
r.get('/admin', auth.requireAdminPage, (req, res) => {
  const rows = c.recent();
  const banned = c.bannedMembers();
  res.send(page('Komentáre', `<h1>Komentáre</h1><form method="post" action="/admin/logout"><button>Odhlásiť</button></form>
<p>V tomto prehliadači teraz píšeš pod článkami ako <strong>F1newsletter.com</strong>. Diskusia je ${c.enabled ? 'zapnutá' : 'vypnutá, kým nie je nastavený Whop'}.</p>
${rows.map(x => `<article><small>${new Date(x.created_at).toLocaleString('sk-SK', { timeZone: 'Europe/Bratislava' })} · <strong>${x.member_id === null ? 'F1newsletter.com' : esc(x.nick)}</strong> · <a href="/news/${x.story}#comment-${x.id}">${esc(c.storyTitle(x.story))}</a></small><p>${esc(x.body)}</p><button data-del="${x.id}">Zmazať</button>${x.member_id !== null && !x.banned ? ` <button data-ban="${x.member_id}">Zablokovať autora</button>` : ''}</article>`).join('') || '<p>Zatiaľ žiadne.</p>'}
${banned.length ? `<h1>Zablokovaní</h1>${banned.map(m => `<article>${esc(m.nick || m.whop_username)} <button data-unban="${m.id}">Odblokovať</button></article>`).join('')}` : ''}
<script>document.addEventListener('click',async e=>{const d=e.target.dataset||{};const go=(m,p,b)=>fetch('/api/discussion/'+p,{method:m,headers:{'X-F1NL':'1','Content-Type':'application/json'},body:b&&JSON.stringify(b)}).then(()=>location.reload());
if(d.del&&confirm('Zmazať komentár?'))go('DELETE','comment/'+d.del);if(d.ban&&confirm('Zablokovať autora?'))go('POST','block/'+d.ban,{on:true});if(d.unban)go('POST','block/'+d.unban,{on:false})})</script>`));
});

r.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error('[discussion]', err);
  const msg = status >= 500 ? 'Something went wrong. Please try again.' : err.message;
  if (req.path.startsWith('/api/')) return res.status(status).json({ error: msg });
  res.status(status).type('text/plain').send(msg);
});

module.exports = r;

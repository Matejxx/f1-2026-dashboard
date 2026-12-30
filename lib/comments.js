// Discussion under articles. Anyone can read; members (Whop subscription) write.
// The logged-in admin (password or owner's Whop) writes as "F1newsletter.com" (member_id IS NULL).
const path = require('path');
const Database = require('better-sqlite3');
const { DATA_DIR } = require('./config');
const whop = require('./whop');
const { esc, bySlug } = require('./stories');

const db = new Database(path.join(DATA_DIR, 'discussion.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS members (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  whop_id       TEXT NOT NULL UNIQUE,
  whop_username TEXT NOT NULL DEFAULT '',
  nick          TEXT,
  nick_key      TEXT UNIQUE,
  has_access    INTEGER NOT NULL DEFAULT 0,
  checked_at    INTEGER NOT NULL DEFAULT 0,
  banned        INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  story      TEXT NOT NULL,
  member_id  INTEGER REFERENCES members(id) ON DELETE CASCADE,
  parent_id  INTEGER REFERENCES comments(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comments_story ON comments(story, created_at);
`);
if (!db.pragma('table_info(members)').some(c => c.name === 'editor')) db.exec('ALTER TABLE members ADD COLUMN editor INTEGER NOT NULL DEFAULT 0');

const fail = (status, msg) => Object.assign(new Error(msg), { status });
const now = () => new Date().toISOString();

// ── Members ──────────────────────────────────────────────────────────────────
const memberById = id => db.prepare('SELECT * FROM members WHERE id = ?').get(id);

function upsertMember({ id, username }) {
  db.prepare(`INSERT INTO members (whop_id, whop_username, created_at) VALUES (?, ?, ?)
    ON CONFLICT(whop_id) DO UPDATE SET whop_username = excluded.whop_username`).run(id, username, now());
  return db.prepare('SELECT * FROM members WHERE whop_id = ?').get(id);
}

// Membership is re-checked with Whop every 10 min. If Whop is down, the last
// known answer holds for a day so paying members are not locked out.
const FRESH = 10 * 60e3, GRACE = 24 * 3600e3;
async function refreshAccess(m, force = false) {
  const age = Date.now() - m.checked_at;
  if (age < (force ? 3000 : FRESH)) return m;
  try {
    const { access, admin } = await whop.hasAccess(m.whop_id);
    db.prepare('UPDATE members SET has_access = ?, editor = ?, checked_at = ? WHERE id = ?').run(access ? 1 : 0, admin ? 1 : 0, Date.now(), m.id);
  } catch (e) {
    console.error('[whop]', e.message);
    if (age > GRACE) return { ...m, has_access: 0, editor: 0, unknown: true };
  }
  return memberById(m.id);
}

const NICK_RE = /^[A-Za-z0-9À-ÖØ-öø-ž][A-Za-z0-9À-ÖØ-öø-ž_.-]{2,19}$/;
const nickKey = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[_.-]/g, '');
// Look-alikes (0/o, 1/l/i) folded so nobody can pose as the editors
const fold = s => nickKey(s).replace(/0/g, 'o').replace(/[1lı]/g, 'i');
const RESERVED = ['editor', 'admin', 'moderator', 'f1newsletter', 'f1racing', 'martinkinder'].map(fold);

function nickError(nick) {
  if (!NICK_RE.test(nick)) return 'Nicknames are 3 to 20 characters: letters, numbers, dot, dash or underscore.';
  if (nickKey(nick).length < 3) return 'A nickname needs at least 3 letters or numbers.';
  if (RESERVED.some(r => fold(nick).includes(r))) return 'This nickname is reserved for the editorial team.';
  if (db.prepare('SELECT 1 FROM members WHERE nick_key = ?').get(nickKey(nick))) return 'Someone already has this nickname.';
  return '';
}
function setNick(m, raw) {
  if (m.nick) throw fail(400, 'You already have a nickname.');
  const nick = String(raw || '').trim().normalize('NFC');
  const err = nickError(nick);
  if (err) throw fail(400, err);
  db.prepare('UPDATE members SET nick = ?, nick_key = ? WHERE id = ?').run(nick, nickKey(nick), m.id);
}
function suggestNick(m) {
  const n = m.whop_username.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 20);
  return nickError(n) ? '' : n;
}
const setBanned = (id, on) => db.prepare('UPDATE members SET banned = ? WHERE id = ?').run(on ? 1 : 0, id);

// ── Comments ─────────────────────────────────────────────────────────────────
const MAX = 2000;
const clean = s => String(s || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
  .replace(/\n{3,}/g, '\n\n').trim();

function add({ story, member = null, parentId = null, text }) {
  const body = clean(text);
  if (body.length < 2) throw fail(400, 'Your comment is empty.');
  if (body.length > MAX) throw fail(400, `Comments can be up to ${MAX} characters long.`);
  if (member) {
    const since = ms => new Date(Date.now() - ms).toISOString();
    const n = ms => db.prepare('SELECT COUNT(*) AS n FROM comments WHERE member_id = ? AND created_at > ?').get(member.id, since(ms)).n;
    if (n(15e3)) throw fail(429, 'Please wait a moment before posting again.');
    if (n(3600e3) >= 30) throw fail(429, 'You can post up to 30 comments an hour.');
  }
  let parent = null;
  if (parentId) {
    const p = db.prepare('SELECT * FROM comments WHERE id = ? AND story = ? AND deleted = 0').get(+parentId, story);
    if (!p) throw fail(400, 'The comment you are replying to no longer exists.');
    parent = p.parent_id || p.id; // one level of replies
  }
  return db.prepare('INSERT INTO comments (story, member_id, parent_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(story, member?.id ?? null, parent, body, now()).lastInsertRowid;
}
const get = id => db.prepare('SELECT * FROM comments WHERE id = ?').get(id);
const remove = id => db.prepare("UPDATE comments SET deleted = 1, body = '' WHERE id = ?").run(id);
const count = story => db.prepare('SELECT COUNT(*) AS n FROM comments WHERE story = ? AND deleted = 0').get(story).n;
const forStory = story => db.prepare(`SELECT c.*, m.nick, m.banned FROM comments c LEFT JOIN members m ON m.id = c.member_id
  WHERE c.story = ? ORDER BY c.created_at, c.id`).all(story);
const recent = (limit = 200) => db.prepare(`SELECT c.*, m.nick, m.whop_username, m.banned FROM comments c
  LEFT JOIN members m ON m.id = c.member_id
  WHERE c.deleted = 0 ORDER BY c.id DESC LIMIT ?`).all(limit);
const bannedMembers = () => db.prepare('SELECT id, nick, whop_username FROM members WHERE banned = 1').all();

// ── Rendering ────────────────────────────────────────────────────────────────
const TEAM = 'F1newsletter.com';
const plural = n => (n === 1 ? 'comment' : 'comments');
const hue = s => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 360, 7);
const avatar = nick => nick === null ? '<span class="dc-av dc-av-red" aria-hidden="true">F1</span>'
  : `<span class="dc-av" style="--h:${hue(nick)}" aria-hidden="true">${esc([...nick][0].toUpperCase())}</span>`;

// me: null (visitor) | { editorial: true } | member row
function render({ story, me, contact }) {
  const rows = forStory(story);
  const canWrite = !!me && (me.editorial || (me.has_access && me.nick && !me.banned));
  const replies = new Map();
  rows.filter(c => c.parent_id && !c.deleted).forEach(c => replies.set(c.parent_id, [...(replies.get(c.parent_id) || []), c]));

  const one = c => {
    const kids = replies.get(c.id) || [];
    if (c.deleted && !kids.length) return '';
    const mine = me && (me.editorial ? true : c.member_id === me.id);
    const team = c.member_id === null;
    const when = `${new Date(c.created_at).toLocaleString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} UTC`;
    const inner = c.deleted ? '<p class="dc-gone">This comment was removed.</p>' : `${avatar(team ? null : c.nick)}
      <div class="dc-main">
        <div class="dc-head"><strong${team ? ' class="dc-team"' : ''}>${team ? TEAM : esc(c.nick)}</strong>${team ? '<span class="dc-badge">Editor</span>' : ''}<time datetime="${c.created_at}">${when}</time></div>
        <p class="dc-text">${esc(c.body).replace(/\n/g, '<br>')}</p>
        <div class="dc-act">${canWrite ? `<button type="button" data-dc="reply" data-id="${c.id}" data-nick="${team ? TEAM : esc(c.nick)}">Reply</button>` : ''}${mine ? `<button type="button" data-dc="delete" data-id="${c.id}">Delete</button>` : ''}${me?.editorial && !team && !c.banned ? `<button type="button" data-dc="ban" data-id="${c.member_id}" data-nick="${esc(c.nick)}">Block</button>` : ''}${!mine && !team ? `<a href="mailto:${esc(contact)}?subject=${encodeURIComponent(`Report comment #${c.id}`)}">Report</a>` : ''}</div>
      </div>`;
    return `<li class="dc" id="comment-${c.id}"><div class="dc-row">${inner}</div>${kids.length ? `<ol class="dc-kids">${kids.map(one).join('')}</ol>` : ''}</li>`;
  };

  const n = rows.filter(c => !c.deleted).length;
  const list = rows.filter(c => !c.parent_id).map(one).join('');
  return { count: n, html: `<h2>Discussion${n ? ` <span class="dc-n">${n} ${plural(n)}</span>` : ''}</h2>
    ${box(me)}
    <p class="dc-msg" role="status" hidden></p>
    ${list ? `<ol class="dc-list">${list}</ol>` : '<p class="muted dc-empty">No comments yet. Start the discussion.</p>'}` };
}

const who = (nick, out = true) => `<div class="dc-who">${avatar(nick)}<span>Posting as <strong>${nick === null ? TEAM : esc(nick)}</strong></span>${out ? '<button type="button" data-dc="logout">Log out</button>' : ''}</div>`;
const form = `<form class="dc-form" data-dc-form="comment"><div class="dc-re" hidden><span></span><button type="button" data-dc="unreply">Cancel</button></div>
  <textarea name="text" rows="3" maxlength="${MAX}" required placeholder="What do you think?" aria-label="Comment"></textarea>
  <div class="dc-foot"><a href="/discussion-rules">Discussion rules</a><button class="btn">Post comment</button></div></form>`;

function box(me) {
  if (!me) return `<div class="dc-box"><strong>Join the discussion</strong>
    <p>Anyone can read, members can comment. ${esc(whop.PRICE)} Cancel anytime.</p>
    <div class="dc-cta"><a class="btn" href="/account/membership" rel="nofollow" data-dc-back>Try it free</a><a class="btn btn-ghost" href="/account/login" rel="nofollow" data-dc-back>I'm a member, log in</a></div></div>`;
  if (me.editorial) return `<div class="dc-box">${who(null, !!me.whop)}${form}</div>`;
  if (me.banned) return `<div class="dc-box">${me.nick ? who(me.nick) : ''}<p>Your account is blocked from the discussion for breaking the <a href="/discussion-rules">rules</a>.</p></div>`;
  if (me.unknown) return `<div class="dc-box"><p>We can't check your membership right now. Please try again in a moment.</p><div class="dc-cta"><button type="button" class="btn" data-dc="recheck">Try again</button></div></div>`;
  if (!me.has_access) return `<div class="dc-box"><strong>No active membership</strong>
    <p>You are logged in, but this Whop account has no membership. ${esc(whop.PRICE)} Cancel anytime.</p>
    <div class="dc-cta"><a class="btn" href="/account/membership" rel="nofollow" data-dc-back>Become a member</a><button type="button" class="btn btn-ghost" data-dc="recheck">I've just joined, check again</button><button type="button" class="dc-plain" data-dc="logout">Log out</button></div></div>`;
  if (!me.nick) return `<div class="dc-box"><strong>Choose a nickname</strong>
    <p>This is what others will see. You can't change it later. We never show your name or email.</p>
    <form class="dc-nick" data-dc-form="nick"><input name="nick" required minlength="3" maxlength="20" value="${esc(suggestNick(me))}" placeholder="Nickname" aria-label="Nickname" autocomplete="off"><button class="btn">Save</button></form></div>`;
  return `<div class="dc-box">${who(me.nick)}${form}</div>`;
}

module.exports = { enabled: whop.enabled, storyTitle: slug => bySlug(slug)?.title || slug, memberById, upsertMember, refreshAccess, setNick, setBanned, add, get, remove, count, recent, bannedMembers, render, fail };

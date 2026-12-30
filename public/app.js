// ── CALENDAR POPUP ON HOVER ───────────────────────────────────────────────────
let calCache = null;
let calPopup = null;
let calHideTimer = null;

function formatRaceDate(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

async function loadCalendar() {
  if (calCache) return calCache;
  try {
    const res = await fetch('/api/calendar');
    calCache = await res.json();
  } catch (_) { calCache = { races: [] }; }
  return calCache;
}

// "2027-02-24" + "2027-02-27" → "24–27 Feb" (plain dates, no timezone shift)
function formatTestDates(start, end) {
  const fmt = (iso, opts) => new Date(iso).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' });
  const full = { day: 'numeric', month: 'short' };
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return `${fmt(start, sameMonth ? { day: 'numeric' } : full)}–${fmt(end, full)}`;
}

let calOverlay = null;

function buildCalRows(data) {
  const now = new Date();
  const tests = data.tests || [];
  const nextTest = tests.findIndex(t => new Date(`${t.end}T23:59:59Z`) > now);
  const nextIdx = nextTest >= 0 ? -1 : data.races.findIndex(r => r.fp1 && new Date(r.fp1) > now);
  const testRows = tests.map((t, i) => `<div class="cal-row ${i === nextTest ? 'next' : ''}">
      <span class="cal-round">T</span>
      <span class="cal-name">${t.name}</span>
      <span class="cal-sprint cal-test">${t.location}</span>
      <span class="cal-date">${formatTestDates(t.start, t.end)}</span>
    </div>`).join('');
  return testRows + data.races.map((r, i) => {
    const isNext = i === nextIdx;
    const sprint = `<span class="cal-sprint">${r.sprint ? 'Sprint' : ''}</span>`;
    return `<div class="cal-row ${isNext ? 'next' : ''}">
      <span class="cal-round">${r.round}</span>
      <span class="cal-name">${r.name.length <= 12 ? r.name + ' GP' : r.name}</span>
      ${sprint}
      <span class="cal-date">${formatRaceDate(r.gp)}</span>
    </div>`;
  }).join('');
}

// ── DESKTOP: floating popup near anchor ──────────────────────────────────────
function createCalDesktop(data, anchorEl) {
  closeCalPopup();
  const popup = document.createElement('div');
  popup.className = 'cal-popup cal-popup--desktop';
  popup.innerHTML = `<div class="cal-body">${buildCalRows(data)}</div>`;
  document.body.appendChild(popup);
  calPopup = popup;

  // Position below + right-aligned to anchor
  const rect = anchorEl.getBoundingClientRect();
  const pw = popup.offsetWidth || 290;
  const left = Math.max(12, Math.min(rect.right - pw, window.innerWidth - pw - 12));
  popup.style.top  = `${rect.bottom + 8}px`;
  popup.style.left = `${left}px`;

  popup.addEventListener('mouseenter', () => clearTimeout(calHideTimer));
  popup.addEventListener('mouseleave', hideCalPopup);
}

// ── MOBILE: right-side drawer with overlay ───────────────────────────────────
function createCalMobile(data) {
  closeCalPopup();

  const overlay = document.createElement('div');
  overlay.className = 'cal-overlay';
  overlay.addEventListener('click', closeCalPopup);
  document.body.appendChild(overlay);
  calOverlay = overlay;

  const popup = document.createElement('div');
  popup.className = 'cal-popup';
  popup.innerHTML = `
    <div class="cal-drawer-header">
      <span>F1 ${data.season || ''} Calendar</span>
      <button class="cal-drawer-close" aria-label="Close">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    </div>
    <div class="cal-body">${buildCalRows(data)}
    <div class="drawer-support" style="margin-top:0;border-top:none">
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="#e10600"><path d="M12 21.593c-5.63-5.539-11-10.297-11-14.402 0-3.791 3.068-5.191 5.281-5.191 1.312 0 4.151.501 5.719 4.457 1.59-3.968 4.464-4.447 5.726-4.447 2.54 0 5.274 1.621 5.274 5.181 0 4.069-5.136 8.625-11 14.402z"/></svg>
      <p class="drawer-support-title">Support F1 Newsletter</p>
      <p class="drawer-support-desc">If you enjoy F1 Newsletter, consider buying me a coffee or sending a tip via PayPal.</p>
      <a href="https://buymeacoffee.com/f1newsletter" target="_blank" rel="noopener" class="donate-btn donate-bmc donate-lg">
        <img src="https://cdn.simpleicons.org/buymeacoffee/000000" width="16" height="16" alt="">Buy me a coffee
      </a>
      <a href="https://www.paypal.com/ncp/payment/RQUQ8N3AHX5SG" target="_blank" rel="noopener" class="donate-btn donate-pp donate-lg">
        <img src="https://cdn.simpleicons.org/paypal/FFFFFF" width="16" height="16" alt="">PayPal
      </a>
    </div></div>`;

  popup.querySelector('.cal-drawer-close').addEventListener('click', closeCalPopup);
  document.body.appendChild(popup);
  calPopup = popup;
  document.body.style.overflow = 'hidden';
}

function closeCalPopup() {
  clearTimeout(calHideTimer);
  if (calPopup)   { calPopup.remove();   calPopup   = null; }
  if (calOverlay) { calOverlay.remove(); calOverlay = null; }
  document.body.style.overflow = '';
}

function hideCalPopup() {
  calHideTimer = setTimeout(closeCalPopup, 150);
}

(function initCalHover() {
  const el = document.getElementById('nextSession');
  if (!el) return;
  el.style.cursor = 'pointer';

  // Desktop: hover
  el.addEventListener('mouseenter', async () => {
    if (window.innerWidth <= 768) return;
    clearTimeout(calHideTimer);
    const data = await loadCalendar();
    if (data.races?.length) createCalDesktop(data, el);
  });
  el.addEventListener('mouseleave', () => {
    if (window.innerWidth > 768) hideCalPopup();
  });

  // Mobile: click/tap
  el.addEventListener('click', async (e) => {
    if (window.innerWidth > 768) return;
    e.stopPropagation();
    if (calPopup) { closeCalPopup(); return; }
    const data = await loadCalendar();
    if (data.races?.length) createCalMobile(data);
  });
})();

// ── UUID TOKEN (anti-spam) ────────────────────────────────────────────────────
function getToken() {
  let t = localStorage.getItem('f1nl_token');
  if (!t) {
    t = crypto.randomUUID();
    localStorage.setItem('f1nl_token', t);
  }
  return t;
}
const USER_TOKEN = getToken();

// articleId → like count  (populated from /api/likes)
let likeCounts = {};
// Set of articleIds liked by this browser
const likedByMe = new Set(JSON.parse(localStorage.getItem('f1nl_liked') || '[]'));

function saveLiked() {
  localStorage.setItem('f1nl_liked', JSON.stringify([...likedByMe]));
}

async function loadLikes() {
  try {
    const res = await fetch('/api/likes');
    if (res.ok) likeCounts = await res.json();
  } catch (_) {}
}

// Silent one-way like on article open (no toggle)
async function autoLike(articleId) {
  if (likedByMe.has(articleId)) return; // already counted
  likedByMe.add(articleId);
  likeCounts[articleId] = (likeCounts[articleId] || 0) + 1;
  saveLiked();
  const btn = document.querySelector(`.like-btn[data-id="${CSS.escape(articleId)}"]`);
  if (btn) updateLikeBtn(btn, articleId);
  try {
    const res = await fetch('/api/like', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ articleId, token: USER_TOKEN })
    });
    if (res.ok) {
      const d = await res.json();
      likeCounts[articleId] = d.count;
      saveLiked();
      if (btn) updateLikeBtn(btn, articleId);
    }
  } catch (_) {}
}

async function toggleLike(articleId, btnEl) {
  const wasLiked = likedByMe.has(articleId);
  // Optimistic update
  const delta = wasLiked ? -1 : 1;
  likeCounts[articleId] = Math.max(0, (likeCounts[articleId] || 0) + delta);
  wasLiked ? likedByMe.delete(articleId) : likedByMe.add(articleId);
  saveLiked();
  updateLikeBtn(btnEl, articleId);

  try {
    const res = await fetch('/api/like', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ articleId, token: USER_TOKEN })
    });
    const data = await res.json();
    if (res.ok) {
      likeCounts[articleId] = data.count;
      data.liked ? likedByMe.add(articleId) : likedByMe.delete(articleId);
      saveLiked();
      updateLikeBtn(btnEl, articleId);
    } else if (res.status === 429) {
      // Revert optimistic update on rate-limit
      likeCounts[articleId] = data.count;
      wasLiked ? likedByMe.add(articleId) : likedByMe.delete(articleId);
      saveLiked();
      updateLikeBtn(btnEl, articleId);
    }
  } catch (_) {
    // Revert on network error
    likeCounts[articleId] = Math.max(0, (likeCounts[articleId] || 0) - delta);
    wasLiked ? likedByMe.add(articleId) : likedByMe.delete(articleId);
    saveLiked();
    updateLikeBtn(btnEl, articleId);
  }
}

function updateLikeBtn(btn, articleId) {
  if (!btn) return;
  const count = likeCounts[articleId] || 0;
  btn.classList.toggle('liked', count > 0);
  btn.querySelector('.lc').textContent = count > 0 ? count : '';
  btn.title = likedByMe.has(articleId) ? 'Remove recommendation' : 'Worth reading';
}

const REFRESH_INTERVAL = 15 * 60 * 1000; // 15 minutes
let refreshTimer = null;
let countdownTimer = null;
let nextRefreshAt = null;
let isLoading = false;

function timeAgo(isoString) {
  const diff = Date.now() - new Date(isoString).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function setStatus(state, text) {
  const dot  = document.getElementById('statusDot');
  const info = document.getElementById('refreshInfo');
  dot.className = 'status-dot ' + (state || '');
  info.textContent = text || '';
}

function updateCountdown() {
  if (!nextRefreshAt) return;
  const secs = Math.max(0, Math.round((nextRefreshAt - Date.now()) / 1000));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  setStatus('live', `Next refresh in ${m}:${String(s).padStart(2, '0')}`);
}

function startCountdown() {
  clearInterval(countdownTimer);
  nextRefreshAt = Date.now() + REFRESH_INTERVAL;
  countdownTimer = setInterval(updateCountdown, 1000);
  updateCountdown();
}

function skeletonCards(n = 4) {
  return Array.from({ length: n }, () => `
    <div class="skeleton">
      <div class="skel-line short"></div>
      <div class="skel-line tall"></div>
      <div class="skel-line med"></div>
      <div class="skel-line short"></div>
    </div>`).join('');
}

// Driver page slug = ASCII surname (matches the server's slugify(kw[0])).
// e.g. "Nico Hülkenberg" → "hulkenberg", "Andrea Kimi Antonelli" → "antonelli"
function driverSlug(name) {
  return name.split(' ').slice(-1)[0].toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
}

function renderColumns(teams) {
  const scroll = document.getElementById('columnsScroll');
  scroll.innerHTML = '';
  teams.forEach(team => {
    const col = document.createElement('div');
    col.className = 'column';
    col.id = `col-${team.id}`;
    col.style.setProperty('--team-color', team.color);

    const driverSpans = team.drivers
      .map(d => `<a class="driver-link" href="/driver/${driverSlug(d)}" title="${escHtml(d)} — driver news">${escHtml(d)}</a>`)
      .join('<span style="color:var(--text-dim)"> · </span>');

    // Header: whole tab links to the team (stretched .column-header-hit), but
    // driver names sit above it and link to each driver's own page.
    col.innerHTML = `
      <div class="column-header">
        <a class="column-header-hit" href="/team/${team.id}" aria-label="${escHtml(team.name)} news" title="${escHtml(team.name)} — full news page"></a>
        <div class="column-header-top">
          <div class="team-name-row">
            <div class="team-color-bar"></div>
            <div class="team-name">${team.name}</div>
          </div>
          <div class="article-count" id="count-${team.id}">…</div>
        </div>
        <div class="team-drivers">${driverSpans}</div>
        <span class="team-header-go" aria-hidden="true">›</span>
      </div>
      <div class="column-body" id="body-${team.id}">${skeletonCards()}</div>
    `;
    scroll.appendChild(col);
  });
}

// First column: our own stories. Stays first, reorderColumns() only moves teams.
function renderTopStories(list) {
  const scroll = document.getElementById('columnsScroll');
  let col = document.getElementById('col-top');
  if (!list || !list.length) { col?.remove(); return; }
  if (!col) {
    col = document.createElement('div');
    col.className = 'column column-top';
    col.id = 'col-top';
    col.style.setProperty('--team-color', '#e10600');
    col.innerHTML = `
      <div class="column-header">
        <a class="column-header-hit" href="/news" aria-label="All Top Stories" title="All Top Stories"></a>
        <div class="column-header-top">
          <div class="team-name-row">
            <div class="team-color-bar"></div>
            <div class="team-name">Top Stories</div>
          </div>
          <div class="article-count" id="count-top"></div>
        </div>
        <div class="team-drivers">Original stories by F1newsletter.com</div>
        <span class="team-header-go" aria-hidden="true">›</span>
      </div>
      <div class="column-body" id="body-top"></div>`;
    scroll.prepend(col);
  }
  document.getElementById('count-top').textContent = list.length;
  renderArticles('top', list);
}

function renderArticles(teamId, articles, teamColor) {
  const body = document.getElementById(`body-${teamId}`);
  if (!body) return;

  // Points badge is managed by updateColumnPoints() — don't overwrite it here

  if (!articles.length) {
    body.innerHTML = `<div class="no-articles">No recent news found for this team.</div>`;
    return;
  }

  body.innerHTML = articles.map(buildArticleCardHTML).join('');
  bindArticleEvents(body);
}

// Single source of truth for an article card (homepage columns + team feed)
const LIKE_SVG_PATH = 'M2 21h4V9H2v12zm20-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L13.17 1 7.59 6.59C7.22 6.95 7 7.45 7 8v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z';
function buildArticleCardHTML(a) {
  const imgHtml = a.image
    ? `<img class="article-img" src="${escHtml(a.image)}" alt="${escHtml(a.title)}" loading="lazy" onerror="this.remove()">`
    : '';
  const count   = likeCounts[a.id] || 0;
  const isLiked = likedByMe.has(a.id);
  return `
      <a class="article" href="${escHtml(a.link)}"${a.link.startsWith('/') ? '' : ' target="_blank" rel="noopener noreferrer"'} data-aid="${escHtml(a.id)}" data-pub="${escHtml(a.published || '')}">
        <div class="article-meta">
          <span class="article-source">${escHtml(a.source)}</span>
          <span class="article-time">${timeAgo(a.published)}</span>
        </div>
        <div class="article-row">
          <h2 class="article-title">${escHtml(a.title)}</h2>
          <button class="like-btn${count > 0 ? ' liked' : ''}" data-id="${escHtml(a.id)}" title="${isLiked ? 'Remove recommendation' : 'Worth reading'}">
            <svg viewBox="0 0 24 24" fill="currentColor" width="11" height="11"><path d="${LIKE_SVG_PATH}"/></svg>
            <span class="lc">${count > 0 ? count : ''}</span>
          </button>
        </div>
        ${a.link.startsWith('/') && a.summary ? `<p class="article-lead">${escHtml(a.summary)}</p>` : ''}
        ${imgHtml}
      </a>`;
}

// Feed page (team/driver/gp): refresh this page's bucket on the same 15-min
// cadence as the homepage, driving the header countdown ("Next refresh in m:ss").
// Uses the lean /api/feed/:type/:key endpoint (one bucket, not all of /api/news).
let teamRefreshTimer = null;
async function loadFeedNews(type, key) {
  setStatus('spin', 'Fetching news…');
  try {
    const res = await fetch(`/api/feed/${type}/${encodeURIComponent(key)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const arts = data.articles || [];
    const feed = document.querySelector('.team-feed');
    if (feed && arts.length) {
      feed.innerHTML = arts.map(buildArticleCardHTML).join('');
      bindArticleEvents(feed);
      requestAnimationFrame(layoutTeamMasonry);
    }
    // Sync the countdown to the server's actual fetch time
    const elapsed   = data.fetchedAt ? Date.now() - new Date(data.fetchedAt).getTime() : 0;
    const remaining = Math.max(10000, REFRESH_INTERVAL - elapsed);
    nextRefreshAt = Date.now() + remaining;
    clearInterval(countdownTimer);
    countdownTimer = setInterval(updateCountdown, 1000);
    updateCountdown();
    clearTimeout(teamRefreshTimer);
    teamRefreshTimer = setTimeout(() => loadFeedNews(type, key), remaining);
  } catch (_) {
    setStatus('error', 'Refresh failed — retry in 1 min');
    clearTimeout(teamRefreshTimer);
    teamRefreshTimer = setTimeout(() => loadFeedNews(type, key), 60000);
  }
}

// Wire like buttons + auto-like on a container of .article cards
function bindArticleEvents(root) {
  // Like button — explicit click (toggle)
  root.querySelectorAll('.like-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      btn.classList.add('pop');
      btn.addEventListener('animationend', () => btn.classList.remove('pop'), { once: true });
      toggleLike(btn.dataset.id, btn);
    });
  });

  // Article link — auto-like on open (one-way, silent)
  root.querySelectorAll('[data-aid]').forEach(link => {
    link.addEventListener('click', e => {
      if (e.target.closest('.like-btn')) return; // handled above
      autoLike(link.dataset.aid);
    });
  });
}

// Team page: articles are server-rendered — refine times + wire likes
function wireServerArticles() {
  const feed = document.querySelector('.team-feed');
  if (!feed) return;
  feed.querySelectorAll('[data-pub]').forEach(a => {
    const t = a.querySelector('.article-time');
    if (t && a.dataset.pub) t.textContent = timeAgo(a.dataset.pub);
  });
  feed.querySelectorAll('.like-btn').forEach(btn => updateLikeBtn(btn, btn.dataset.id));
  bindArticleEvents(feed);
}

// Shortest-column masonry: places cards left→right in chronological order,
// dropping each next card into the currently shortest column so heights stay
// even and there are no vertical gaps. CSS columns can't do this (column-major).
function layoutTeamMasonry() {
  const feed = document.querySelector('.team-feed');
  if (!feed) return;
  const cards = [...feed.children].filter(c => c.classList.contains('article'));
  if (!cards.length) return;

  const gap = 12, target = 300;
  const width = feed.clientWidth;
  const nCols = Math.max(1, Math.floor((width + gap) / (target + gap)));

  // 1 column (mobile) — fall back to natural grid flow
  if (nCols <= 1) {
    feed.classList.remove('masonry-on');
    feed.style.height = '';
    cards.forEach(c => { c.style.position = ''; c.style.width = ''; c.style.left = ''; c.style.top = ''; });
    return;
  }

  const colW = (width - gap * (nCols - 1)) / nCols;
  feed.classList.add('masonry-on');
  cards.forEach(c => { c.style.width = colW + 'px'; });

  const heights = new Array(nCols).fill(0);
  cards.forEach(card => {
    let m = 0;
    for (let i = 1; i < nCols; i++) if (heights[i] < heights[m]) m = i;
    card.style.left = Math.round(m * (colW + gap)) + 'px';
    card.style.top  = Math.round(heights[m]) + 'px';
    heights[m] += card.offsetHeight + gap;
  });
  feed.style.height = Math.ceil(Math.max(...heights)) + 'px';
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loadNews() {
  if (isLoading) return;
  isLoading = true;

  const loading = document.getElementById('loadingScreen');
  const errorScreen = document.getElementById('errorScreen');
  const scroll = document.getElementById('columnsScroll');
  setStatus('spin', 'Fetching news…');

  // First load — show full loading screen
  if (!scroll.children.length) {
    loading.classList.remove('hidden');
    errorScreen.classList.add('hidden');
  }

  const url = '/api/news';

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    loading.classList.add('hidden');
    errorScreen.classList.add('hidden');

    // Build teamId → color map
    data.teams.forEach(t => { teamColors[t.id] = t.color; });
    populateDrawer(); // re-render drawer now that colors are available

    // Build columns on first load
    if (!scroll.children.length) {
      renderColumns(data.teams);
      updateColumnPoints();              // standings may have arrived before columns existed
      if (lastConstructors.length) reorderColumns(lastConstructors); // apply saved order
    }

    renderTopStories(data.stories);

    // Populate articles
    data.teams.forEach(team => {
      renderArticles(team.id, data.news[team.id] || [], team.color);
    });

    const when = new Date(data.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setStatus('live', `Updated ${when} · ${data.totalArticles} articles${data.cached ? ' (cached)' : ''}`);

    // Sync countdown to server's actual fetchedAt, not to page load time
    const elapsed  = Date.now() - new Date(data.fetchedAt).getTime();
    const remaining = Math.max(10000, REFRESH_INTERVAL - elapsed);
    clearInterval(countdownTimer);
    nextRefreshAt = Date.now() + remaining;
    countdownTimer = setInterval(updateCountdown, 1000);
    updateCountdown();

    // Schedule next fetch to match server cache expiry
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => loadNews(), remaining);

  } catch (err) {
    console.error(err);
    loading.classList.add('hidden');
    if (!scroll.children.length) {
      errorScreen.classList.remove('hidden');
      document.getElementById('errorMsg').textContent =
        'Could not load news. Check that the server is running.';
    } else {
      setStatus('error', 'Refresh failed — will retry in 1 min');
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => loadNews(), 60000);
    }
  } finally {
    isLoading = false;
  }
}

// ── NEXT SESSION COUNTDOWN ───────────────────────────────────────────────────

let nextSessionData = null;
let sessionCountdownTimer = null;

function formatCountdown(ms) {
  if (ms <= 0) return null;
  const totalSecs = Math.floor(ms / 1000);
  const d = Math.floor(totalSecs / 86400);
  const h = Math.floor((totalSecs % 86400) / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const s = totalSecs % 60;

  if (d >= 10) return `${d}d`;   // off-season: keep it short enough for the mobile header
  if (d > 0)  return `${d}d ${h}h ${m}m`;
  if (h > 0)  return `${h}h ${m}m`;
  if (m >= 5) return `${m}m`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function tickSessionCountdown() {
  const el    = document.getElementById('nsText');
  const flag  = document.getElementById('nsFlag');
  if (!el || !nextSessionData || !nextSessionData.session) return;

  const now   = Date.now();
  const start = new Date(nextSessionData.startISO).getTime();
  const end   = new Date(nextSessionData.endISO).getTime();

  if (nextSessionData.allDay && now < end) {
    // Pre-season test: only dates are known, so count whole days
    const DAY = 24 * 60 * 60 * 1000;
    const label = now < start ? `${Math.ceil((start - now) / DAY)}d` : `Day ${Math.floor((now - start) / DAY) + 1}`;
    flag.className = 'ns-flag' + (now < start ? '' : ' live');
    el.innerHTML = `<strong>${nextSessionData.session}</strong> ${nextSessionData.gp} <span class="ns-dash">— </span>${label}`;
  } else if (now >= start && now < end) {
    // LIVE
    flag.className = 'ns-flag live';
    el.innerHTML = `<strong>${nextSessionData.session}</strong> <span class="ns-live-badge">LIVE</span> — ${nextSessionData.gp}`;
  } else if (now < start) {
    const remaining = start - now;
    const countdown = formatCountdown(remaining);
    const soon = remaining < 60 * 60 * 1000; // under 1 hour
    flag.className = 'ns-flag' + (soon ? ' soon' : '');
    el.innerHTML = `<strong>${nextSessionData.session}</strong> ${nextSessionData.gp} — ${countdown}`;
  } else {
    // Session ended, refresh next-session data
    clearInterval(sessionCountdownTimer);
    loadNextSession();
  }
}

async function loadNextSession() {
  try {
    const res = await fetch('/api/next-session');
    if (!res.ok) return;
    nextSessionData = await res.json();
    if (!nextSessionData?.session) {
      document.getElementById('nsText').textContent = 'Season ended';
      return;
    }
    tickSessionCountdown();
    clearInterval(sessionCountdownTimer);
    sessionCountdownTimer = setInterval(tickSessionCountdown, 1000);
  } catch (e) {
    // non-critical
  }
}

// ── STANDINGS TICKER + COLUMN ORDER ─────────────────────────────────────────

// Maps Jolpica constructor names → our team IDs
const CONSTRUCTOR_TO_ID = {
  'Red Bull':         'redbull',
  'Ferrari':          'ferrari',
  'Mercedes':         'mercedes',
  'McLaren':          'mclaren',
  'Aston Martin':     'astonmartin',
  'Alpine F1 Team':   'alpine',
  'Williams':         'williams',
  'Haas F1 Team':     'haas',
  'Audi':             'audi',
  'RB F1 Team':       'racingbulls',
  'Cadillac':         'cadillac',
  'Cadillac F1 Team': 'cadillac',
};

function reorderColumns(constructors) {
  const scroll = document.getElementById('columnsScroll');
  if (!scroll || !scroll.children.length) return;

  // appendChild moves existing node to end — doing it in standings order sorts them
  for (const c of constructors) {
    const teamId = CONSTRUCTOR_TO_ID[c.name];
    if (!teamId) continue;
    const col = document.getElementById(`col-${teamId}`);
    if (col) scroll.appendChild(col);
  }
}

function buildTickerHTML(data) {
  const drivers = data.drivers.map(d =>
    `<span class="t-pos">${d.pos}.</span><span class="t-code">${d.code}</span><span class="t-pts">${d.points}</span>`
  ).join(`<span class="t-sep">·</span>`);

  return `<span class="t-label">Drivers</span>${drivers}<span class="t-div">‣</span>`;
}

// ── CONSTRUCTOR POINTS BADGE ──────────────────────────────────────────────────

let constructorPoints = {};   // teamId → points string
let lastConstructors  = [];
let lastDrivers       = [];
let teamColors        = {};   // teamId → color (set when news loads)

function updateColumnPoints() {
  for (const [teamId, pts] of Object.entries(constructorPoints)) {
    const el = document.getElementById(`count-${teamId}`);
    if (el) el.innerHTML = `${pts} <span style="font-weight:400;opacity:.7">pts</span>`;
  }
}

let standingsRefreshTimer = null;

async function loadStandings() {
  try {
    const res = await fetch('/api/standings');
    if (!res.ok) return;
    const data = await res.json();

    // Update ticker (drivers only)
    const html = buildTickerHTML(data);
    document.getElementById('tickerA').innerHTML = html;
    document.getElementById('tickerB').innerHTML = html;
    initTickerAnimation();

    // Store for later use (columns may not exist yet)
    lastConstructors = data.constructors;
    lastDrivers      = data.drivers;
    populateDrawer();
    constructorPoints = {};
    for (const c of data.constructors) {
      const teamId = CONSTRUCTOR_TO_ID[c.name];
      if (teamId) constructorPoints[teamId] = c.points;
    }
    updateColumnPoints();

    // Reorder columns by constructor championship (only if columns already exist)
    reorderColumns(data.constructors);

    // Schedule next standings refresh (every 15 min — server caches 30 min)
    clearTimeout(standingsRefreshTimer);
    standingsRefreshTimer = setTimeout(loadStandings, 15 * 60 * 1000);
  } catch (e) {
    // Non-critical — retry in 5 min on error
    standingsRefreshTimer = setTimeout(loadStandings, 5 * 60 * 1000);
  }
}

// Manual refresh removed — auto-refresh every 5 min

// ── TICKER (Safari fix: use px instead of % for translateX) ──────────────────
const tickerTrack = document.getElementById('tickerTrack');

function initTickerAnimation() {
  const halfA = document.getElementById('tickerA');
  const halfB = document.getElementById('tickerB');
  if (!tickerTrack || !halfA) return;

  requestAnimationFrame(() => {
    const contentW = halfA.offsetWidth;
    const wrapW   = tickerTrack.parentElement.offsetWidth;
    if (!contentW || !wrapW) return;

    // Single-copy mode: start off-screen right → scroll to off-screen left → loop
    // The reset (jump back to right) happens off-screen — invisible to user
    halfB.innerHTML = '';
    halfB.style.display = 'none';

    const totalPx  = wrapW + contentW;          // total px to travel
    const speed    = 45;                         // px/sec — comfortable reading speed
    const duration = Math.round(totalPx / speed);

    tickerTrack.style.setProperty('--ts', `${wrapW}px`);     // start: just off-screen right
    tickerTrack.style.setProperty('--te', `-${contentW}px`); // end: just off-screen left

    tickerTrack.style.animation = 'none';
    requestAnimationFrame(() => {
      tickerTrack.style.animation = `ticker-scroll ${duration}s linear infinite`;
    });
  });
}

if (tickerTrack) {
  tickerTrack.addEventListener('mouseenter', () => tickerTrack.style.animationPlayState = 'paused');
  tickerTrack.addEventListener('mouseleave', () => tickerTrack.style.animationPlayState = 'running');
}

// ── MOBILE HAMBURGER DRAWER ───────────────────────────────────────────────────
const drawerOverlay     = document.getElementById('drawerOverlay');
const drawer            = document.getElementById('drawer');
const drawerDriversEl   = document.getElementById('drawerDrivers');
const drawerConstructEl = document.getElementById('drawerConstructors');

function teamColorById(constructorName) {
  const id = CONSTRUCTOR_TO_ID[constructorName]
    || Object.entries(CONSTRUCTOR_TO_ID).find(([k]) =>
        constructorName.includes(k) || k.includes(constructorName))?.[1];
  return id ? (teamColors[id] || 'var(--text-dim)') : 'var(--text-dim)';
}

function populateDrawer() {
  // Drivers tab
  if (lastDrivers.length && drawerDriversEl) {
    drawerDriversEl.innerHTML = lastDrivers.map(d => {
      const color = teamColorById(d.constructor);
      return `<div class="drawer-row">
        <span class="dr-pos">${d.pos}</span>
        <span class="dr-code">${d.code}</span>
        <span class="dr-name">${d.name}</span>
        <span class="dr-team" style="color:${color}">${d.constructor}</span>
        <span class="dr-pts">${d.points}</span>
      </div>`;
    }).join('') + `
    <div class="drawer-support">
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="#e10600"><path d="M12 21.593c-5.63-5.539-11-10.297-11-14.402 0-3.791 3.068-5.191 5.281-5.191 1.312 0 4.151.501 5.719 4.457 1.59-3.968 4.464-4.447 5.726-4.447 2.54 0 5.274 1.621 5.274 5.181 0 4.069-5.136 8.625-11 14.402z"/></svg>
      <p class="drawer-support-title">Support F1 Newsletter</p>
      <p class="drawer-support-desc">If you enjoy F1 Newsletter, consider buying me a coffee or sending a tip via PayPal.</p>
      <a href="https://buymeacoffee.com/f1newsletter" target="_blank" rel="noopener" class="donate-btn donate-bmc donate-lg">
        <img src="https://cdn.simpleicons.org/buymeacoffee/000000" width="16" height="16" alt="">
        Buy me a coffee
      </a>
      <a href="https://www.paypal.com/ncp/payment/RQUQ8N3AHX5SG" target="_blank" rel="noopener" class="donate-btn donate-pp donate-lg">
        <img src="https://cdn.simpleicons.org/paypal/FFFFFF" width="16" height="16" alt="">
        PayPal
      </a>
    </div>`;
  }

  // Constructors tab
  if (lastConstructors.length && drawerConstructEl) {
    drawerConstructEl.innerHTML = lastConstructors.map(c => {
      const color = teamColorById(c.name);
      return `<div class="drawer-row">
        <span class="dr-pos">${c.pos}</span>
        <span class="dr-name" style="flex:1;font-weight:600">${c.name}</span>
        <span class="dr-pts">${c.points}</span>
      </div>`;
    }).join('');
  }
}

// Tab switching
function switchTab(tab) {
  document.querySelectorAll('.drawer-tab').forEach(t => t.classList.remove('active'));
  tab.classList.add('active');
  const isDrivers = tab.id === 'tabDrivers';
  drawerDriversEl.classList.toggle('hidden', !isDrivers);
  drawerConstructEl.classList.toggle('hidden', isDrivers);
}

document.getElementById('tabDrivers').addEventListener('click', e => switchTab(e.currentTarget));
document.getElementById('tabConstructors').addEventListener('click', e => switchTab(e.currentTarget));

function openDrawer()  { drawer.classList.remove('hidden'); drawerOverlay.classList.remove('hidden'); document.body.style.overflow = 'hidden'; }
function closeDrawer() { drawer.classList.add('hidden');    drawerOverlay.classList.add('hidden');    document.body.style.overflow = ''; }

document.getElementById('hamburgerBtn')?.addEventListener('click', openDrawer);
document.getElementById('drawerClose')?.addEventListener('click', closeDrawer);
drawerOverlay?.addEventListener('click', closeDrawer);

// ── EMAIL ANTI-SPAM ───────────────────────────────────────────────────────────
document.querySelectorAll('.footer-email[data-u][data-d]').forEach(el => {
  const addr = el.dataset.u + '@' + el.dataset.d;
  el.innerHTML = `<a href="mailto:${addr}">${addr}</a>`;
});

// ── SUPPORT POPUP ─────────────────────────────────────────────────────────────
const overlay   = document.getElementById('supportOverlay');
const openBtn   = document.getElementById('mobileSupportBtn');
const closeBtn  = document.getElementById('supportClose');

function openSupport()  { overlay.classList.remove('hidden'); document.body.style.overflow = 'hidden'; }
function closeSupport() { overlay.classList.add('hidden');    document.body.style.overflow = ''; }

openBtn.addEventListener('click', openSupport);
closeBtn.addEventListener('click', closeSupport);
overlay.addEventListener('click', e => { if (e.target === overlay) closeSupport(); });

// ── SIDEWAYS SCROLL FOR A PLAIN MOUSE: arrows + wheel over the column headers ─
(function initColumnArrows() {
  const box = document.getElementById('columnsScroll');
  const prev = document.getElementById('colsPrev'), next = document.getElementById('colsNext');
  if (!box || !prev || !next) return;
  const update = () => {
    const max = box.scrollWidth - box.clientWidth;
    prev.hidden = box.scrollLeft < 8;
    next.hidden = box.scrollLeft > max - 8;
  };
  // Move by the columns that fit on screen, keep one visible for orientation
  const go = dir => {
    const w = box.querySelector('.column:last-child')?.offsetWidth || 300;
    box.scrollBy({ left: dir * Math.max(w, box.clientWidth - w), behavior: 'smooth' });
  };
  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  box.addEventListener('scroll', update, { passive: true });
  // Headers do not scroll vertically, so the wheel moves the columns there
  box.addEventListener('wheel', e => {
    if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY) || !e.target.closest('.column-header')) return;
    e.preventDefault();
    box.scrollBy({ left: e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY });
  }, { passive: false });
  new ResizeObserver(update).observe(box);
  new MutationObserver(update).observe(box, { childList: true });
  update();
})();

// ── OUR STORIES: popup over the dashboard + discussion ────────────────────────
// Every story has its own URL. On the homepage it opens in a popup and the
// address bar shows that URL, so refresh, share and Google get the full page.
const homeTitle = document.title;
let storyBox = null;

async function openStory(path, push = true) {
  if (!storyBox) {
    storyBox = document.createElement('div');
    storyBox.className = 'story-overlay hidden';
    storyBox.innerHTML = `<div class="story-popup" role="dialog" aria-modal="true" aria-label="Story" tabindex="-1">
      <button class="story-close" type="button" aria-label="Close"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
      <div class="story-scroll"></div></div>`;
    document.body.appendChild(storyBox);
    storyBox.addEventListener('click', e => { if (e.target === storyBox || e.target.closest('.story-close')) closeStory(); });
  }
  const scroll = storyBox.querySelector('.story-scroll');
  scroll.innerHTML = `<div class="story">${skeletonCards(3)}</div>`;
  storyBox.classList.remove('hidden');
  storyBox.firstElementChild.focus({ preventScroll: true });
  // One history entry however many stories are read in a row → Back returns home
  if (push) history[history.state?.story ? 'replaceState' : 'pushState']({ story: path }, '', path);
  try {
    const res = await fetch(path.replace('/news/', '/api/story/'));
    if (!res.ok) throw new Error(res.status);
    const d = await res.json();
    if (location.pathname !== path) return; // closed meanwhile
    scroll.innerHTML = d.html;
    scroll.scrollTop = 0;
    document.title = d.title;
    initDiscussion(scroll);
  } catch (_) {
    if (location.pathname === path) location.reload(); // fall back to the full page
  }
}
function hideStory() {
  storyBox?.classList.add('hidden');
  if (storyBox) storyBox.querySelector('.story-scroll').innerHTML = ''; // stops videos
  document.title = homeTitle;
}
function closeStory() { history.state?.story ? history.back() : hideStory(); }

if (!document.body.dataset.page) {
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href^="/news/"]');
    if (!a) return;
    e.preventDefault();
    openStory(a.getAttribute('href').split(/[?#]/)[0]);
  });
  window.addEventListener('popstate', () => (history.state?.story ? openStory(history.state.story, false) : hideStory()));
  // On phones the header stays above an open story: tapping the name goes home
  document.querySelector('.header-left')?.addEventListener('click', e => {
    if (storyBox && !storyBox.classList.contains('hidden') && e.target.closest('.f1-logo, .header-titles')) closeStory();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && storyBox && !storyBox.classList.contains('hidden')) closeStory(); });
}

// A story page reached by reloading a popup URL: Back changes the address only,
// so load whatever that address is.
if (document.body.dataset.page === 'story') {
  const here = location.pathname;
  window.addEventListener('popstate', () => { if (location.pathname !== here) location.reload(); });
}

// The page HTML is shared and cached, so the reader's own state is fetched
function initDiscussion(root) {
  const dk = root.querySelector('#discussion');
  if (!dk) return;
  let parent = null;
  const say = (t, ok) => { const m = dk.querySelector('.dc-msg'); if (!m) return; m.textContent = t; m.hidden = !t; m.classList.toggle('ok', !!ok); };
  const api = async (method, path, body) => {
    const res = await fetch(`/api/discussion/${path}`, {
      method, credentials: 'same-origin', headers: { 'X-F1NL': '1', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || 'That did not work. Please try again.');
    return d;
  };
  const load = async () => {
    const d = await api('GET', `story/${dk.dataset.story}`);
    dk.innerHTML = d.html; parent = null;
    dk.querySelectorAll('[data-dc-back]').forEach(a => { a.href += `?back=${encodeURIComponent(`/news/${dk.dataset.story}`)}`; });
  };
  const act = async (btn, fn) => {
    if (btn) btn.disabled = true;
    say('');
    try { await fn(); } catch (e) { say(e.message); }
    if (btn) btn.disabled = false;
  };
  dk.addEventListener('click', e => {
    const b = e.target.closest('[data-dc]');
    if (!b) return;
    const { dc, id, nick } = b.dataset;
    const re = dk.querySelector('.dc-re');
    if (dc === 'reply') {
      parent = id; re.hidden = false; re.firstElementChild.textContent = `Replying to ${nick}`;
      dk.querySelector('textarea').focus();
    }
    if (dc === 'unreply') { parent = null; re.hidden = true; }
    if (dc === 'logout') act(b, async () => { await api('POST', 'logout'); await load(); });
    if (dc === 'delete' && confirm('Delete this comment?')) act(b, async () => { await api('DELETE', `comment/${id}`); await load(); });
    if (dc === 'ban' && confirm(`Block ${nick}?`)) act(b, async () => { await api('POST', `block/${id}`, { on: true }); await load(); });
    if (dc === 'recheck') act(b, async () => { const d = await api('POST', 'check'); await load(); if (!d.member) say('We could not find a membership yet. If you have just joined, try again in a minute.'); });
  });
  dk.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    act(f.querySelector('.btn'), async () => {
      if (f.dataset.dcForm === 'nick') { await api('POST', 'nickname', { nick: f.nick.value }); await load(); return; }
      const { id } = await api('POST', `story/${dk.dataset.story}`, { text: f.text.value, parent });
      await load();
      document.getElementById(`comment-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  });
  const state = new URLSearchParams(location.search).get('discussion');
  load().then(() => {
    if (location.hash) (document.getElementById(location.hash.slice(1)) || dk).scrollIntoView();
    if (state) {
      say(state === 'cancelled' ? 'You cancelled the login.' : 'Login failed. Please try again.');
      history.replaceState(history.state, '', `${location.pathname}#discussion`);
    }
  }).catch(() => { dk.hidden = true; });
}

// Kick off
const PAGE = document.body.dataset.page;
const IS_FEED_PAGE = PAGE === 'team' || PAGE === 'driver' || PAGE === 'gp';
if (IS_FEED_PAGE) {
  const feedKey = document.body.dataset.feed;
  const relayout = () => requestAnimationFrame(layoutTeamMasonry);
  wireServerArticles();                                  // wire + show server-rendered cards immediately
  relayout();
  if (PAGE === 'gp') {                                    // add viewer-local session times
    document.querySelectorAll('.gp-table td[data-utc]').forEach(td => {
      const d = new Date(td.dataset.utc);
      if (!isNaN(d)) td.textContent = `${td.textContent.trim()} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} local`;
    });
  }
  loadLikes().finally(() => loadFeedNews(PAGE, feedKey)); // load like counts, then refresh + start countdown
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
  window.addEventListener('load', relayout);
  let masonryTimer;
  window.addEventListener('resize', () => { clearTimeout(masonryTimer); masonryTimer = setTimeout(relayout, 120); });
} else if (PAGE) {                                        // our stories: no live feed to refresh
  setStatus('live', '');
  initDiscussion(document);
  const relayout = () => requestAnimationFrame(layoutTeamMasonry);
  relayout();
  loadLikes().finally(wireServerArticles);
  window.addEventListener('load', relayout);
  window.addEventListener('resize', relayout);
} else {
  loadLikes().then(() => loadNews());
}
loadStandings();
loadNextSession();

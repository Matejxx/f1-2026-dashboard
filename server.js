const express     = require('express');
const RSSParser   = require('rss-parser');
const path        = require('path');
const compression = require('compression');
const { TEAM_CONTENT } = require('./content');
const stories = require('./lib/stories');

const app = express();
app.set('trust proxy', 1); // Railway's proxy → correct req.ip
app.use(compression()); // gzip všetky odpovede
app.use(express.json());
const PORT = process.env.PORT || 3000;

// Discussion under our own stories (paid, via Whop). It must never take the
// news site down: if its database cannot open, the site runs without it.
let discussion = null;
try {
  discussion = { routes: require('./lib/comments-routes'), enabled: require('./lib/comments').enabled };
} catch (e) {
  console.error('[discussion] disabled:', e.message);
}

// 301 non-www → www (duplicate-content consolidation, matches canonical)
app.use((req, res, next) => {
  // HSTS: browsers skip the http→https hop on repeat visits
  res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  if (req.headers.host === 'f1newsletter.com') {
    return res.redirect(301, `https://www.f1newsletter.com${req.originalUrl}`);
  }
  next();
});

const parser = new RSSParser({
  timeout: 12000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; F1Dashboard/1.0; RSS Reader)',
    'Accept': 'application/rss+xml, application/xml, text/xml, */*'
  },
  customFields: {
    item: [
      ['media:content', 'mediaContent'],
      ['media:thumbnail', 'mediaThumbnail'],
      ['enclosure', 'enclosure'],
    ]
  }
});

const TEAMS = [
  {
    id: 'redbull',
    name: 'Red Bull Racing',
    shortName: 'Red Bull',
    color: '#3671C6',
    accent: '#CC1E4A',
    drivers: ['Max Verstappen', 'Isack Hadjar'],
    keywords: ['red bull', 'verstappen', 'hadjar', 'horner', 'red bull racing', 'rbr']
  },
  {
    id: 'ferrari',
    name: 'Scuderia Ferrari',
    shortName: 'Ferrari',
    color: '#E8002D',
    accent: '#FFCD34',
    drivers: ['Charles Leclerc', 'Lewis Hamilton'],
    keywords: ['ferrari', 'leclerc', 'hamilton', 'maranello', 'scuderia', 'vasseur']
  },
  {
    id: 'mercedes',
    name: 'Mercedes-AMG',
    shortName: 'Mercedes',
    color: '#27F4D2',
    accent: '#000000',
    drivers: ['George Russell', 'Andrea Kimi Antonelli'],
    keywords: ['mercedes', 'russell', 'antonelli', 'brackley', 'wolff', 'amg petronas']
  },
  {
    id: 'mclaren',
    name: 'McLaren',
    shortName: 'McLaren',
    color: '#FF8000',
    accent: '#000000',
    drivers: ['Lando Norris', 'Oscar Piastri'],
    keywords: ['mclaren', 'norris', 'piastri', 'woking', 'brown', 'stella', 'mcl']
  },
  {
    id: 'astonmartin',
    name: 'Aston Martin',
    shortName: 'Aston Martin',
    color: '#229971',
    accent: '#FFFFFF',
    drivers: ['Fernando Alonso', 'Lance Stroll'],
    keywords: ['aston martin', 'alonso', 'stroll', 'krack', 'aramco']
  },
  {
    id: 'alpine',
    name: 'Alpine F1',
    shortName: 'Alpine',
    color: '#0090FF',
    accent: '#FF87BC',
    drivers: ['Pierre Gasly', 'Franco Colapinto'],
    keywords: ['alpine', 'gasly', 'colapinto', 'enstone', 'renault f1', 'famin']
  },
  {
    id: 'williams',
    name: 'Williams Racing',
    shortName: 'Williams',
    color: '#00A3E0',
    accent: '#FFFFFF',
    drivers: ['Carlos Sainz', 'Alexander Albon'],
    keywords: ['williams', 'sainz', 'albon', 'grove', 'vowles']
  },
  {
    id: 'haas',
    name: 'Haas F1 Team',
    shortName: 'Haas',
    color: '#B6BABD',
    accent: '#E8002D',
    drivers: ['Esteban Ocon', 'Oliver Bearman'],
    keywords: ['haas', 'ocon', 'bearman', 'komatsu', 'kannapolis']
  },
  {
    id: 'audi',
    name: 'Audi F1 Team',
    shortName: 'Audi',
    color: '#BB0A21',
    accent: '#C0C0C0',
    drivers: ['Nico Hülkenberg', 'Gabriel Bortoleto'],
    keywords: ['audi', 'sauber', 'hulkenberg', 'hülkenberg', 'bortoleto', 'hinwil']
  },
  {
    id: 'racingbulls',
    name: 'Racing Bulls',
    shortName: 'Racing Bulls',
    color: '#5E67D2',
    accent: '#CC1E4A',
    drivers: ['Liam Lawson', 'Arvid Lindblad'],
    keywords: ['racing bulls', 'rb f1', 'lawson', 'lindblad', 'faenza', 'alphatauri']
  },
  {
    id: 'cadillac',
    name: 'Cadillac F1 Team',
    shortName: 'Cadillac',
    color: '#CC0000',
    accent: '#B8A46E',
    drivers: ['Valtteri Bottas', 'Sergio Pérez'],
    keywords: ['cadillac', 'andretti', 'bottas', 'perez', 'pérez', 'twg']
  }
];

// ASCII slug from any string (strips diacritics: Hülkenberg → hulkenberg)
function slugify(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// 22 drivers, derived from TEAMS. slug = ASCII surname; kw = surname variants for
// article matching. Matching uses word boundaries so 'stroll' the verb / 'perez'
// inside another word don't false-positive.
const DRIVERS = [
  { name: 'Max Verstappen',        teamId: 'redbull',     kw: ['verstappen'] },
  { name: 'Isack Hadjar',          teamId: 'redbull',     kw: ['hadjar'] },
  { name: 'Charles Leclerc',       teamId: 'ferrari',     kw: ['leclerc'] },
  { name: 'Lewis Hamilton',        teamId: 'ferrari',     kw: ['hamilton'] },
  { name: 'George Russell',        teamId: 'mercedes',    kw: ['russell'] },
  { name: 'Andrea Kimi Antonelli', teamId: 'mercedes',    kw: ['antonelli'] },
  { name: 'Lando Norris',          teamId: 'mclaren',     kw: ['norris'] },
  { name: 'Oscar Piastri',         teamId: 'mclaren',     kw: ['piastri'] },
  { name: 'Fernando Alonso',       teamId: 'astonmartin', kw: ['alonso'] },
  { name: 'Lance Stroll',          teamId: 'astonmartin', kw: ['stroll'] },
  { name: 'Pierre Gasly',          teamId: 'alpine',      kw: ['gasly'] },
  { name: 'Franco Colapinto',      teamId: 'alpine',      kw: ['colapinto'] },
  { name: 'Carlos Sainz',          teamId: 'williams',    kw: ['sainz'] },
  { name: 'Alexander Albon',       teamId: 'williams',    kw: ['albon'] },
  { name: 'Esteban Ocon',          teamId: 'haas',        kw: ['ocon'] },
  { name: 'Oliver Bearman',        teamId: 'haas',        kw: ['bearman'] },
  { name: 'Nico Hülkenberg',       teamId: 'audi',        kw: ['hulkenberg', 'hülkenberg'] },
  { name: 'Gabriel Bortoleto',     teamId: 'audi',        kw: ['bortoleto'] },
  { name: 'Liam Lawson',           teamId: 'racingbulls', kw: ['lawson'] },
  { name: 'Arvid Lindblad',        teamId: 'racingbulls', kw: ['lindblad'] },
  { name: 'Valtteri Bottas',       teamId: 'cadillac',    kw: ['bottas'] },
  { name: 'Sergio Pérez',          teamId: 'cadillac',    kw: ['perez', 'pérez'] },
].map(d => ({
  ...d,
  slug: slugify(d.kw[0]),
  re: new RegExp(`\\b(${d.kw.join('|')})\\b`, 'i')
}));
const DRIVER_BY_SLUG = Object.fromEntries(DRIVERS.map(d => [d.slug, d]));

function getMatchingDrivers(article) {
  const text = `${article.title || ''} ${article.summary || ''}`;
  const matched = [];
  for (const d of DRIVERS) if (d.re.test(text)) matched.push(d.slug);
  return matched;
}

const GN = (q) => `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`;

const RSS_FEEDS = [
  // General F1 sources
  { name: 'Autosport',      url: 'https://www.autosport.com/rss/f1/news/' },
  { name: 'The Race',       url: 'https://the-race.com/feed/' },
  { name: 'RaceFans',       url: 'https://www.racefans.net/feed/' },
  { name: 'MotorsportWeek', url: 'https://www.motorsportweek.com/feed/' },
  { name: 'F1 Technical',   url: 'https://www.f1technical.net/rss/news' },
  { name: 'Crash.net',      url: 'https://www.crash.net/rss/f1' },
  { name: 'Motorsport',     url: 'https://www.motorsport.com/rss/f1/news/' },
  { name: 'F1i',            url: 'https://f1i.com/category/formula-1/feed' },
  // Google News — targeted per smaller team
  { name: 'GNews',          url: GN('Audi F1 team formula 1'),           gnews: true },
  { name: 'GNews',          url: GN('Cadillac F1 team formula 1'),        gnews: true },
  { name: 'GNews',          url: GN('"Racing Bulls" F1'),                 gnews: true },
  { name: 'GNews',          url: GN('Haas F1 team'),                      gnews: true },
  { name: 'GNews',          url: GN('Williams Racing F1'),                gnews: true },
  { name: 'GNews',          url: GN('Aston Martin F1 team'),              gnews: true },
  { name: 'GNews',          url: GN('Alpine F1 team Colapinto Gasly'),    gnews: true },
];

let cache = { data: null, timestamp: 0 };
const CACHE_TTL = 15 * 60 * 1000;

function extractImage(item) {
  if (item.mediaContent && item.mediaContent.$) return item.mediaContent.$.url;
  if (item.mediaThumbnail && item.mediaThumbnail.$) return item.mediaThumbnail.$.url;
  if (item.enclosure && item.enclosure.url) return item.enclosure.url;
  const imgMatch = (item.content || item['content:encoded'] || '').match(/<img[^>]+src="([^"]+)"/i);
  if (imgMatch) return imgMatch[1];
  return null;
}

function getMatchingTeams(article) {
  const text = `${article.title || ''} ${article.contentSnippet || ''}`.toLowerCase();
  const matched = [];
  for (const team of TEAMS) {
    if (team.keywords.some(kw => text.includes(kw.toLowerCase()))) {
      matched.push(team.id);
    }
  }
  return matched;
}

function titleKey(title) {
  return title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);
}

async function fetchFeed(feed) {
  try {
    const result = await Promise.race([
      parser.parseURL(feed.url),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 13000))
    ]);
    const limit = feed.gnews ? 100 : 60;
    return result.items.slice(0, limit).map(item => {
      const rawTitle = (item.title || '').replace(/<[^>]+>/g, '').trim();
      let title = rawTitle;
      let source = feed.name;

      if (feed.gnews) {
        // Google News format: "Article title - Publisher Name"
        const sep = rawTitle.search(/\s+[-–]\s+[^-–]{2,40}$/);
        if (sep !== -1) {
          source = rawTitle.slice(sep).replace(/^\s*[-–]\s*/, '').trim();
          title  = rawTitle.slice(0, sep).trim();
        }
      }

      const link = item.link || item.guid || '#';
      return {
        id: item.guid || link || `${feed.name}::${title}`,
        title,
        link,
        summary: (item.contentSnippet || item.summary || '').slice(0, 220),
        published: item.pubDate ? new Date(item.pubDate).toISOString() : new Date().toISOString(),
        source,
        image: extractImage(item),
        _titleKey: titleKey(title)
      };
    });
  } catch (err) {
    console.warn(`[${feed.name}] Failed: ${err.message}`);
    return [];
  }
}

async function buildNewsData() {
  console.log(`[${new Date().toLocaleTimeString()}] Fetching ${RSS_FEEDS.length} RSS feeds...`);

  const results = await Promise.all(RSS_FEEDS.map(fetchFeed));
  const allArticles = results.flat();

  // Deduplicate by URL, with title fallback for Google News redirect links
  const seenUrls   = new Set();
  const seenTitles = new Set();
  const unique = allArticles.filter(a => {
    const isGNews = a.link.includes('news.google.com');
    const key = isGNews ? null : a.link;
    const tk  = a._titleKey;
    if (key && seenUrls.has(key))    return false;
    if (seenTitles.has(tk))          return false;
    if (key) seenUrls.add(key);
    seenTitles.add(tk);
    return true;
  });

  console.log(`  Total unique articles: ${unique.length}`);

  // Assign to teams
  const teamNews = {};
  TEAMS.forEach(t => { teamNews[t.id] = []; });

  for (const article of unique) {
    const teams = getMatchingTeams(article);
    for (const teamId of teams) {
      teamNews[teamId].push(article);
    }
  }

  // Sort newest first, cap at 30 per team
  for (const id of Object.keys(teamNews)) {
    teamNews[id].sort((a, b) => new Date(b.published) - new Date(a.published));
    teamNews[id] = teamNews[id].slice(0, 30);
    console.log(`  ${id}: ${teamNews[id].length} articles`);
  }

  // Per-driver buckets (static driver list → precompute here)
  const driverNews = {};
  DRIVERS.forEach(d => { driverNews[d.slug] = []; });
  for (const article of unique) {
    for (const slug of getMatchingDrivers(article)) driverNews[slug].push(article);
  }
  for (const slug of Object.keys(driverNews)) {
    driverNews[slug].sort((a, b) => new Date(b.published) - new Date(a.published));
    driverNews[slug] = driverNews[slug].slice(0, 30);
  }

  // Flat newest-first list — powers /feed.xml and on-demand per-GP filtering
  const latest = [...unique]
    .sort((a, b) => new Date(b.published) - new Date(a.published))
    .slice(0, 150)
    .map(({ _titleKey, ...a }) => a);

  return {
    teams: TEAMS,
    news: teamNews,
    driverNews,
    latest,
    fetchedAt: new Date().toISOString(),
    totalArticles: unique.length
  };
}

// Short URL slug for a race: "belgian-grand-prix" → "belgian"
function gpSlug(race) {
  return (race.slug || slugify(race.name)).replace(/-grand-prix$/, '').replace(/-gp$/, '');
}

// Articles mentioning a given GP (by race name + circuit location), newest first.
// Computed on demand from the flat `latest` list since GPs come from the calendar.
function gpArticles(race) {
  const list = cache.data?.latest || [];
  const kws = [race.name, race.location].filter(Boolean).map(s => s.toLowerCase());
  if (!kws.length) return [];
  return list.filter(a => {
    const t = `${a.title || ''} ${a.summary || ''}`.toLowerCase();
    return kws.some(k => t.includes(k));
  }).slice(0, 30);
}

// ── NEXT SESSION ─────────────────────────────────────────────────────────────

const SESSION_LABELS = {
  fp1: 'FP1', fp2: 'FP2', fp3: 'FP3',
  qualifying: 'Qualifying',
  sprintQualifying: 'Sprint Quali',
  sprint: 'Sprint',
  gp: 'Race'
};
const SESSION_DURATION_MIN = {
  fp1: 60, fp2: 60, fp3: 60,
  qualifying: 60, sprintQualifying: 45, sprint: 30, gp: 120
};

let calendarCache = { data: null, previous: null, season: null, timestamp: 0 };
const CALENDAR_TTL = 60 * 60 * 1000;

// Race name (sportstimes {year}.json) → ISO country code, for SportsEvent JSON-LD
const GP_COUNTRY = {
  'Australian': 'AU', 'Chinese': 'CN', 'Japanese': 'JP', 'Miami': 'US',
  'Canadian': 'CA', 'Monaco': 'MC', 'Barcelona-Catalunya': 'ES', 'Austrian': 'AT',
  'British': 'GB', 'Belgian': 'BE', 'Hungarian': 'HU', 'Dutch': 'NL',
  'Italian': 'IT', 'Spanish': 'ES', 'Azerbaijan': 'AZ', 'Singapore': 'SG',
  'United States': 'US', 'Mexican': 'MX', 'Brazilian': 'BR', 'Las Vegas': 'US',
  'Qatar': 'QA', 'Abu Dhabi': 'AE',
  'Bahrain': 'BH', 'Saudi Arabian': 'SA', 'Portuguese': 'PT', 'Turkish': 'TR',
  'Bahrain Grand Prix (Malaysia)': 'MY'
};

// Official pre-season tests by season (the calendar source only lists races).
// Dates only: F1 has not published the daily running hours.
const PRE_SEASON_TESTS = {
  2027: [{ name: 'Pre-Season Test', location: 'Bahrain', start: '2027-02-24', end: '2027-02-27', utcOffset: '+03:00' }]
};

async function fetchSeason(year) {
  const res = await fetchWithTimeout(`https://raw.githubusercontent.com/sportstimes/f1/main/_db/f1/${year}.json`);
  if (!res.ok) return null;
  const data = await res.json();
  return data?.races?.length ? data : null;
}

function seasonFinished(data) {
  const lastGp = Math.max(...data.races.map(r => new Date(r.sessions?.gp || 0).getTime()));
  return lastGp + SESSION_DURATION_MIN.gp * 60 * 1000 < Date.now();
}

// Rolls over to next year's calendar by itself once the last race is over (and
// next year's file is published). The season before it is kept so that GP pages
// for races dropped from the new calendar keep working instead of 404ing.
async function loadCalendar() {
  if (calendarCache.data && Date.now() - calendarCache.timestamp <= CALENDAR_TTL) return;
  try {
    let season = new Date().getUTCFullYear();
    let data = await fetchSeason(season);
    if (!data) throw new Error(`no ${season} calendar`);
    let previous = null;
    if (seasonFinished(data)) {
      const next = await fetchSeason(season + 1);
      if (next) { previous = data; data = next; season += 1; }
    }
    if (!previous) previous = await fetchSeason(season - 1).catch(() => null);
    calendarCache = { data, previous, season, timestamp: Date.now() };
  } catch (err) {
    if (!calendarCache.data) throw err;   // otherwise keep serving the stale copy
    console.warn('Calendar refresh failed:', err.message);
  }
}

// Current calendar first, then last season's (for races no longer on it)
function findRace(slug) {
  const bySlug = r => gpSlug(r) === slug;
  return calendarCache.data?.races.find(bySlug) || calendarCache.previous?.races.find(bySlug);
}

function raceYear(race) {
  return race.sessions?.gp ? new Date(race.sessions.gp).getUTCFullYear() : calendarCache.season;
}

// "Bahrain" → "Bahrain Grand Prix"; leaves names that already contain it alone
function gpFullName(race) {
  return /grand prix/i.test(race.name) ? race.name : `${race.name} Grand Prix`;
}

async function fetchNextSession() {
  await loadCalendar();

  const races = calendarCache.data.races;
  const nowDate = new Date();

  for (const race of races) {
    const sessions = Object.entries(race.sessions || {});
    sessions.sort((a, b) => new Date(a[1]) - new Date(b[1]));

    for (const [key, isoTime] of sessions) {
      const start = new Date(isoTime);
      const durationMs = (SESSION_DURATION_MIN[key] || 60) * 60 * 1000;
      const end = new Date(start.getTime() + durationMs);

      if (end > nowDate) {
        const SHORT_GP = { 'Barcelona-Catalunya': 'Barcelona' };
        const gpName = SHORT_GP[race.name] || race.name;
        return {
          session: SESSION_LABELS[key] || key,
          gp: gpName.replace(' Grand Prix', ' GP'),
          raceName: race.name,
          location: race.location || '',
          round: race.round,
          season: calendarCache.season,
          startISO: start.toISOString(),
          endISO: end.toISOString(),
          isLive: start <= nowDate && end > nowDate
        };
      }
    }
  }
  return null;
}

// Pre-season test as a header-countdown entry. allDay: only dates are known, so
// the client counts whole days. SEO markup keeps using the next race session.
function nextTest() {
  const now = Date.now();
  for (const t of PRE_SEASON_TESTS[calendarCache.season] || []) {
    const start = new Date(`${t.start}T00:00:00${t.utcOffset}`);
    const end = new Date(new Date(`${t.end}T00:00:00${t.utcOffset}`).getTime() + 24 * 60 * 60 * 1000);
    if (end.getTime() <= now) continue;
    return {
      session: 'Testing', gp: t.location, location: t.location, season: calendarCache.season,
      startISO: start.toISOString(), endISO: end.toISOString(),
      isLive: start.getTime() <= now, allDay: true
    };
  }
  return null;
}

app.get('/api/next-session', async (req, res) => {
  try {
    const race = await fetchNextSession();
    const test = nextTest();
    const data = test && (!race || test.startISO < race.startISO) ? test : race;
    res.json(data || { session: null });
  } catch (err) {
    console.warn('Next session fetch failed:', err.message);
    res.status(500).json({ error: 'Could not fetch schedule' });
  }
});

// ── CALENDAR ─────────────────────────────────────────────────────────────────

app.get('/api/calendar', async (req, res) => {
  try {
    await loadCalendar();
    const races = calendarCache.data?.races || [];
    const now = new Date();
    const formatted = races.map(r => {
      const gpDate = r.sessions.gp ? new Date(r.sessions.gp) : null;
      const fp1Date = r.sessions.fp1 ? new Date(r.sessions.fp1) : null;
      const isSprint = !!(r.sessions.sprint);
      return {
        round: r.round,
        name: r.name,
        location: r.location || '',
        fp1: r.sessions.fp1 || null,
        gp: r.sessions.gp || null,
        sprint: isSprint,
        past: gpDate ? gpDate < now : false,
        upcoming: fp1Date ? fp1Date > now : false
      };
    });
    res.json({ races: formatted, tests: PRE_SEASON_TESTS[calendarCache.season] || [], season: calendarCache.season });
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch calendar' });
  }
});

// ── STANDINGS ────────────────────────────────────────────────────────────────

let standingsCache = { data: null, timestamp: 0 };
const STANDINGS_TTL  = 30 * 60 * 1000;
const FETCH_TIMEOUT  = 10 * 1000;
const STANDINGS_FILE = path.join(__dirname, 'standings_cache.json');
// Final 2026 standings, committed to the repo: Railway's disk is wiped on every
// deploy and Jolpica answers its servers with 403, so a fresh deploy would
// otherwise have no standings at all.
const STANDINGS_SNAPSHOT = path.join(__dirname, 'standings_2026_final.json');

// Persist standings to disk (survives process restarts)
async function saveStandingsToDisk(data) {
  try { await fs.writeFile(STANDINGS_FILE, JSON.stringify(data)); } catch (_) {}
}

// Load standings from disk (fallback when Jolpica is down)
async function loadStandingsFromDisk() {
  for (const file of [STANDINGS_FILE, STANDINGS_SNAPSHOT]) {
    try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch (_) {}
  }
  return null;
}

// Pre-load disk cache on startup
loadStandingsFromDisk().then(data => {
  if (data) {
    standingsCache = { data, timestamp: Date.now() - STANDINGS_TTL + (5 * 60 * 1000) };
    console.log('📦 Loaded standings from disk cache');
  }
});

function fetchWithTimeout(url, ms = FETCH_TIMEOUT) {
  return Promise.race([
    fetch(url),
    new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout: ${url}`)), ms))
  ]);
}

async function fetchStandings() {
  const [dRes, cRes] = await Promise.all([
    fetchWithTimeout('https://api.jolpi.ca/ergast/f1/2026/driverStandings.json'),
    fetchWithTimeout('https://api.jolpi.ca/ergast/f1/2026/constructorStandings.json')
  ]);
  if (!dRes.ok || !cRes.ok) throw new Error(`Jolpica HTTP ${dRes.status}/${cRes.status}`);
  const [dData, cData] = await Promise.all([dRes.json(), cRes.json()]);

  const dList = dData.MRData.StandingsTable.StandingsLists[0]?.DriverStandings || [];
  const cList = cData.MRData.StandingsTable.StandingsLists[0]?.ConstructorStandings || [];

  return {
    drivers: dList.map(d => ({
      pos: d.position,
      code: d.Driver.code || d.Driver.familyName.slice(0, 3).toUpperCase(),
      name: `${d.Driver.givenName} ${d.Driver.familyName}`,
      constructor: d.Constructors?.[0]?.name || '',
      points: d.points,
      wins: d.wins
    })),
    constructors: cList.map(c => ({
      pos: c.position,
      name: c.Constructor.name,
      points: c.points,
      wins: c.wins
    })),
    round: dData.MRData.StandingsTable.StandingsLists[0]?.round || '?',
    season: '2026'
  };
}

app.get('/api/standings', async (req, res) => {
  const now = Date.now();
  if (standingsCache.data && (now - standingsCache.timestamp) < STANDINGS_TTL) {
    return res.json(standingsCache.data);
  }
  try {
    const data = await fetchStandings();
    standingsCache = { data, timestamp: now };
    saveStandingsToDisk(data); // write to disk for future fallback
    res.json(data);
  } catch (err) {
    console.warn(`[Standings] Jolpica unavailable: ${err.message}`);
    // 1. try in-memory stale cache
    if (standingsCache.data) {
      standingsCache.timestamp = now - STANDINGS_TTL + (5 * 60 * 1000); // retry in 5 min
      return res.json({ ...standingsCache.data, stale: true });
    }
    // 2. try disk cache
    const diskData = await loadStandingsFromDisk();
    if (diskData) {
      standingsCache = { data: diskData, timestamp: now - STANDINGS_TTL + (5 * 60 * 1000) };
      console.log('[Standings] Serving from disk cache');
      return res.json({ ...diskData, stale: true });
    }
    res.status(503).json({ error: 'Standings temporarily unavailable' });
  }
});

// ── NEWS ──────────────────────────────────────────────────────────────────────

let inFlightNews = null;

// Single-flight rebuild: at most ONE RSS fetch runs at a time, even under
// concurrent load. Prevents a cache stampede from hammering RSS servers.
function refreshNews() {
  if (inFlightNews) return inFlightNews;
  inFlightNews = (async () => {
    try {
      const data = await buildNewsData();
      cache.data = data;
      cache.timestamp = Date.now();
      return data;
    } finally {
      inFlightNews = null;
    }
  })();
  return inFlightNews;
}

async function getNewsData() {
  const now = Date.now();
  const fresh = cache.data && (now - cache.timestamp) < CACHE_TTL;
  if (fresh) return cache.data;
  // Stale-while-revalidate: serve old data instantly, refresh in background.
  if (cache.data) {
    refreshNews().catch(() => {});   // background, swallow errors (keep stale)
    return cache.data;
  }
  // Cold start — no data yet, must wait for the (single-flight) build.
  return refreshNews();
}

app.get('/api/news', async (req, res) => {
  const wasFresh = cache.data && (Date.now() - cache.timestamp) < CACHE_TTL;
  try {
    const data = await getNewsData();
    // Homepage only needs teams + news; driver/latest buckets would ~3x the
    // payload, so they stay in-memory and are served per-page via /api/feed.
    res.json({ stories: stories.list().map(stories.card), teams: data.teams, news: data.news, fetchedAt: data.fetchedAt, totalArticles: data.totalArticles, cached: wasFresh });
  } catch (err) {
    console.error('Build failed:', err);
    if (cache.data) return res.json({ stories: stories.list().map(stories.card), teams: cache.data.teams, news: cache.data.news, fetchedAt: cache.data.fetchedAt, cached: true, stale: true });
    res.status(500).json({ error: 'Failed to fetch news' });
  }
});

// Single-bucket feed for team/driver/gp page client refresh (kept lean; used
// only after load, so it stays under the robots.txt /api/ disallow — the
// article HTML is already server-rendered for crawlers).
app.get('/api/feed/:type/:key', async (req, res) => {
  try {
    const data = await getNewsData().catch(() => cache.data);
    let articles = [];
    if (req.params.type === 'team')        articles = data?.news?.[req.params.key] || [];
    else if (req.params.type === 'driver') articles = data?.driverNews?.[req.params.key] || [];
    else if (req.params.type === 'gp') {
      const race = findRace(req.params.key);
      articles = race ? gpArticles(race) : [];
    }
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json({ articles, fetchedAt: data?.fetchedAt || null });
  } catch (err) {
    res.status(500).json({ error: 'feed failed' });
  }
});

// ── LIKES ─────────────────────────────────────────────────────────────────────

const likes = {
  counts: new Map(),   // articleId → Number
  tokens: new Map(),   // articleId → Set<token>
  ipWindow: new Map(), // ip → { count, resetAt }
};

const IP_MAX   = 30;              // max likes per IP per window
const IP_WIN   = 60 * 60 * 1000; // 1 hour window
const TOKEN_RE = /^[a-f0-9-]{36}$/; // UUID v4 format

function getCount(id) { return likes.counts.get(id) || 0; }

app.get('/api/likes', (req, res) => {
  const out = {};
  for (const [id, n] of likes.counts) if (n > 0) out[id] = n;
  res.json(out);
});

app.post('/api/like', (req, res) => {
  const { articleId, token } = req.body || {};

  if (!articleId || !token || typeof articleId !== 'string' || typeof token !== 'string') {
    return res.status(400).json({ error: 'Bad request' });
  }
  if (articleId.length > 600 || !TOKEN_RE.test(token)) {
    return res.status(400).json({ error: 'Invalid input' });
  }

  // IP rate-limit (only applied to new likes, not unlikes)
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const now = Date.now();
  const ipd = likes.ipWindow.get(ip) || { count: 0, resetAt: now + IP_WIN };
  if (now > ipd.resetAt) { ipd.count = 0; ipd.resetAt = now + IP_WIN; }

  const tokenSet = likes.tokens.get(articleId) || new Set();
  const alreadyLiked = tokenSet.has(token);

  if (alreadyLiked) {
    // Toggle off (unlike) — always allowed
    tokenSet.delete(token);
    const count = Math.max(0, getCount(articleId) - 1);
    likes.counts.set(articleId, count);
    likes.tokens.set(articleId, tokenSet);
    return res.json({ liked: false, count });
  }

  // New like — check IP limit
  if (ipd.count >= IP_MAX) {
    return res.status(429).json({ error: 'Too many likes', count: getCount(articleId) });
  }

  tokenSet.add(token);
  ipd.count++;
  likes.ipWindow.set(ip, ipd);
  const count = getCount(articleId) + 1;
  likes.counts.set(articleId, count);
  likes.tokens.set(articleId, tokenSet);
  res.json({ liked: true, count });
});

// ── STATIC + SERVER ───────────────────────────────────────────────────────────

const fs = require('fs').promises;
const HTML_PATH = path.join(__dirname, 'public/index.html');
let htmlTemplate = null;
// Cache-busting token derived from asset content — changes only when app.js or
// style.css actually change, so restarts/redeploys of identical code don't
// needlessly invalidate every client's cache.
const crypto = require('crypto');
const BUILD = crypto.createHash('md5')
  .update(require('fs').readFileSync(path.join(__dirname, 'public/app.js')))
  .update(require('fs').readFileSync(path.join(__dirname, 'public/style.css')))
  .digest('hex').slice(0, 8);

async function getHtml() {
  if (!htmlTemplate) htmlTemplate = await fs.readFile(HTML_PATH, 'utf8');
  return htmlTemplate;
}

function escapeHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Map constructor names (Jolpica) → team IDs
const CON_TO_ID = {
  'Red Bull':'redbull','Ferrari':'ferrari','Mercedes':'mercedes',
  'McLaren':'mclaren','Aston Martin':'astonmartin','Alpine F1 Team':'alpine',
  'Williams':'williams','Haas F1 Team':'haas','Audi':'audi',
  'RB F1 Team':'racingbulls','Cadillac F1 Team':'cadillac','Cadillac':'cadillac'
};

function findTeamId(constructorName) {
  if (!constructorName) return null;
  if (CON_TO_ID[constructorName]) return CON_TO_ID[constructorName];
  const n = constructorName.toLowerCase();
  for (const [k, v] of Object.entries(CON_TO_ID)) {
    if (n.includes(k.toLowerCase()) || k.toLowerCase().includes(n)) return v;
  }
  return null;
}

function trunc(str, len) {
  return str.length > len ? str.slice(0, len - 1) + '…' : str;
}

// ── DYNAMIC TITLE & DESCRIPTION ───────────────────────────────────────────────
// Title must be deterministic and ≤60 chars: per-request randomness makes Google
// rewrite titles, and everything past ~60 chars is truncated in SERPs. Headlines
// belong in the description/body, never here. Changes only once per race week.
function buildDynamicTitle(nextSession) {
  if (nextSession?.gp) {
    const gpName = nextSession.gp
      .replace(/ GP$/, '')
      .replace(/ Grand Prix$/, '');
    const live = new Date(nextSession.startISO) - Date.now() < 0;
    return `F1 News Today — ${gpName} GP ${nextSession.season}${live ? ' LIVE' : ''} | F1Newsletter.com`;
  }
  return 'F1 News Today — Live Standings & Results | F1Newsletter.com';
}

function buildDynamicDesc(nextSession, newsData, standingsData) {
  let desc = '';

  if (standingsData?.drivers?.[0]) {
    const d = standingsData.drivers[0];
    desc += `F1 2026 leader: ${d.name} (${d.points} pts, ${d.constructor || 'F1'}). `;
  }
  if (nextSession?.session) {
    desc += `Next: ${nextSession.session}, ${nextSession.gp} GP. `;
  }

  // One headline from the constructor leader (deterministic, unlike the title)
  if (newsData && standingsData?.constructors?.[0]) {
    const id = findTeamId(standingsData.constructors[0].name);
    const art = id && (newsData.news[id] || [])[0];
    if (art) desc += trunc(art.title, 60) + ' ';
  }

  desc += '— Latest F1 news today, updated every 15 minutes.';
  return trunc(desc, 160);
}

// ── FAQ JSON-LD ───────────────────────────────────────────────────────────────
function buildFaqLd(nextSession, standingsData) {
  const faqs = [];

  if (standingsData?.drivers?.[0]) {
    const d = standingsData.drivers[0];
    faqs.push({
      q: 'Who leads the F1 2026 Driver Championship?',
      a: `${d.name} leads the 2026 Formula 1 Driver Championship with ${d.points} points, driving for ${d.constructor || 'his team'}.`
    });
  }
  if (standingsData?.constructors?.[0]) {
    const c = standingsData.constructors[0];
    faqs.push({
      q: 'Who leads the F1 2026 Constructor Championship?',
      a: `${c.name} leads the 2026 Formula 1 Constructor Championship with ${c.points} points.`
    });
  }
  if (nextSession?.session) {
    const dt = new Date(nextSession.startISO).toLocaleDateString('en-GB', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
    faqs.push({
      q: `When is the next Formula 1 ${nextSession.season} race?`,
      a: `The next F1 ${nextSession.season} event is ${nextSession.session} at the ${nextSession.gp} on ${dt}.`
    });
  }
  faqs.push({
    q: 'Where can I follow F1 2026 news live?',
    a: 'F1Newsletter.com aggregates live Formula 1 2026 news for all 11 teams — Red Bull, Ferrari, Mercedes, McLaren, Alpine, Aston Martin, Williams, Haas, Audi, Racing Bulls and Cadillac — updated every 15 minutes.'
  });

  if (!faqs.length) return '';
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a }
    }))
  };
  return `<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
}

// Build noscript article list for Google (SSR SEO)
function buildSSRArticles(newsData) {
  const own = stories.list();
  let html = '<noscript><div id="f1-seo-content">\n';
  if (own.length) {
    html += `<section>\n<h2><a href="/news">Top Stories</a></h2>\n<ul>\n${own.map(s => `<li><a href="${s.url}">${escapeHtml(s.title)}</a>: ${escapeHtml(s.description)}</li>`).join('\n')}\n</ul>\n</section>\n`;
  }
  if (!newsData) return html + '</div></noscript>';

  for (const team of newsData.teams) {
    const arts = (newsData.news[team.id] || []).slice(0, 15);
    if (!arts.length) continue;
    html += `<section>\n<h2><a href="/team/${team.id}">F1 2026 ${escapeHtml(team.name)} Latest News</a></h2>\n<ul>\n`;
    for (const a of arts) {
      html += `<li><a href="${escapeHtml(a.link)}" rel="noopener">${escapeHtml(a.title)}</a></li>\n`;
    }
    html += '</ul>\n</section>\n';
  }
  html += '</div></noscript>';
  return html;
}

// Build ItemList JSON-LD for top articles (Google Top Stories eligibility)
function buildItemListLd(newsData) {
  if (!newsData) return '';
  const items = [];
  let pos = 1;
  for (const s of stories.list().slice(0, 5)) {
    items.push({
      '@type': 'ListItem', position: pos++,
      item: { '@type': 'NewsArticle', headline: s.title, url: stories.SITE + s.url, image: stories.SITE + s.image.og, datePublished: s.published,
        author: { '@type': 'Person', name: s.author }, publisher: { '@type': 'Organization', name: 'F1 Newsletter' } }
    });
  }
  for (const team of newsData.teams) {
    for (const a of (newsData.news[team.id] || []).slice(0, 3)) {
      items.push({
        '@type': 'ListItem',
        position: pos++,
        item: {
          '@type': 'Article',
          headline: a.title,
          url: a.link,
          datePublished: a.published,
          publisher: { '@type': 'Organization', name: a.source }
        }
      });
      if (pos > 33) break;
    }
    if (pos > 33) break;
  }
  return `<script type="application/ld+json">
{"@context":"https://schema.org","@type":"ItemList","name":"F1 2026 Latest News","description":"Latest Formula 1 2026 news for all teams","url":"https://www.f1newsletter.com","numberOfItems":${items.length},"itemListElement":${JSON.stringify(items)}}
</script>`;
}

// Build standings JSON-LD (driver + constructor ItemLists)
function buildStandingsLd(data) {
  if (!data?.drivers?.length) return '';

  const driverList = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'F1 2026 Driver Championship Standings',
    description: `Formula 1 2026 Driver World Championship — Leader: ${data.drivers[0].name} (${data.drivers[0].points} pts)`,
    url: 'https://www.f1newsletter.com',
    numberOfItems: data.drivers.length,
    itemListElement: data.drivers.map(d => ({
      '@type': 'ListItem',
      position: parseInt(d.pos),
      item: {
        '@type': 'Person',
        name: d.name,
        description: `F1 2026 Driver Championship P${d.pos} — ${d.points} points — ${d.constructor || ''}`
      }
    }))
  };

  const conList = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'F1 2026 Constructor Championship Standings',
    description: `Formula 1 2026 Constructor World Championship — Leader: ${data.constructors[0].name} (${data.constructors[0].points} pts)`,
    url: 'https://www.f1newsletter.com',
    numberOfItems: data.constructors.length,
    itemListElement: data.constructors.map(c => ({
      '@type': 'ListItem',
      position: parseInt(c.pos),
      item: {
        '@type': 'SportsTeam',
        name: c.name,
        sport: 'Motorsport',
        description: `F1 2026 Constructor Championship P${c.pos} — ${c.points} points`
      }
    }))
  };

  return `<script type="application/ld+json">${JSON.stringify(driverList)}</script>\n  <script type="application/ld+json">${JSON.stringify(conList)}</script>`;
}

// Build noscript standings for Google text search
function buildSSRStandings(data) {
  if (!data?.drivers?.length) return '';
  let html = '<noscript><div id="f1-standings-seo">\n';

  html += '<section><h2>F1 2026 Driver Championship Standings</h2><ol>\n';
  for (const d of data.drivers) {
    html += `<li>${escapeHtml(d.name)} — ${escapeHtml(d.constructor || '')} — ${d.points} points</li>\n`;
  }
  html += '</ol></section>\n';

  if (data.constructors?.length) {
    html += '<section><h2>F1 2026 Constructor Championship Standings</h2><ol>\n';
    for (const c of data.constructors) {
      html += `<li>${escapeHtml(c.name)} — ${c.points} points</li>\n`;
    }
    html += '</ol></section>\n';
  }

  html += '</div></noscript>';
  return html;
}

// Build SSR calendar noscript + JSON-LD for upcoming races
function buildSSRCalendar() {
  if (!calendarCache.data?.races) return '';
  const now = new Date();
  const upcoming = calendarCache.data.races.filter(r => r.sessions.gp && new Date(r.sessions.gp) > now);
  if (!upcoming.length) return '';

  // Noscript list
  let noscript = `<noscript><section id="f1-calendar-seo"><h2>F1 ${calendarCache.season} Race Calendar — Upcoming Grand Prix</h2><ol>\n`;
  for (const t of PRE_SEASON_TESTS[calendarCache.season] || []) {
    if (new Date(`${t.end}T23:59:59Z`) < now) continue;
    noscript += `<li>F1 ${calendarCache.season} ${escapeHtml(t.name)} — ${escapeHtml(t.location)} — ${t.start} to ${t.end}</li>\n`;
  }
  for (const r of upcoming) {
    const gp = new Date(r.sessions.gp);
    const dateStr = gp.toLocaleDateString('en-GB', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
    noscript += `<li>${escapeHtml(gpFullName(r))} ${raceYear(r)} — ${escapeHtml(r.location || '')} — ${dateStr}</li>\n`;
  }
  noscript += '</ol></section></noscript>';

  // JSON-LD ItemList of upcoming events
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `F1 ${calendarCache.season} Grand Prix Calendar`,
    description: `Upcoming Formula 1 ${calendarCache.season} Grand Prix race schedule`,
    url: 'https://www.f1newsletter.com',
    numberOfItems: upcoming.length,
    itemListElement: upcoming.map((r, i) => {
      const gpStart = new Date(r.sessions.gp);
      const gpEnd   = new Date(gpStart.getTime() + 2 * 60 * 60 * 1000);
      const country = GP_COUNTRY[r.name];
      return {
        '@type': 'ListItem',
        position: i + 1,
        item: {
          '@type': 'SportsEvent',
          name: `${gpFullName(r)} ${raceYear(r)}`,
          startDate: r.sessions.gp,
          endDate: gpEnd.toISOString(),
          eventStatus: 'https://schema.org/EventScheduled',
          eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
          sport: 'Motorsport',
          image: 'https://www.f1newsletter.com/og-image.png',
          location: {
            '@type': 'Place',
            name: `${r.location || r.name} Circuit`,
            address: {
              '@type': 'PostalAddress',
              addressLocality: r.location || r.name,
              ...(country ? { addressCountry: country } : {})
            }
          },
          organizer: { '@type': 'Organization', name: 'Formula 1', url: 'https://www.formula1.com' },
          url: 'https://www.f1newsletter.com'
        }
      };
    })
  };

  return noscript + `\n<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
}

// Serve index.html with dynamic JSON-LD + SSR articles injected
app.get('/', async (req, res) => {
  try {
    const [html, nextSession] = await Promise.all([getHtml(), fetchNextSession().catch(() => null)]);

    // SportsEvent JSON-LD (next race). No offers/performer — inventing them
    // violates Google's Event guidelines (spammy-markup manual-action risk).
    let dynamicLd = '';
    if (nextSession?.session) {
      // nextSession.gp is the bare race name ("Belgian") — append "Grand Prix"
      const gpName = `${nextSession.gp.replace(/ GP$/, '')} Grand Prix`;
      const country = GP_COUNTRY[nextSession.raceName];
      const ev = {
        '@context': 'https://schema.org',
        '@type': 'SportsEvent',
        name: `Formula 1 ${gpName} ${nextSession.season}`,
        description: `Formula 1 ${nextSession.season} ${gpName} — ${nextSession.session} starts ${new Date(nextSession.startISO).toUTCString()}`,
        startDate: nextSession.startISO,
        endDate: nextSession.endISO,
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        sport: 'Motorsport',
        image: 'https://www.f1newsletter.com/og-image.png',
        location: {
          '@type': 'Place',
          name: `${nextSession.location || nextSession.gp} Circuit`,
          address: {
            '@type': 'PostalAddress',
            addressLocality: nextSession.location || nextSession.gp,
            ...(country ? { addressCountry: country } : {})
          }
        },
        organizer: { '@type': 'Organization', name: 'Formula 1', url: 'https://www.formula1.com' },
        url: 'https://www.f1newsletter.com'
      };
      dynamicLd = `<script type="application/ld+json">${JSON.stringify(ev)}</script>`;
    }

    // All dynamic data from caches
    const newsData     = cache.data         || null;
    const standData    = standingsCache.data || null;

    // JSON-LD blocks
    const itemListLd   = buildItemListLd(newsData);
    const standingsLd  = buildStandingsLd(standData);
    const faqLd        = buildFaqLd(nextSession, standData);

    // SSR noscript content
    const ssrArticles  = buildSSRArticles(newsData);
    const ssrStandings = buildSSRStandings(standData);
    const ssrCalendar  = buildSSRCalendar();

    // Dynamic title + description
    const dynTitle = escapeHtml(buildDynamicTitle(nextSession));
    const dynDesc  = escapeHtml(buildDynamicDesc(nextSession, newsData, standData));

    // H1 for noscript (SEO hygiene)
    const h1Block = `<noscript><p>F1 2026 News Dashboard — Live Formula 1 news, standings and race countdown for all 11 teams. Updated every 15 minutes.</p></noscript>`;

    let output = html
      // Replace <title>
      .replace(/<title>[^<]*<\/title>/, `<title>${dynTitle}</title>`)
      // Replace meta description
      .replace(/(<meta name="description" content=")[^"]*(")/,  `$1${dynDesc}$2`)
      // Inject JSON-LD blocks
      .replace('<!-- Dynamic JSON-LD (next race) injected by server -->',
        [dynamicLd, itemListLd, standingsLd, faqLd].filter(Boolean).join('\n  '))
      // SSR noscript content
      .replace('<!-- SSR_ARTICLES -->', h1Block + ssrArticles + ssrStandings + ssrCalendar)
      // Cache-bust JS/CSS so deploys reach returning visitors instantly
      .replace('href="style.css"', `href="style.css?v=${BUILD}"`)
      .replace('src="app.js"', `src="app.js?v=${BUILD}"`);

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(output);
  } catch (err) {
    res.sendFile(HTML_PATH);
  }
});

function escapeJson(str) {
  return String(str).replace(/\\/g,'\\\\').replace(/"/g,'\\"');
}

app.get('/privacy', (req, res) => res.sendFile(path.join(__dirname, 'public/privacy.html')));
app.get('/about',   (req, res) => res.sendFile(path.join(__dirname, 'public/about.html')));
app.get('/contact', (req, res) => res.sendFile(path.join(__dirname, 'public/contact.html')));
// express.static would serve these as duplicates of the clean URLs
app.get(['/about.html', '/privacy.html', '/contact.html'], (req, res) => res.redirect(301, req.path.replace('.html', '')));

// ── TEAM SEO PAGES ───────────────────────────────────────────────────────────
// Server-rendered landing page per team — targets "Ferrari F1 news" etc.

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch (_) { return ''; }
}

function timeAgoServer(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

const LIKE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" width="11" height="11"><path d="M2 21h4V9H2v12zm20-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L13.17 1 7.59 6.59C7.22 6.95 7 7.45 7 8v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/></svg>';

// Teams ordered by constructor championship (fallback: TEAMS array order)
function teamsByStandings() {
  const cons = standingsCache.data?.constructors;
  if (!cons?.length) return TEAMS;
  const order = new Map();
  cons.forEach((c, i) => {
    const id = findTeamId(c.name);
    if (id != null && !order.has(id)) order.set(id, i);
  });
  return [...TEAMS].sort((a, b) =>
    (order.has(a.id) ? order.get(a.id) : 999) - (order.has(b.id) ? order.get(b.id) : 999)
  );
}

// Homepage-style article cards — identical markup to app.js buildArticleCardHTML
// so the same CSS/JS/masonry apply. First card image is eager (LCP).
function renderArticleCards(articles, emptyMsg) {
  if (!articles.length) return `<p class="team-empty">${escapeHtml(emptyMsg)}</p>`;
  return articles.map((a, i) => {
    const count = getCount(a.id);
    const img = a.image
      ? `<img class="article-img" src="${escapeHtml(a.image)}" alt="${escapeHtml(a.title)}" ${i === 0 ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'} onerror="this.remove()">`
      : '';
    return `
      <a class="article" href="${escapeHtml(a.link)}"${a.link.startsWith('/') ? '' : ' target="_blank" rel="noopener noreferrer"'} data-aid="${escapeHtml(a.id)}" data-pub="${escapeHtml(a.published || '')}">
        <div class="article-meta">
          <span class="article-source">${escapeHtml(a.source || '')}</span>
          <span class="article-time">${timeAgoServer(a.published)}</span>
        </div>
        <div class="article-row">
          <h2 class="article-title">${escapeHtml(a.title)}</h2>
          <button class="like-btn${count > 0 ? ' liked' : ''}" data-id="${escapeHtml(a.id)}" title="Worth reading">
            ${LIKE_SVG}<span class="lc">${count > 0 ? count : ''}</span>
          </button>
        </div>
        ${a.link.startsWith('/') && a.summary ? `<p class="article-lead">${escapeHtml(a.summary)}</p>` : ''}
        ${img}
      </a>`;
  }).join('');
}

// Shared <head> for every server-rendered feed page (team/driver/gp)
function pageHead({ title, desc, url, ogAlt, jsonLd, ogTitle = title, image = 'https://www.f1newsletter.com/og-image.png', article = null }) {
  return `<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(desc)}">
<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">
<link rel="canonical" href="${url}">
<meta property="og:type" content="${article ? 'article' : 'website'}">${article ? `
<meta property="article:published_time" content="${article.published}">
<meta property="article:modified_time" content="${article.updated}">
<meta name="author" content="${escapeHtml(article.author)}">` : ''}
<meta property="og:title" content="${escapeHtml(ogTitle)}">
<meta property="og:description" content="${escapeHtml(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:site_name" content="F1 Newsletter">
<meta property="og:locale" content="en_US">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escapeHtml(ogAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(ogTitle)}">
<meta name="twitter:description" content="${escapeHtml(desc)}">
<meta name="twitter:site" content="@f1newsletter">
<meta name="twitter:image" content="${image}">
<meta name="theme-color" content="#0e1117">
<link rel="icon" type="image/x-icon" href="/favicon.ico">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="F1newsletter.com">
<link rel="alternate" type="application/rss+xml" title="F1 Newsletter — latest F1 news" href="/feed.xml">
<link rel="stylesheet" href="/style.css?v=${BUILD}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-EJGYT7J51P"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-EJGYT7J51P');</script>
${jsonLd.map(b => `<script type="application/ld+json">${JSON.stringify(b).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>`;
}

// Shared page chrome (header + drawer + footer + support + scripts). `mainHTML`
// is the page-specific <main> block; `bodyData` sets data-page/data-feed attrs.
function pageChrome({ bodyData, mainHTML }) {
  return `<body ${bodyData}>
  <header class="header">
    <div class="header-left">
      <a class="f1-logo back-logo" href="/" title="Back to live dashboard" aria-label="Back to home">
        <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        <span>Back</span>
      </a>
      <div class="header-titles">
        <span class="brand-name">F1newsletter.com</span>
        <span class="season-badge">2026 Season</span>
      </div>
    </div>
    <div class="ticker-wrap" id="tickerWrap" title="Live standings from Jolpica F1 API">
      <div class="ticker-track" id="tickerTrack">
        <span class="ticker-half" id="tickerA">Loading standings…</span>
        <span class="ticker-half" id="tickerB" aria-hidden="true"></span>
      </div>
    </div>
    <div class="header-right">
      <div class="next-session ns-badge" id="nextSession" title="Hover for full calendar">
        <span class="ns-flag" id="nsFlag">●</span>
        <span class="ns-text" id="nsText">…</span>
      </div>
      <div class="header-divider"></div>
      <span class="status-dot" id="statusDot"></span>
      <span class="refresh-info" id="refreshInfo">Loading…</span>
    </div>
  </header>

  ${mainHTML}

  <!-- Mobile standings drawer -->
  <div class="drawer-overlay hidden" id="drawerOverlay"></div>
  <div class="drawer hidden" id="drawer">
    <div class="drawer-header">
      <span>Standings 2026</span>
      <button class="drawer-close" id="drawerClose">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
    <div class="drawer-tabs">
      <button class="drawer-tab active" id="tabDrivers">Drivers</button>
      <button class="drawer-tab" id="tabConstructors">Constructors</button>
    </div>
    <div class="drawer-body" id="drawerDrivers"><p class="drawer-loading">Loading…</p></div>
    <div class="drawer-body hidden" id="drawerConstructors"><p class="drawer-loading">Loading…</p></div>
  </div>

  <!-- Desktop footer -->
  <footer class="footer">
    <a href="/about" class="footer-page-link">About</a>
    <a href="/contact" class="footer-page-link">Contact</a>
    <a href="/privacy" class="footer-page-link">Privacy</a>
    <span class="footer-email" data-u="online.easysolutions" data-d="gmail.com"></span>
    <span class="footer-label">Support this project</span>
    <a href="https://www.paypal.com/ncp/payment/RQUQ8N3AHX5SG" target="_blank" rel="noopener" class="donate-btn donate-pp">
      <img src="https://cdn.simpleicons.org/paypal/FFFFFF" width="16" height="16" alt="">PayPal
    </a>
    <a href="https://buymeacoffee.com/f1newsletter" target="_blank" rel="noopener" class="donate-btn donate-bmc">
      <img src="https://cdn.simpleicons.org/buymeacoffee/000000" width="16" height="16" alt="">Buy me a coffee
    </a>
  </footer>

  <!-- Mobile floating support button -->
  <button class="mobile-support-btn" id="mobileSupportBtn" aria-label="Send Thank You">
    <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.593c-5.63-5.539-11-10.297-11-14.402 0-3.791 3.068-5.191 5.281-5.191 1.312 0 4.151.501 5.719 4.457 1.59-3.968 4.464-4.447 5.726-4.447 2.54 0 5.274 1.621 5.274 5.181 0 4.069-5.136 8.625-11 14.402z"/></svg>
    Send Thank You
  </button>

  <!-- Support popup (mobile) -->
  <div class="support-overlay hidden" id="supportOverlay">
    <div class="support-popup" id="supportPopup">
      <div class="support-popup-header">
        <span class="support-popup-title">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="#e10600"><path d="M12 21.593c-5.63-5.539-11-10.297-11-14.402 0-3.791 3.068-5.191 5.281-5.191 1.312 0 4.151.501 5.719 4.457 1.59-3.968 4.464-4.447 5.726-4.447 2.54 0 5.274 1.621 5.274 5.181 0 4.069-5.136 8.625-11 14.402z"/></svg>
          Support F1 Newsletter
        </span>
        <button class="support-popup-close" id="supportClose" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <p class="support-popup-desc">If you enjoy F1 Newsletter, consider buying me a coffee or sending a tip via PayPal. Thank you! 🏎</p>
      <p class="support-popup-contact">You can contact me at: <span class="footer-email" data-u="online.easysolutions" data-d="gmail.com"></span></p>
      <div class="support-popup-btns">
        <a href="https://buymeacoffee.com/f1newsletter" target="_blank" rel="noopener" class="donate-btn donate-bmc donate-lg">
          <img src="https://cdn.simpleicons.org/buymeacoffee/000000" width="18" height="18" alt="">Buy me a coffee
        </a>
        <a href="https://www.paypal.com/ncp/payment/RQUQ8N3AHX5SG" target="_blank" rel="noopener" class="donate-btn donate-pp donate-lg">
          <img src="https://cdn.simpleicons.org/paypal/FFFFFF" width="18" height="18" alt="">PayPal
        </a>
      </div>
    </div>
  </div>

  <script src="/app.js?v=${BUILD}"></script>
  <script>
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('/sw.js').catch(function () {});
      });
    }
  </script>
</body>`;
}

// Original editorial content block (heading + paragraphs). Returns '' when no
// content is defined, so pages without a bio simply omit the section.
function renderAboutSection(heading, paragraphs) {
  if (!paragraphs || !paragraphs.length) return '';
  const body = paragraphs.map(p => `<p>${escapeHtml(p)}</p>`).join('');
  return `<section class="page-about"><h2>${escapeHtml(heading)}</h2>${body}</section>`;
}

function renderTeamPage(team, articles, standing) {
  const url = `https://www.f1newsletter.com/team/${team.id}`;
  const drivers = team.drivers.join(' & ');
  const posLine = standing
    ? `P${standing.pos} in the 2026 Constructor Championship — ${standing.points} points`
    : '';
  const latest = articles[0]?.title || '';
  // shortName, not team.name: full names produce "Alpine F1 F1 News" and push
  // every title past the ~60-char SERP limit
  const title = `${team.shortName} F1 News 2026 — Standings & Latest Updates`;
  const desc = trunc(`Latest ${team.shortName} Formula 1 news, updated every 15 minutes. Drivers: ${drivers}. ${posLine ? posLine + '. ' : ''}${latest}`, 160);

  const articleLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${team.shortName} F1 2026 News`,
    url,
    numberOfItems: articles.length,
    itemListElement: articles.map((a, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'Article',
        headline: a.title,
        url: a.link,
        datePublished: a.published,
        publisher: { '@type': 'Organization', name: a.source }
      }
    }))
  };
  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'F1 Newsletter', item: 'https://www.f1newsletter.com' },
      { '@type': 'ListItem', position: 2, name: `${team.shortName} News`, item: url }
    ]
  };
  const teamLd = {
    '@context': 'https://schema.org',
    '@type': 'SportsTeam',
    name: team.name,
    sport: 'Motorsport',
    memberOf: { '@type': 'SportsOrganization', name: 'Formula 1' },
    athlete: team.drivers.map(d => {
      const dr = DRIVERS.find(x => x.name === d);
      return { '@type': 'Person', name: d, ...(dr ? { url: `https://www.f1newsletter.com/driver/${dr.slug}` } : {}) };
    }),
    url
  };

  const navLinks = teamsByStandings().map(t =>
    t.id === team.id
      ? `<span class="nav-cur">${escapeHtml(t.shortName)}</span>`
      : `<a href="/team/${t.id}">${escapeHtml(t.shortName)}</a>`
  ).join('');

  // Driver names in the hero link to their own pages (internal link equity)
  const driverLinks = team.drivers.map(d => {
    const dr = DRIVERS.find(x => x.name === d);
    return dr ? `<a href="/driver/${dr.slug}">${escapeHtml(d)}</a>` : escapeHtml(d);
  }).join(' &amp; ');

  const main = `
  <main class="team-main" style="--team-color:${team.color}">
    <div class="team-container">
      <div class="team-hero">
        <div class="team-hero-top">
          <div class="team-hero-bar"></div>
          <div class="team-hero-titles">
            <h1>${escapeHtml(team.shortName)} F1 News 2026</h1>
            <p class="team-hero-drivers">${driverLinks}</p>
          </div>
          ${posLine ? `<span class="team-hero-standing">${escapeHtml(posLine)}</span>` : ''}
        </div>
        <nav class="team-nav">${navLinks}</nav>
      </div>
      <div class="team-feed">${renderArticleCards(articles, 'No recent news found for this team.')}</div>
      ${renderAboutSection(`About ${team.name} in 2026`, TEAM_CONTENT[team.id]?.about)}
    </div>
  </main>`;

  return `<!DOCTYPE html>
<html lang="en">
${pageHead({ title, desc, url, ogAlt: `${team.shortName} F1 news on F1 Newsletter`, jsonLd: [breadcrumbLd, teamLd, articleLd] })}
${pageChrome({ bodyData: `data-page="team" data-team="${team.id}" data-feed="${team.id}"`, mainHTML: main })}
</html>`;
}

function driverStanding(driver) {
  return (standingsCache.data?.drivers || []).find(d => slugify(d.name).includes(driver.slug)) || null;
}

function renderDriverPage(driver, articles) {
  const url = `https://www.f1newsletter.com/driver/${driver.slug}`;
  const team = TEAMS.find(t => t.id === driver.teamId);
  const teamUrl = `https://www.f1newsletter.com/team/${team.id}`;
  const st = driverStanding(driver);
  const posLine = st ? `P${st.pos} in the 2026 Drivers' Championship — ${st.points} points` : '';
  const latest = articles[0]?.title || '';
  const title = `${driver.name} F1 News 2026 — Latest Updates`;
  const desc = trunc(`Latest ${driver.name} F1 news, updated every 15 minutes. ${driver.name} drives for ${team.name} in the 2026 Formula 1 season. ${posLine ? posLine + '. ' : ''}${latest}`, 160);

  const personLd = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: driver.name,
    jobTitle: 'Formula 1 driver',
    affiliation: { '@type': 'SportsTeam', name: team.name, url: teamUrl },
    url
  };
  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'F1 Newsletter', item: 'https://www.f1newsletter.com' },
      { '@type': 'ListItem', position: 2, name: `${driver.name} News`, item: url }
    ]
  };
  const articleLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${driver.name} F1 2026 News`,
    url,
    numberOfItems: articles.length,
    itemListElement: articles.map((a, i) => ({
      '@type': 'ListItem', position: i + 1,
      item: { '@type': 'Article', headline: a.title, url: a.link, datePublished: a.published, publisher: { '@type': 'Organization', name: a.source } }
    }))
  };

  // Nav: all drivers as chips, sorted by championship standing, current highlighted
  const ordered = [...DRIVERS].sort((a, b) => {
    const pa = driverStanding(a)?.pos ?? 99, pb = driverStanding(b)?.pos ?? 99;
    return parseInt(pa) - parseInt(pb);
  });
  const navLinks = ordered.map(d => {
    const short = d.name.split(' ').slice(-1)[0];
    return d.slug === driver.slug
      ? `<span class="nav-cur">${escapeHtml(short)}</span>`
      : `<a href="/driver/${d.slug}">${escapeHtml(short)}</a>`;
  }).join('');

  const main = `
  <main class="team-main" style="--team-color:${team.color}">
    <div class="team-container">
      <div class="team-hero">
        <div class="team-hero-top">
          <div class="team-hero-bar"></div>
          <div class="team-hero-titles">
            <h1>${escapeHtml(driver.name)} F1 News 2026</h1>
            <p class="team-hero-drivers"><a href="${'/team/' + team.id}">${escapeHtml(team.name)}</a></p>
          </div>
          ${posLine ? `<span class="team-hero-standing">${escapeHtml(posLine)}</span>` : ''}
        </div>
        <nav class="team-nav">${navLinks}</nav>
      </div>
      <div class="team-feed">${renderArticleCards(articles, `No recent news found for ${driver.name}.`)}</div>
    </div>
  </main>`;

  return `<!DOCTYPE html>
<html lang="en">
${pageHead({ title, desc, url, ogAlt: `${driver.name} F1 news on F1 Newsletter`, jsonLd: [breadcrumbLd, personLd, articleLd] })}
${pageChrome({ bodyData: `data-page="driver" data-team="${team.id}" data-feed="${driver.slug}"`, mainHTML: main })}
</html>`;
}

function renderGpPage(race, articles) {
  const slug = gpSlug(race);
  const year = raceYear(race);
  const fullName = gpFullName(race);
  const url = `https://www.f1newsletter.com/gp/${slug}`;
  const gpDate = race.sessions.gp ? new Date(race.sessions.gp) : null;
  const dateStr = gpDate ? gpDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
  const title = `${fullName} ${year} — Schedule & News`;
  const desc = trunc(`${fullName} ${year} at ${race.location}: full session schedule (practice, qualifying, race) with start times${dateStr ? `, race on ${dateStr}` : ''}, plus the latest news. Updated every 15 minutes.`, 160);

  const country = GP_COUNTRY[race.name];
  const gpEnd = gpDate ? new Date(gpDate.getTime() + 2 * 60 * 60 * 1000) : null;
  const eventLd = {
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    name: `Formula 1 ${fullName} ${year}`,
    ...(gpDate ? { startDate: race.sessions.gp, endDate: gpEnd.toISOString() } : {}),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    sport: 'Motorsport',
    image: 'https://www.f1newsletter.com/og-image.png',
    location: {
      '@type': 'Place',
      name: `${race.location || race.name} Circuit`,
      address: { '@type': 'PostalAddress', addressLocality: race.location || race.name, ...(country ? { addressCountry: country } : {}) }
    },
    organizer: { '@type': 'Organization', name: 'Formula 1', url: 'https://www.formula1.com' },
    url
  };
  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'F1 Newsletter', item: 'https://www.f1newsletter.com' },
      { '@type': 'ListItem', position: 2, name: `${fullName} ${year}`, item: url }
    ]
  };

  // Session schedule table (server-rendered, UTC; local times added by app.js)
  const order = ['fp1', 'fp2', 'fp3', 'sprintQualifying', 'sprint', 'qualifying', 'gp'];
  const rows = order.filter(k => race.sessions[k]).map(k => {
    const dt = new Date(race.sessions[k]);
    const day = dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
    const time = dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
    return `<tr><td>${escapeHtml(SESSION_LABELS[k] || k)}</td><td>${day}</td><td data-utc="${dt.toISOString()}">${time} UTC</td></tr>`;
  }).join('');
  const scheduleTable = rows ? `<div class="gp-schedule">
    <table class="gp-table"><thead><tr><th>Session</th><th>Day</th><th>Start (UTC)</th></tr></thead><tbody>${rows}</tbody></table>
  </div>` : '';

  // Nav: upcoming GPs as chips
  const now = new Date();
  const upcoming = (calendarCache.data?.races || []).filter(r => r.sessions.gp && new Date(r.sessions.gp) > now).slice(0, 12);
  const navLinks = upcoming.map(r => {
    const s = gpSlug(r);
    return s === slug ? `<span class="nav-cur">${escapeHtml(r.name)}</span>` : `<a href="/gp/${s}">${escapeHtml(r.name)}</a>`;
  }).join('');

  const posLine = dateStr ? `Race day: ${dateStr}` : '';
  const main = `
  <main class="team-main" style="--team-color:#e10600">
    <div class="team-container">
      <div class="team-hero">
        <div class="team-hero-top">
          <div class="team-hero-bar"></div>
          <div class="team-hero-titles">
            <h1>${escapeHtml(fullName)} ${year}</h1>
            <p class="team-hero-drivers">${escapeHtml(race.location || '')}${race.round ? ` · Round ${race.round}` : ''}</p>
          </div>
          ${posLine ? `<span class="team-hero-standing">${escapeHtml(posLine)}</span>` : ''}
        </div>
        ${navLinks ? `<nav class="team-nav">${navLinks}</nav>` : ''}
      </div>
      ${scheduleTable}
      <div class="team-feed">${renderArticleCards(articles, `No recent news found for the ${fullName} yet.`)}</div>
    </div>
  </main>`;

  return `<!DOCTYPE html>
<html lang="en">
${pageHead({ title, desc, url, ogAlt: `${fullName} ${year} schedule on F1 Newsletter`, jsonLd: [breadcrumbLd, eventLd] })}
${pageChrome({ bodyData: `data-page="gp" data-feed="${slug}"`, mainHTML: main })}
</html>`;
}

app.get('/team/:id', async (req, res) => {
  const team = TEAMS.find(t => t.id === req.params.id);
  if (!team) return res.status(404).send('Team not found');
  try {
    const newsData = await getNewsData().catch(() => cache.data);
    const articles = (newsData?.news?.[team.id] || []).slice(0, 30);
    let standing = null;
    for (const c of (standingsCache.data?.constructors || [])) {
      if (findTeamId(c.name) === team.id) { standing = c; break; }
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    // Never cache an empty render (prevents a stale "no news" page being served
    // on navigation until a hard refresh); short cache otherwise.
    res.setHeader('Cache-Control', articles.length ? 'public, max-age=120' : 'no-store');
    res.send(renderTeamPage(team, articles, standing));
  } catch (err) {
    console.error('Team page failed:', err.message);
    // 503, not a redirect: a 302 to '/' teaches Google the URL duplicates
    // the homepage; 503 + Retry-After says "transient, come back"
    res.status(503).set('Retry-After', '120').send('Temporarily unavailable — please retry shortly.');
  }
});

app.get('/driver/:slug', async (req, res) => {
  const driver = DRIVER_BY_SLUG[req.params.slug];
  if (!driver) return res.status(404).send('Driver not found');
  try {
    const newsData = await getNewsData().catch(() => cache.data);
    const articles = (newsData?.driverNews?.[driver.slug] || []).slice(0, 30);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', articles.length ? 'public, max-age=120' : 'no-store');
    res.send(renderDriverPage(driver, articles));
  } catch (err) {
    console.error('Driver page failed:', err.message);
    res.status(503).set('Retry-After', '120').send('Temporarily unavailable — please retry shortly.');
  }
});

app.get('/gp/:slug', async (req, res) => {
  try {
    await loadCalendar();
    const race = findRace(req.params.slug);
    if (!race) return res.status(404).send('Grand Prix not found');
    await getNewsData().catch(() => cache.data);   // ensure cache.data.latest exists
    const articles = gpArticles(race);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    // Schedule is stable → cache even when there is no news yet
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(renderGpPage(race, articles));
  } catch (err) {
    console.error('GP page failed:', err.message);
    res.status(503).set('Retry-After', '120').send('Temporarily unavailable — please retry shortly.');
  }
});

// ── TOP STORIES (our own articles) ───────────────────────────────────────────
const storyViews = require('./lib/story-views')({ pageHead, pageChrome, renderArticleCards, teams: TEAMS, drivers: DRIVERS, discussion: !!discussion?.enabled });

app.get('/news', (req, res) => {
  res.set('Cache-Control', 'public, max-age=120').type('html').send(storyViews.listPage());
});
app.get('/news/:slug', (req, res) => {
  const s = stories.bySlug(req.params.slug);
  if (!s) return res.status(404).send('Story not found');
  res.set('Cache-Control', 'public, max-age=300').type('html').send(storyViews.storyPage(s));
});
// Same article for the homepage popup
app.get('/api/story/:slug', (req, res) => {
  const s = stories.bySlug(req.params.slug);
  if (!s) return res.status(404).json({ error: 'Story not found' });
  res.set('Cache-Control', 'public, max-age=300').json({ title: s.seoTitle, html: storyViews.article(s) });
});
if (discussion?.enabled) {
  const { CONTACT_EMAIL } = require('./lib/config');
  app.get('/discussion-rules', (req, res) => res.type('html').send(storyViews.rulesPage(CONTACT_EMAIL, require('./lib/whop').PRICE)));
}
if (discussion) app.use(discussion.routes);

// Google News sitemap: only the last 48 hours, as its spec asks
app.get('/news-sitemap.xml', (req, res) => {
  const recent = stories.list().filter(s => Date.now() - new Date(s.published) < 48 * 3600e3);
  res.set('Cache-Control', 'public, max-age=600').type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${recent.map(s => `  <url><loc>${stories.SITE}${s.url}</loc><news:news><news:publication><news:name>F1 Newsletter</news:name><news:language>en</news:language></news:publication><news:publication_date>${s.published}</news:publication_date><news:title>${escapeXml(s.title)}</news:title></news:news></url>`).join('\n')}
</urlset>`);
});

// ── DYNAMIC SITEMAP ──────────────────────────────────────────────────────────
app.get('/sitemap.xml', (req, res) => {
  // Real lastmod from cache data — an always-today lastmod is a signal
  // Google detects as inaccurate and learns to ignore
  const newsDate = cache.timestamp ? new Date(cache.timestamp).toISOString().slice(0, 10) : null;
  const urls = [
    { loc: 'https://www.f1newsletter.com/', changefreq: 'always', priority: '1.0', lastmod: newsDate },
    ...(stories.list().length ? [{ loc: `${stories.SITE}/news`, changefreq: 'daily', priority: '0.9', lastmod: stories.list()[0].published.slice(0, 10) }] : []),
    ...stories.list().map(s => ({ loc: stories.SITE + s.url, changefreq: 'weekly', priority: '0.9', lastmod: s.updated.slice(0, 10) })),
    ...TEAMS.map(t => {
      const newest = cache.data?.news?.[t.id]?.[0]?.published;
      const d = newest ? new Date(newest) : null;
      return {
        loc: `https://www.f1newsletter.com/team/${t.id}`,
        changefreq: 'hourly', priority: '0.8',
        lastmod: d && !isNaN(d) ? d.toISOString().slice(0, 10) : newsDate
      };
    }),
    ...DRIVERS.map(dr => {
      const newest = cache.data?.driverNews?.[dr.slug]?.[0]?.published;
      const d = newest ? new Date(newest) : null;
      return {
        loc: `https://www.f1newsletter.com/driver/${dr.slug}`,
        changefreq: 'hourly', priority: '0.7',
        lastmod: d && !isNaN(d) ? d.toISOString().slice(0, 10) : newsDate
      };
    }),
    ...(calendarCache.data?.races || []).map(r => ({
      loc: `https://www.f1newsletter.com/gp/${gpSlug(r)}`,
      changefreq: 'weekly', priority: '0.6'
    })),
    { loc: 'https://www.f1newsletter.com/about',   changefreq: 'monthly', priority: '0.3' },
    { loc: 'https://www.f1newsletter.com/contact', changefreq: 'monthly', priority: '0.3' },
    { loc: 'https://www.f1newsletter.com/privacy', changefreq: 'monthly', priority: '0.3' },
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url>
    <loc>${u.loc}</loc>${u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ''}
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`).join('\n')}
</urlset>`;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(xml);
});

// ── OUTPUT RSS FEED ──────────────────────────────────────────────────────────
function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
app.get('/feed.xml', async (req, res) => {
  try {
    const data = await getNewsData().catch(() => cache.data);
    const own = stories.list().slice(0, 20).map(s => ({ id: stories.SITE + s.url, title: s.title, link: stories.SITE + s.url, source: s.author, published: s.published, summary: s.description }));
    const items = [...own, ...(data?.latest || []).slice(0, 50)].sort((a, b) => new Date(b.published) - new Date(a.published));
    const built = data?.fetchedAt || new Date().toISOString();
    const body = items.map(a => `    <item>
      <title>${escapeXml(a.title)}</title>
      <link>${escapeXml(a.link)}</link>
      <guid isPermaLink="false">${escapeXml(a.id)}</guid>
      <dc:creator>${escapeXml(a.source || 'F1 Newsletter')}</dc:creator>
      <pubDate>${new Date(a.published).toUTCString()}</pubDate>${a.summary ? `\n      <description>${escapeXml(a.summary)}</description>` : ''}
    </item>`).join('\n');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>F1 Newsletter — Latest F1 2026 News</title>
    <link>https://www.f1newsletter.com</link>
    <atom:link href="https://www.f1newsletter.com/feed.xml" rel="self" type="application/rss+xml"/>
    <description>Aggregated Formula 1 2026 headlines from 15+ motorsport sources, updated every 15 minutes.</description>
    <language>en-us</language>
    <lastBuildDate>${new Date(built).toUTCString()}</lastBuildDate>
${body}
  </channel>
</rss>`;
    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.send(xml);
  } catch (err) {
    res.status(500).send('feed unavailable');
  }
});

// ── PWA: service worker must revalidate fast so updates land on next visit ───
app.get('/sw.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-cache, max-age=0, must-revalidate');
  res.sendFile(path.join(__dirname, 'public/sw.js'));
});
app.get('/manifest.webmanifest', (req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(path.join(__dirname, 'public/manifest.webmanifest'));
});
// Digital Asset Links — verifies the Android TWA owns this domain (Play Store).
// express.static ignores dotfiles, so serve /.well-known explicitly.
app.get('/.well-known/assetlinks.json', (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(path.join(__dirname, 'public/.well-known/assetlinks.json'));
});

app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1h',
  setHeaders: (res, filePath) => {
    if (/\.(png|ico|jpg|jpeg|webp|svg|woff2?)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=604800');
    }
  }
}));

app.listen(PORT, () => {
  console.log(`\n🏎  F1 2026 Dashboard → http://localhost:${PORT}\n`);
});

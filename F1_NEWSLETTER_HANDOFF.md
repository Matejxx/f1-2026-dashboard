# F1 Newsletter — Project Handoff
**Date:** 2026-06-07
**Live URL:** https://www.f1newsletter.com
**GitHub:** https://github.com/Matejxx/f1-2026-dashboard
**Hosting:** Railway (auto-deploy from GitHub `main` branch)
**Domain registrar:** Websupport.sk

---

## What is this?
TweetDeck-style F1 2026 news dashboard. 11 columns — one per constructor — sorted live by championship standings. Each column shows the latest F1 news filtered by team. All data is live; no manual updates needed.

---

## Tech Stack
| Layer | Technology |
|-------|-----------|
| Backend | Node.js + Express |
| RSS parsing | `rss-parser` npm package |
| Compression | `compression` middleware (gzip) |
| Frontend | Vanilla HTML / CSS / JS (no framework) |
| Fonts | Google Fonts — Inter |
| Hosting | Railway (port 8080 via `PORT` env var) |
| Domain | f1newsletter.com → Websupport DNS → Railway |
| Analytics | Google Analytics 4 — `G-EJGYT7J51P` |
| Ads | Google AdSense `ca-pub-9279778302363258` + AdMaven (`admaven-placement` meta) |

---

## Project Structure
```
f1-dashboard/
├── server.js              # Express backend (RSS, API, likes, SEO/SSR, disk cache)
├── make_ig_post.py        # Promo image generator (Puppeteer screenshots + Pillow)
├── package.json
├── public/
│   ├── index.html         # Main page (SEO meta, OG, Twitter, static JSON-LD)
│   ├── style.css          # All styles (dark theme, responsive @768px)
│   ├── app.js             # Frontend JS (news, standings, likes, countdown, calendar)
│   ├── robots.txt
│   ├── sitemap.xml
│   ├── ads.txt            # AdSense ownership verification
│   ├── favicon.ico        # Checkered flag on red circle
│   └── favicon.png        # 32x32 PNG variant
├── standings_cache.json   # Disk cache fallback (gitignored, runtime-generated)
└── .claude/
    └── launch.json        # Local preview server config
```

---

## API Endpoints (internal)
| Endpoint | Description | Cache TTL |
|----------|-------------|-----------|
| `GET /api/news` | All articles grouped by team | 15 min |
| `GET /api/news?refresh=true` | Force refresh | — |
| `GET /api/standings` | Driver + Constructor standings | 30 min |
| `GET /api/next-session` | Next F1 session with countdown | 60 min |
| `GET /api/calendar` | Full season calendar (rounds, sessions, past/upcoming flags) | 60 min |
| `GET /api/likes` | Like counts for all articles | none |
| `POST /api/like` | Toggle like for an article | — |
| `GET /` | SSR route — injects dynamic title/description + JSON-LD + noscript content | — |
| `GET /about`, `GET /privacy` | Static info pages (AdSense compliance) | — |

Caching is **lazy / on-demand** (no `setInterval`); a request after TTL triggers a refresh.

---

## External APIs Used
| API | URL | Purpose | Auth |
|-----|-----|---------|------|
| Jolpica F1 API | `api.jolpi.ca/ergast/f1/2026/` | Standings (Ergast successor) | None |
| sportstimes/f1 | GitHub raw JSON | Session calendar & times | None |
| Google News RSS | `news.google.com/rss/search?q=...` | Targeted per-team news | None |

**Standings resilience:** 10s timeout → stale in-memory cache → `standings_cache.json` disk fallback → retry in 5 min on outage. Survives Jolpica downtime and process restarts.

---

## RSS News Sources (8 general feeds)
1. Autosport — `autosport.com/rss/f1/news/`
2. The Race — `the-race.com/feed/`
3. RaceFans — `racefans.net/feed/`
4. MotorsportWeek — `motorsportweek.com/feed/`
5. F1 Technical — `f1technical.net/rss/news`
6. Crash.net — `crash.net/rss/f1`
7. Motorsport.com — `motorsport.com/rss/f1/news/`
8. F1i — `f1i.com/category/formula-1/feed`

\+ **7× Google News RSS** (one targeted query per smaller team — `gnews:true` flag) so every team reaches ~30 articles. Dedup by URL **and** by title (Google News redirect links differ but titles match). Google News titles strip the ` - Publisher` suffix and use it as the `source`.

---

## F1 2026 Teams & Drivers
*(TEAMS array order in server.js; columns re-sort live by constructor points)*
| Team | Drivers | Color |
|------|---------|-------|
| Red Bull Racing | Verstappen + Hadjar | #3671C6 |
| Scuderia Ferrari | Leclerc + Hamilton | #E8002D |
| Mercedes-AMG | Russell + Antonelli | #27F4D2 |
| McLaren | Norris + Piastri | #FF8000 |
| Aston Martin | Alonso + Stroll | #229971 |
| Alpine F1 | Gasly + Colapinto | #0090FF |
| Williams Racing | Sainz + Albon | #00A3E0 |
| Haas F1 | Ocon + Bearman | #B6BABD |
| Audi F1 | Hülkenberg + Bortoleto | #BB0A21 |
| Racing Bulls | Lawson + Lindblad | #5E67D2 |
| Cadillac F1 | Bottas + Pérez | #CC0000 |

---

## Key Features
- **Columns auto-sorted** by Constructor Championship standings (re-applies once standings arrive, even if they land before columns render).
- **Points badge** in each column header (live from Jolpica).
- **Header ticker** — Driver standings scrolling (JS pixel-based translateX, Safari-safe, 45px/s, hover-pause).
- **Next-session countdown** — FP1 / Q / Sprint / Race with live detection; countdown synced to server `fetchedAt`.
- **Full calendar** — hover the countdown on desktop → floating popup; tap on mobile → right-side drawer (overlay blur, X button, matches hamburger menu styling). Past races not greyed; `GP` suffix appended for short names only; Sprint labelled "Sprint".
- **Like system** — per-article, anti-spam (UUID token in localStorage + IP rate limit, max 30/hr). Liked = red for everyone. Auto-like (one-way) when an article is opened.
- **Mobile** — hamburger standings drawer (Drivers/Constructors tabs), floating "Send Thank You" support button, hidden ticker/footer; calendar + support card in drawers.
- **Donation** — BuyMeACoffee + PayPal (footer, mobile popup, drawer support cards).
- **SEO** — see below.

---

## SEO Implementation
- **Dynamic `<title>`** (`buildDynamicTitle`): `F1 {GP} GP 2026 | {random headline from top-4 teams} | F1Newsletter.com` — changes per next GP.
- **Dynamic `<meta description>`** injected server-side.
- **Static JSON-LD:** WebSite, Organization, SportsOrganization.
- **Dynamic JSON-LD** (server-injected): SportsEvent (next race, all optional fields — eventStatus, image, offers/validFrom, address, performer), ItemList (articles), Driver + Constructor standings ItemLists, FAQPage, ItemList (calendar).
- **noscript SSR content:** H1, 11 `<h2>F1 2026 {Team} Latest News</h2>` sections (15 articles each = 165 titles), standings, calendar — so Google indexes content without running JS.
- `robots.txt`, `sitemap.xml`, gzip compression, canonical URL, Open Graph, Twitter Card.
- **Verified in Google Search Console:** SportsEvent rich result valid, 0 warnings.

---

## Donation / Contact
- BuyMeACoffee: https://buymeacoffee.com/f1newsletter
- PayPal: https://www.paypal.com/ncp/payment/RQUQ8N3AHX5SG
- Contact: online.easysolutions@gmail.com (obfuscated in DOM via `data-u`/`data-d` to resist scraping)

---

## DNS Setup (Websupport.sk)
| Type | Name | Value |
|------|------|-------|
| ANAME | @ | am6fpfkn.up.railway.app |
| CNAME | www | cdum79zc.up.railway.app |
| TXT | _railway-verify | railway-verify=… |
| TXT | _railway-verify.www | railway-verify=… |

---

## Local Development
```bash
cd ~/Desktop/claude/f1-dashboard
npm install
npm start          # → http://localhost:3000
```

---

## Deployment (Railway)
- Linked to GitHub `Matejxx/f1-2026-dashboard`.
- Auto-deploys on every `git push` to `main`.
- Port: `process.env.PORT` (Railway injects **8080** — service-domain port must match).
- Manual redeploy: Railway dashboard → Redeploy.
- Est. cost: ~$3–5/mo (RAM-dominated); ~$5/mo at 100k visitors, ~$13/mo at 1M.

---

## Like System (anti-spam)
- UUID token in `localStorage` — 1 like/unlike per article per browser.
- IP rate limit: max 30 new likes/hour per IP (`IP_MAX=30`, `IP_WIN=1hr`).
- Token validated against `TOKEN_RE = /^[a-f0-9-]{36}$/`.
- Auto-like on article open (one-way, not toggled).
- In-memory storage (`Map`s) — **resets on Railway redeploy**.
- To persist: add SQLite (`better-sqlite3`).

---

## Promo Image Generator (`make_ig_post.py`)
- Uses Puppeteer (headless Chrome) for **real** screenshots of the live site, then Pillow composes the promo (device mockups + branding). Do **not** fabricate article text — always screenshot the real page.

---

## Possible Future Improvements
- [ ] SQLite for persistent likes (currently resets on redeploy)
- [ ] Switch headline selection from random top-4 to most-liked once traffic data exists
- [ ] PWA manifest + service worker (installable app)
- [ ] Google Play TWA (Android, $25 one-time)
- [ ] Search/filter within columns
- [ ] Push notifications for LIVE sessions
- [ ] Localization (Slovak/Czech)
- [ ] Betting / F1 TV affiliate links (highest-value monetization for SK market)

---

## Backup
This file is also backed up to the NAS: `smb://MyCloudEX2Ultra._smb._tcp.local/Public/Claude Backup/`

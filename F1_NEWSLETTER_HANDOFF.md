# F1 Newsletter — Project Handoff
**Date:** 2026-05-29  
**Live URL:** https://www.f1newsletter.com  
**GitHub:** https://github.com/Matejxx/f1-2026-dashboard  
**Hosting:** Railway (auto-deploy from GitHub main branch)  
**Domain registrar:** Websupport.sk

---

## What is this?
TweetDeck-style F1 2026 news dashboard. 11 columns — one per constructor — sorted by championship standings. Each column shows latest F1 news filtered by team. All data live, no manual updates needed.

---

## Tech Stack
| Layer | Technology |
|-------|-----------|
| Backend | Node.js + Express |
| RSS parsing | `rss-parser` npm package |
| Frontend | Vanilla HTML / CSS / JS (no framework) |
| Fonts | Google Fonts — Inter |
| Hosting | Railway (port 8080 via `PORT` env var) |
| Domain | f1newsletter.com → Websupport DNS → Railway CNAME |

---

## Project Structure
```
f1-dashboard/
├── server.js              # Express backend (RSS, API, likes, SEO)
├── package.json
├── public/
│   ├── index.html         # Main page (SEO meta tags, OG, JSON-LD)
│   ├── style.css          # All styles
│   ├── app.js             # Frontend JS (news, standings, likes, countdown)
│   ├── robots.txt
│   └── sitemap.xml
└── .claude/
    └── launch.json        # Local preview server config
```

---

## API Endpoints (internal)
| Endpoint | Description | Cache |
|----------|-------------|-------|
| `GET /api/news` | All articles grouped by team | 5 min |
| `GET /api/news?refresh=true` | Force refresh | — |
| `GET /api/standings` | Driver + Constructor standings | 30 min |
| `GET /api/next-session` | Next F1 session with countdown | 1 hour |
| `GET /api/likes` | Like counts for all articles | none |
| `POST /api/like` | Toggle like for an article | — |

---

## External APIs Used
| API | URL | Purpose | Auth |
|-----|-----|---------|------|
| Jolpica F1 API | `api.jolpi.ca/ergast/f1/2026/` | Standings | None |
| sportstimes/f1 | GitHub raw JSON | Session calendar | None |
| Google News RSS | `news.google.com/rss/search?q=...` | Targeted team news | None |

---

## RSS News Sources (8 feeds)
1. Autosport — `autosport.com/rss/f1/news/`
2. The Race — `the-race.com/feed/`
3. RaceFans — `racefans.net/feed/`
4. MotorsportWeek — `motorsportweek.com/feed/`
5. F1 Technical — `f1technical.net/rss/news`
6. Crash.net — `crash.net/rss/f1`
7. Motorsport.com — `motorsport.com/rss/f1/news/`
8. F1i — `f1i.com/category/formula-1/feed`
+ 7× Google News RSS (per team — smaller teams)

---

## F1 2026 Teams & Drivers
| Team | Drivers | Color |
|------|---------|-------|
| Mercedes-AMG | Russell + Antonelli | #27F4D2 |
| Scuderia Ferrari | Leclerc + Hamilton | #E8002D |
| McLaren | Norris + Piastri | #FF8000 |
| Red Bull Racing | Verstappen + Hadjar | #3671C6 |
| Alpine F1 | Gasly + Colapinto | #0090FF |
| Racing Bulls | Lawson + Lindblad | #5E67D2 |
| Haas F1 | Ocon + Bearman | #B6BABD |
| Williams Racing | Sainz + Albon | #00A3E0 |
| Audi F1 | Hülkenberg + Bortoleto | #BB0A21 |
| Cadillac F1 | Bottas + Pérez | #CC0000 |
| Aston Martin | Alonso + Stroll | #229971 |

---

## Key Features
- **Columns sorted** by Constructor Championship standings (auto-reorders)
- **Points badge** in each column header (live from Jolpica API)
- **Ticker** in header — Driver standings scrolling
- **Next session countdown** — FP1/Q/Race with live detection
- **Like system** — thumbs up per article, anti-spam (UUID + IP rate limit)
- **Auto-like on open** — opening article counts as engagement
- **Google News source names** — extracted from title suffix "Article — Publisher"
- **Mobile** — simplified header, floating "Send Thank You" button
- **Donation popup** — BuyMeACoffee + PayPal
- **Footer** — email, support label, PayPal, BMC buttons
- **AdSense** — ca-pub-9279778302363258
- **SEO** — JSON-LD structured data (WebSite + SportsEvent), sitemap, robots.txt

---

## Donation Links
- BuyMeACoffee: https://buymeacoffee.com/f1newsletter
- PayPal: https://www.paypal.com/ncp/payment/RQUQ8N3AHX5SG
- Contact: online.easysolutions@gmail.com

---

## DNS Setup (Websupport.sk)
| Type | Name | Value |
|------|------|-------|
| CNAME | www | cdum79zc.up.railway.app |
| TXT | _railway-verify.www | railway-verify=... |
| ANAME | @ | am6fpfkn.up.railway.app |
| TXT | _railway-verify | railway-verify=... |

---

## Local Development
```bash
cd ~/Desktop/claude/f1-dashboard
npm install
npm start
# → http://localhost:3000
```

---

## Deployment (Railway)
- Linked to GitHub `Matejxx/f1-2026-dashboard`
- Auto-deploys on every `git push` to `main`
- Port: `process.env.PORT` (Railway injects 8080)
- Manual redeploy: Railway dashboard → Redeploy

---

## Like System (anti-spam)
- UUID token in `localStorage` (1 like/unlike per article per browser)
- IP rate limit: max 30 new likes/hour per IP
- Auto-like on article open (one-way, not toggled)
- In-memory storage — **resets on Railway redeploy**
- To persist likes: add SQLite with `better-sqlite3` npm package

---

## Possible Future Improvements
- [ ] SQLite for persistent likes
- [ ] PWA manifest + service worker (installable app)
- [ ] Google Play TWA (Android app, $25 one-time fee)
- [ ] Search/filter within columns
- [ ] Dark/light theme toggle
- [ ] Push notifications for LIVE sessions
- [ ] Localization (Slovak/Czech)

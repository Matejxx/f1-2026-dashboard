# Publishing a Top Story

Always in English. Every article published on F1racing.sk also gets an English version here.

1. Picture: `node scripts/add-image.mjs <file> <name-with-dashes>` (creates the web sizes and the social card). Pictures with Slovak text need an English version.
2. Article: `articles/<url-slug>.md`. The file name is the URL: `/news/<url-slug>`.
3. Commit and push to `main`. Railway deploys it. A `published_at` in the future = hidden until then.

```
---
title: Headline
description: Lead paragraph under the headline
seo_title: Up to 60 characters
seo_description: Up to 155 characters
tags: Ferrari, Lewis Hamilton, FIA        (team and driver names link to their pages)
cover: image-name
cover_alt: What the picture shows
cover_caption: Credit and licence
published_at: 2026-12-30T12:55:00Z        (UTC)
updated_at: ...                            (optional, after a real change)
source_slug: slug on F1racing.sk           (note for us, not shown)
---
Markdown text. Picture: ![alt](image-name "caption"). A line with only a YouTube link becomes a player.
Links to other stories: /news/<slug>, teams /team/ferrari, drivers /driver/hamilton.
```

Author defaults to Martin Kinder. Do not list sources under the article. Photo credits stay.
Red Bull Content Pool photos: licence ends 28 June 2027, replace them before then.

## Discussion (Whop)

Hidden until these Railway variables exist: `WHOP_CLIENT_ID`, `WHOP_API_KEY`, `WHOP_PRODUCT_ID`, `WHOP_CHECKOUT_URL`.
Database on the Railway volume (`DATA_DIR=/data`). Moderation: `/admin` (`ADMIN_PASSWORD`).
Whop app redirect: `https://www.f1newsletter.com/account/whop`. After purchase: `https://www.f1newsletter.com/account/login`.

## Diskusia: poznámky

- Aplikácia vo Whope musí mať povolenie `oauth:token_exchange` (Developer → aplikácia → Permissions). Bez neho končí prihlásenie na „Login failed“ (`401 invalid_client` v logu).
- Kto je vo Whope správcom biznisu F1newsletter.com, píše po prihlásení ako **F1newsletter.com** s odznakom Editor, bez prezývky a bez platenia. Môže mazať komentáre a blokovať členov. Rovnako píše aj ten, kto sa prihlási heslom cez `/admin`.

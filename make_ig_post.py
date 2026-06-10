#!/usr/bin/env python3
"""
F1 Newsletter — Instagram Post Generator
Usage: python3 make_ig_post.py [team]  (default: auto-picks latest article with image)

Layout:
  - Top: article photo
  - Dark gradient overlay
  - Green left accent bar (team color)
  - F1Newsletter.com red badge (top-left)  |  TEAM badge (top-right)
  - Large white title
  - Green divider
  - Source · GP · Date
  - Green divider
  - "Check more news on F1newsletter.com" (1 line, green url)
  - Output: ~/Desktop/f1newsletter_ig_post.jpg  (1080x1350)
"""

import sys, json, os, urllib.request
from PIL import Image, ImageDraw, ImageFont, ImageFilter

API_URL = "https://www.f1newsletter.com/api/news"
OUTPUT  = os.path.expanduser("~/Desktop/f1newsletter_ig_post.jpg")
W, H    = 1080, 1350

# ── FETCH LATEST ARTICLE WITH IMAGE ───────────────────────────────────────────
def fetch_article(team_filter=None):
    with urllib.request.urlopen(API_URL, timeout=20) as r:
        d = json.load(r)

    all_arts = []
    for team in d['teams']:
        if team_filter and team_filter.lower() not in team['name'].lower():
            continue
        for a in d['news'].get(team['id'], []):
            if a.get('image'):
                all_arts.append({**a, 'team_name': team['name'], 'team_color': team['color']})

    if not all_arts:
        raise ValueError("No articles with images found")

    all_arts.sort(key=lambda x: x['published'], reverse=True)
    return all_arts[0]

# ── DOWNLOAD IMAGE ────────────────────────────────────────────────────────────
def download_image(url):
    # Try to get higher-res version (remove WordPress thumbnail suffix)
    hq = url
    for suffix in ['-300x169', '-1024x576', '-768x432', '-600x338', '-400x225']:
        hq = hq.replace(suffix, '')

    headers = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'}
    for img_url in [hq, url]:
        try:
            req = urllib.request.Request(img_url, headers=headers)
            with urllib.request.urlopen(req, timeout=15) as r:
                data = r.read()
            tmp = '/tmp/ig_article_img.jpg'
            with open(tmp, 'wb') as f:
                f.write(data)
            img = Image.open(tmp).convert('RGB')
            img.save(tmp, 'JPEG', quality=95)
            print(f"  Image: {img.size}  ({len(data)//1024} KB)")
            return tmp
        except Exception as e:
            print(f"  Warn: {e}")
    raise RuntimeError("Could not download image")

# ── FONT HELPER ───────────────────────────────────────────────────────────────
def font(size):
    for p in ['/System/Library/Fonts/Helvetica.ttc',
              '/Library/Fonts/Arial Bold.ttf',
              '/System/Library/Fonts/HelveticaNeue.ttc']:
        try: return ImageFont.truetype(p, size)
        except: pass
    return ImageFont.load_default()

# ── HEX → RGB ─────────────────────────────────────────────────────────────────
def hex2rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

# ── WRAP TITLE TO MAX 3 LINES ─────────────────────────────────────────────────
def wrap_title(text, draw, f, max_w, max_lines=3):
    words = text.split()
    lines, cur = [], []
    for w in words:
        test = ' '.join(cur + [w])
        bb = draw.textbbox((0,0), test, font=f)
        if bb[2]-bb[0] > max_w and cur:
            lines.append(' '.join(cur))
            cur = [w]
        else:
            cur.append(w)
    if cur: lines.append(' '.join(cur))
    return lines[:max_lines]

# ── BUILD POST ────────────────────────────────────────────────────────────────
def build_post(article, img_path):
    team_c = hex2rgb(article.get('team_color', '#e10600'))

    # Canvas
    canvas = Image.new('RGB', (W, H), '#0e1117')

    # Background photo — smart crop: portrait images offset to show center/bottom
    bg = Image.open(img_path)
    scale = W / bg.width
    bg_h = int(bg.height * scale)
    bg = bg.resize((W, bg_h), Image.LANCZOS)
    # For portrait images, show the center-bottom (where subject usually is)
    # For landscape, show top
    if bg.height > W:  # portrait (taller than wide after scale)
        offset_y = -(bg_h // 3)  # shift up to reveal lower 2/3
    else:
        offset_y = 0
    canvas.paste(bg, (0, offset_y))

    # Dark gradient overlay
    grad = Image.new('RGBA', (W, H), (0,0,0,0))
    gd = ImageDraw.Draw(grad)
    for y in range(H):
        alpha = max(0, min(255, int((y - 340) / 370 * 255)))
        gd.line([(0,y),(W,y)], fill=(14,17,23,alpha))
    canvas = Image.alpha_composite(canvas.convert('RGBA'), grad).convert('RGB')

    draw = ImageDraw.Draw(canvas)

    # Green/team left bar
    draw.rectangle([0, 0, 5, H], fill=team_c)

    # ── F1Newsletter.com badge (top-left) ─────────────────────────────────────
    f_badge = font(28)
    badge_txt = "F1Newsletter.com"
    tb = draw.textbbox((0,0), badge_txt, font=f_badge)
    bw = tb[2]-tb[0]+24
    bx, by, bh2 = 28, 28, 46
    draw.rounded_rectangle([bx, by, bx+bw, by+bh2], radius=8, fill='#e10600')
    draw.text((bx+bw//2, by+bh2//2), badge_txt, fill='white', font=f_badge, anchor='mm')

    # ── Team badge (top-right) ────────────────────────────────────────────────
    f_sm = font(26)
    _tn = article.get('team_name','F1').upper()
    team_txt = _tn if len(_tn) <= 12 else _tn.split()[-1]  # "SCUDERIA FERRARI" → "FERRARI"
    tb2 = draw.textbbox((0,0), team_txt, font=f_sm)
    tw = tb2[2]-tb2[0]
    draw.rounded_rectangle([W-tw-36, by, W-20, by+bh2], radius=6, fill=team_c)
    draw.text((W-tw//2-28, by+bh2//2), team_txt, fill='white', font=f_sm, anchor='mm')

    # ── Title: auto-reduce font until full title fits in 3 lines ─────────────
    for title_size in range(80, 36, -4):
        f_xl = font(title_size)
        lines = wrap_title(article['title'], draw, f_xl, W-104, max_lines=10)
        if len(lines) <= 3:
            break
    ty = 690
    for line in lines:
        draw.text((52, ty), line, fill='white', font=f_xl)
        bb = draw.textbbox((0,0), line, font=f_xl)
        ty += (bb[3]-bb[1]) + 12

    # ── Divider 1 ─────────────────────────────────────────────────────────────
    ty += 20
    draw.rectangle([52, ty, 52+80, ty+4], fill=team_c)
    ty += 28

    # ── Meta ──────────────────────────────────────────────────────────────────
    f_meta = font(32)
    source  = article.get('source', '')
    pub     = article.get('published', '')[:10]
    from datetime import datetime
    try:
        dt_str = datetime.fromisoformat(pub).strftime("%B %Y")
    except:
        dt_str = pub
    draw.text((52, ty),    source,  fill='#aaaaaa', font=f_meta)
    draw.text((52, ty+48), dt_str,  fill='#888888', font=f_meta)
    ty += 100

    # ── Divider 2 ─────────────────────────────────────────────────────────────
    ty += 8
    draw.rectangle([52, ty, 52+80, ty+4], fill=team_c)
    ty += 28

    # ── CTA (1 line, auto font-size) ──────────────────────────────────────────
    cta_prefix = "Check more news on "
    cta_suffix = "F1newsletter.com"
    cta_full   = cta_prefix + cta_suffix
    max_cta_w  = W - 52 - 20
    cta_size   = 56
    for size in range(56, 24, -2):
        f_cta = font(size)
        bb = draw.textbbox((0,0), cta_full, font=f_cta)
        if bb[2]-bb[0] <= max_cta_w:
            cta_size = size
            break
    f_cta = font(cta_size)
    draw.text((52, ty), cta_prefix, fill='white', font=f_cta)
    pb = draw.textbbox((0,0), cta_prefix, font=f_cta)
    draw.text((52 + pb[2]-pb[0], ty), cta_suffix, fill=team_c, font=f_cta)

    canvas.save(OUTPUT, 'JPEG', quality=95)
    print(f"\n✅  Saved: {os.path.getsize(OUTPUT)//1024} KB")
    print(f"   → {OUTPUT}")

# ── MAIN ──────────────────────────────────────────────────────────────────────
if __name__ == '__main__':
    team_filter = sys.argv[1] if len(sys.argv) > 1 else None
    print(f"Fetching latest F1 article{' (' + team_filter + ')' if team_filter else ''}...")
    article = fetch_article(team_filter)
    print(f"  Title:  {article['title']}")
    print(f"  Source: {article['source']}  |  Team: {article['team_name']}")
    print(f"  Downloading image...")
    img_path = download_image(article['image'])
    print(f"  Building post...")
    build_post(article, img_path)

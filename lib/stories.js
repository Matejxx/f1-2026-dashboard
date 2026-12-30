// Our own stories: articles/*.md (front matter + Markdown), read once at startup.
// Publishing = commit a file and deploy. Pictures come from scripts/add-image.mjs.
const fs = require('fs');
const path = require('path');
const { Marked } = require('marked');

const SITE = 'https://www.f1newsletter.com';
const DIR = path.join(__dirname, '../articles');
const IMAGES = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/media/index.json'), 'utf8'));
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function image(name) {
  const m = IMAGES[name];
  if (!m) return null;
  const src = w => `/media/${name}-${w}.webp`;
  return {
    width: m.width, height: m.height, og: `/media/${name}-og.jpg`, large: src(m.widths.at(-1)),
    card: src(m.widths.find(w => w >= 800) || m.widths.at(-1)), srcset: m.widths.map(w => `${src(w)} ${w}w`).join(', '),
  };
}
function figure(name, alt, caption, eager) {
  const m = image(name);
  if (!m) throw new Error(`Missing image: ${name}`);
  return `<figure><img src="${m.card}" srcset="${m.srcset}" sizes="(max-width: 760px) 100vw, 720px" width="${m.width}" height="${m.height}" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'}>${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
}

const marked = new Marked({
  renderer: {
    image({ href, title, text }) { return figure(href, text, title); },
    link({ href, tokens }) {
      const ext = /^https?:/.test(href) && !href.startsWith(SITE);
      return `<a href="${esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${this.parser.parseInline(tokens)}</a>`;
    },
    paragraph({ tokens, raw }) {
      const only = raw.trim();
      if (tokens.length === 1 && tokens[0].type === 'image') return this.parser.parseInline(tokens);
      // A line with nothing but a YouTube link becomes the player
      const yt = only.match(/^https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})\S*$/);
      if (yt) return `<div class="st-video"><iframe src="https://www.youtube-nocookie.com/embed/${yt[1]}" loading="lazy" allowfullscreen title="YouTube video"></iframe></div>`;
      return `<p>${this.parser.parseInline(tokens)}</p>\n`;
    },
  },
  hooks: { postprocess: html => html.replace(/<table>/g, '<div class="st-table"><table>').replace(/<\/table>/g, '</table></div>') },
});

function load(file) {
  const m = fs.readFileSync(path.join(DIR, file), 'utf8').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${file}: missing front matter`);
  const meta = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  for (const k of ['title', 'description', 'cover', 'published_at']) if (!meta[k]) throw new Error(`${file}: missing ${k}`);
  const slug = file.replace(/\.md$/, '');
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error(`${file}: bad file name`);
  if (!image(meta.cover)) throw new Error(`${file}: unknown cover ${meta.cover}`);
  return {
    slug, url: `/news/${slug}`, title: meta.title, description: meta.description,
    seoTitle: meta.seo_title || meta.title, seoDescription: meta.seo_description || meta.description,
    tags: (meta.tags || '').split(',').map(t => t.trim()).filter(Boolean), author: meta.author || 'Martin Kinder',
    published: new Date(meta.published_at).toISOString(), updated: new Date(meta.updated_at || meta.published_at).toISOString(),
    image: image(meta.cover), cover: figure(meta.cover, meta.cover_alt || meta.title, meta.cover_caption, true),
    html: marked.parse(m[2]), minutes: Math.max(1, Math.round(m[2].split(/\s+/).length / 220)),
  };
}

// A broken file must not take the whole site down: log it and skip it
const ALL = fs.readdirSync(DIR).filter(f => f.endsWith('.md')).flatMap(f => {
  try { return [load(f)]; } catch (e) { console.error('[stories]', e.message); return []; }
}).sort((a, b) => b.published.localeCompare(a.published));

// A future published_at = scheduled
const list = () => { const now = new Date().toISOString(); return ALL.filter(s => s.published <= now); };
const bySlug = slug => list().find(s => s.slug === slug) || null;
// Same shape as the aggregated articles, so the homepage cards and likes just work
const card = s => ({ id: `story:${s.slug}`, title: s.title, link: s.url, summary: s.description, published: s.published, source: 'F1newsletter.com', image: s.image.card });

module.exports = { SITE, list, bySlug, card, esc };

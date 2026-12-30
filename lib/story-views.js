// HTML for our own stories: the /news list, /news/:slug pages and the homepage popup.
const { SITE, list, card, esc } = require('./stories');

const fmt = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

module.exports = ({ pageHead, pageChrome, renderArticleCards, teams, drivers, discussion }) => {
  const tagUrl = tag => {
    const t = teams.find(x => x.shortName === tag || x.name === tag);
    if (t) return `/team/${t.id}`;
    const d = drivers.find(x => x.name === tag);
    return d ? `/driver/${d.slug}` : null;
  };
  const chip = tag => (tagUrl(tag) ? `<a href="${tagUrl(tag)}">${esc(tag)}</a>` : `<span>${esc(tag)}</span>`);

  // Shared by the full page and the popup
  const article = s => {
    const more = list().filter(x => x.slug !== s.slug).slice(0, 3);
    return `<article class="story" data-slug="${s.slug}">
  <header>
    <h1>${esc(s.title)}</h1>
    <p class="st-lead">${esc(s.description)}</p>
    <p class="st-by">By <strong>${esc(s.author)}</strong> · <time datetime="${s.published}">${fmt(s.published)}</time> · ${s.minutes} min read</p>
  </header>
  ${s.cover}
  <div class="st-body">${s.html}</div>
  ${s.tags.length ? `<div class="st-tags">${s.tags.map(chip).join('')}</div>` : ''}
  ${discussion ? `<section class="disk" id="discussion" data-story="${s.slug}"><h2>Discussion</h2></section>` : ''}
  ${more.length ? `<aside class="st-more"><h2>More Top Stories</h2>${more.map(m => `<a href="${m.url}" data-story-link><img src="${m.image.card}" alt="" loading="lazy" width="160" height="90"><span>${esc(m.title)}</span></a>`).join('')}</aside>` : ''}
</article>`;
  };

  const crumbs = items => ({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
  });

  const storyPage = s => {
    const url = SITE + s.url;
    const ld = {
      '@context': 'https://schema.org', '@type': 'NewsArticle', headline: s.title, description: s.seoDescription,
      image: [SITE + s.image.og, SITE + s.image.large], datePublished: s.published, dateModified: s.updated,
      author: [{ '@type': 'Person', name: s.author, url: `${SITE}/about` }],
      publisher: { '@type': 'Organization', name: 'F1 Newsletter', url: SITE, logo: { '@type': 'ImageObject', url: `${SITE}/icon-512.png` } },
      mainEntityOfPage: url, keywords: s.tags.join(', '), inLanguage: 'en', isAccessibleForFree: true,
    };
    return `<!DOCTYPE html>
<html lang="en">
${pageHead({ title: s.seoTitle, desc: s.seoDescription, url, ogTitle: s.title, ogAlt: s.title, image: SITE + s.image.og, article: s, jsonLd: [ld, crumbs([['F1 Newsletter', SITE], ['Top Stories', `${SITE}/news`], [s.title, url]])] })}
${pageChrome({ bodyData: 'data-page="story"', mainHTML: `<main class="team-main"><div class="st-wrap"><nav class="st-crumbs"><a href="/">Home</a> › <a href="/news">Top Stories</a></nav>${article(s)}</div></main>` })}
</html>`;
  };

  const listPage = () => {
    const all = list();
    const url = `${SITE}/news`;
    const desc = 'Original Formula 1 stories and opinion from F1newsletter.com: driver market, team politics, money and technology.';
    const ld = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Top Stories', url, description: desc,
      mainEntity: { '@type': 'ItemList', itemListElement: all.map((s, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + s.url, name: s.title })) } };
    return `<!DOCTYPE html>
<html lang="en">
${pageHead({ title: 'F1 Top Stories — Original News & Analysis | F1 Newsletter', desc, url, ogAlt: 'F1 Top Stories', jsonLd: [ld, crumbs([['F1 Newsletter', SITE], ['Top Stories', url]])] })}
${pageChrome({ bodyData: 'data-page="news"', mainHTML: `<main class="team-main" style="--team-color:#e10600"><div class="team-container"><div class="team-hero"><div class="team-hero-top"><div class="team-hero-bar"></div><div class="team-hero-titles"><h1>F1 Top Stories</h1><p class="team-hero-drivers">Original stories by F1newsletter.com</p></div></div></div><div class="team-feed">${renderArticleCards(all.map(card), 'No stories yet.')}</div></div></main>` })}
</html>`;
  };

  const rulesPage = (contact, price) => {
    const url = `${SITE}/discussion-rules`;
    return `<!DOCTYPE html>
<html lang="en">
${pageHead({ title: 'Discussion rules | F1 Newsletter', desc: 'How the discussion on F1newsletter.com works and what does not belong in it.', url, ogAlt: 'Discussion rules', jsonLd: [] })}
${pageChrome({ bodyData: 'data-page="static"', mainHTML: `<main class="team-main"><div class="st-wrap"><article class="story"><h1>Discussion rules</h1><div class="st-body">
<p>Anyone can read the discussion. Members who log in with Whop and have an active membership can write in it. Our own comments are signed F1newsletter.com and carry an Editor badge.</p>
<h2>What does not belong here</h2><ul><li>insults, threats and hate speech,</li><li>other people's personal data,</li><li>advertising and spam,</li><li>illegal content, including links to pirate streams.</li></ul>
<h2>What we do about it</h2><p>We delete the comment. If the breach is serious or repeated, we block its author from the discussion. Criticising us is not a reason for deletion.</p>
<h2>Reports and appeals</h2><p>Use the Report link under a comment. If you disagree with a deletion or a block, write to <a href="mailto:${contact}">${contact}</a>.</p>
<h2>Membership</h2><p>${esc(price)} If you do not cancel during the free week, Whop charges you and then renews the membership every month. Whop handles payments and cancellations, and you can cancel at any time in your Whop account. When your membership ends, your older comments stay on the site but you cannot post new ones. You can delete your own comments.</p>
</div></article></div></main>` })}
</html>`;
  };

  return { article, storyPage, listPage, rulesPage };
};

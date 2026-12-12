// Build-time HTML. All data goes through esc(). All internal links are relative.
import { allItems } from './lib/store.js';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ENTITIES[c]);
const href = (url) => (/^https?:\/\//i.test(url) ? esc(url) : '#');
const date = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' });
// Days follow the same clock as the dates shown on items.
export const dayOf = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const longDay = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const monthOf = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const KIND = { video: 'Video', short: 'Short', post: 'Post', paste: 'Pasted post', instagram: 'Instagram' };

function layout({ title, root, page, body }) {
  const nav = [['home', '', 'Creators'], ['digest', 'digest/', 'Digest'], ['interests', 'interests/', 'Interests']]
    .map(([id, path, label]) => `<a href="${root}${path || './'}"${id === page ? ' aria-current="page"' : ''}>${label}</a>`)
    .join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<link rel="preload" href="${root}fonts/bricolage.woff2" as="font" type="font/woff2" crossorigin>
<title>${esc(title)}</title>
<link rel="stylesheet" href="${root}styles.css">
<link rel="icon" href="data:,">
</head>
<body data-page="${page}">
<header><a class="brand" href="${root || './'}">Creator Pulse</a><nav>${nav}</nav></header>
<main>
${body}
<footer>Summaries are written by AI (Claude) and may be wrong. They are not quotes. Follow the link to check the source.</footer>
</main>
</body>
</html>
`;
}

const groupOf = (site, c) => site.groups.find((g) => g.id === c.group) ?? { name: 'Other', color: '#b8c2cc' };

export function itemCard(site, item, root, { byline = true } = {}) {
  const creator = site.creators.find((c) => c.id === item.creator);
  const tags = item.tags
    .map((t) => site.interests.find((i) => i.id === t))
    .filter(Boolean)
    .map((i) => `<a class="tag" href="${root}interests/#${esc(i.id)}">${esc(i.name)}</a>`)
    .join('');
  return `<li class="item">
<p class="meta">${byline && creator ? `<a href="${root}creators/${esc(creator.id)}/">${esc(creator.name)}</a> · ` : ''}${KIND[item.kind] ?? 'Item'} · ${date(item.published)}${item.source === 'narrative' ? ' · from a stored AI description of the video' : ['description', 'caption'].includes(item.source) ? ` · from the ${item.source} only` : ''}</p>
<h3><a href="${href(item.url)}">${esc(item.title)}</a></h3>
<p>${esc(item.summary)}</p>
${item.points.length ? `<details><summary>Key points</summary><ul>${item.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></details>` : ''}
${tags ? `<p class="tags">${tags}</p>` : ''}
</li>`;
}

export function homePage(site) {
  const groups = site.groups.map((g) => {
    const cards = site.creators.filter((c) => c.group === g.id).map((c) => {
      const newest = site.items[c.id][0];
      const line = site.profiles[c.id]?.overview ?? (newest ? newest.summary : 'No summaries yet.');
      return `<li><a href="creators/${esc(c.id)}/"><strong>${esc(c.name)}</strong><span>${esc(line)}</span>${newest ? `<time>Latest ${date(newest.published)}</time>` : ''}</a></li>`;
    });
    return cards.length ? `<section style="--c:${esc(g.color)}"><h2 class="group">${esc(g.name)}</h2><ul class="creators">${cards.join('\n')}</ul></section>` : '';
  });
  const recent = allItems(site).slice(0, 20);
  return layout({
    title: 'Creator Pulse',
    root: '',
    page: 'home',
    body: `<h1>Who says what about AI</h1>
${groups.join('\n')}
<h2 class="section">Newest</h2>
${recent.length ? `<ul class="items">${recent.map((i) => itemCard(site, i, '')).join('\n')}</ul>` : '<p class="empty">Nothing yet.</p>'}`,
  });
}

export function creatorPage(site, creator) {
  const root = '../../';
  const group = groupOf(site, creator);
  const items = site.items[creator.id].map((i) => ({ ...i, creator: creator.id }));
  const profile = site.profiles[creator.id];
  const byId = new Map(items.map((i) => [i.id, i]));
  const source = (id) => byId.get(id) && `<a href="${href(byId.get(id).url)}">${esc(byId.get(id).title)}</a>`;
  const links = [
    creator.youtube && `<a class="button" href="https://www.youtube.com/channel/${esc(creator.youtube)}">YouTube</a>`,
    creator.instagram && `<a class="button" href="https://www.instagram.com/${esc(creator.instagram)}/">Instagram</a>`,
    creator.feed && `<a class="button" href="${href(new URL(creator.feed).origin)}">Blog</a>`,
  ].filter(Boolean).join(' ');

  const opinions = profile
    ? `<p class="overview">${esc(profile.overview)}</p>
${profile.opinions.length ? `<ul class="opinions">${profile.opinions.map((o) => `<li><p>${esc(o.text)}</p><p class="sources">From: ${o.ids.map(source).filter(Boolean).join(' · ')}</p></li>`).join('\n')}</ul>` : ''}
${profile.highlights.length ? `<h2 class="section">Highlights</h2><ul class="opinions">${profile.highlights.map((h) => `<li><p>${esc(h.text)}</p><p class="sources">From: ${source(h.id) ?? ''}</p></li>`).join('\n')}</ul>` : ''}`
    : '<p class="empty">No opinion summary yet. It appears once a few items are summarized.</p>';

  return layout({
    title: `${creator.name} · Creator Pulse`,
    root,
    page: 'creator',
    body: `<div class="jacket" style="--c:${esc(group.color)}"><h1>${esc(creator.name)}</h1><p class="byline">${esc(group.name)}</p></div>
<p class="actions">${links}</p>
<h2 class="section">On AI and building with AI</h2>
${opinions}
<h2 class="section">Feed</h2>
${items.length ? `<ul class="items">${items.slice(0, 40).map((i) => itemCard(site, i, root, { byline: false })).join('\n')}</ul>` : '<p class="empty">Nothing summarized yet.</p>'}`,
  });
}

export function interestsPage(site) {
  const items = allItems(site);
  const sections = site.interests.map((interest) => {
    const own = items.filter((i) => i.tags.includes(interest.id)).slice(0, 20);
    return `<section id="${esc(interest.id)}"><h2 class="section">${esc(interest.name)}</h2>
${own.length ? `<ul class="items">${own.map((i) => itemCard(site, i, '../')).join('\n')}</ul>` : '<p class="empty">Nothing yet.</p>'}</section>`;
  });
  const jump = site.interests.map((i) => `<a class="button" href="#${esc(i.id)}">${esc(i.name)}</a>`).join(' ');
  return layout({
    title: 'Interests · Creator Pulse',
    root: '../',
    page: 'interests',
    body: `<h1>Interests</h1>\n<p class="actions">${jump}</p>\n${sections.join('\n')}`,
  });
}

// Items grouped by the day they were published, newest day first.
export function digestDays(site) {
  const days = new Map();
  for (const item of allItems(site)) {
    const day = dayOf(item.published);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(item);
  }
  return [...days].map(([day, items]) => ({ day, items }));
}

export function digestIndexPage(site, days = digestDays(site)) {
  const name = (id) => site.creators.find((c) => c.id === id)?.name ?? id;
  const months = new Map();
  for (const d of days) {
    const m = monthOf(d.day);
    if (!months.has(m)) months.set(m, []);
    months.get(m).push(d);
  }
  const sections = [...months].map(([month, list]) => `<h2 class="section">${esc(month)}</h2>
<ul class="days">${list.map(({ day, items }) => {
    const who = [...new Set(items.map((i) => i.creator))].map(name);
    return `<li><a href="${esc(day)}/"><strong>${esc(longDay(day))}</strong><span>${items.length} item${items.length === 1 ? '' : 's'} · ${esc(who.slice(0, 4).join(', '))}${who.length > 4 ? ` and ${who.length - 4} more` : ''}</span></a></li>`;
  }).join('\n')}</ul>`);
  return layout({
    title: 'Digest archive · Creator Pulse',
    root: '../',
    page: 'digest',
    body: `<h1>Digest archive</h1>
<p>Everything summarized, one page per day it was published. The newest day is first.</p>
${days.length ? sections.join('\n') : '<p class="empty">Nothing yet.</p>'}`,
  });
}

export function digestDayPage(site, days, index) {
  const { day, items } = days[index];
  const root = '../../';
  const newer = days[index - 1];
  const older = days[index + 1];
  const pager = [
    older && `<a class="button" href="../${esc(older.day)}/">Older: ${esc(date(`${older.day}T12:00:00Z`))}</a>`,
    `<a class="button" href="../">All days</a>`,
    newer && `<a class="button" href="../${esc(newer.day)}/">Newer: ${esc(date(`${newer.day}T12:00:00Z`))}</a>`,
  ].filter(Boolean).join(' ');
  const creators = new Set(items.map((i) => i.creator)).size;
  return layout({
    title: `${longDay(day)} · Creator Pulse`,
    root,
    page: 'digest',
    body: `<h1>${esc(longDay(day))}</h1>
<p>${items.length} item${items.length === 1 ? '' : 's'} from ${creators} creator${creators === 1 ? '' : 's'}.</p>
<p class="actions">${pager}</p>
<ul class="items">${items.map((i) => itemCard(site, i, root)).join('\n')}</ul>
<p class="actions">${pager}</p>`,
  });
}

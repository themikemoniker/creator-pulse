// Minimal RSS and Atom parsing for the feeds we read. No dependencies.
import { createHash } from 'node:crypto';

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] !== '#') return NAMED[e] ?? m;
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : m;
  });

export const stripHtml = (html) =>
  decode(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

export const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  if (!m) return '';
  const cdata = m[1].match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return cdata ? cdata[1] : decode(m[1]);
}

const iso = (s) => (Number.isNaN(Date.parse(s)) ? null : new Date(s).toISOString());

export function parseYouTube(xml) {
  return xml.split('<entry>').slice(1).map((e) => {
    const video = tag(e, 'yt:videoId');
    const short = e.includes(`/shorts/${video}`);
    return {
      id: `yt-${video}`,
      video,
      kind: short ? 'short' : 'video',
      title: tag(e, 'title').trim(),
      url: short ? `https://www.youtube.com/shorts/${video}` : `https://www.youtube.com/watch?v=${video}`,
      published: iso(tag(e, 'published')),
      text: tag(e, 'media:description').trim(),
    };
  }).filter((i) => i.video && i.published);
}

export function parseBlog(xml, base) {
  const blocks = xml.match(/<(entry|item)[\s>][\s\S]*?<\/\1>/g) ?? [];
  return blocks.map((b) => {
    const links = [...b.matchAll(/<link\b([^>]*?)\/?>/g)].map((m) => m[1]);
    const alt = links.find((a) => /rel=["']alternate["']/.test(a)) ?? links.find((a) => !/rel=/.test(a) && /href=/.test(a));
    const href = alt?.match(/href=["']([^"']+)["']/)?.[1];
    const raw = href ? decode(href) : tag(b, 'link').trim();
    if (!raw) return null;
    const url = new URL(raw, base).href;
    const body = tag(b, 'content:encoded') || tag(b, 'content') || tag(b, 'summary') || tag(b, 'description');
    return {
      id: `web-${hash(url)}`,
      kind: 'post',
      title: stripHtml(tag(b, 'title')),
      url,
      published: iso(tag(b, 'published') || tag(b, 'pubDate') || tag(b, 'updated')),
      text: stripHtml(body),
    };
  }).filter((i) => i && i.published && /^https?:/.test(i.url)).sort((a, b) => b.published.localeCompare(a.published));
}

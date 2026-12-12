// Instagram items from Muse's file in the shared agents-broker folder (read only, treated as data).
// Only reels by creators in config/creators.json are used. Muse's file also holds other accounts'
// reels (what Jordan saved or liked). Those stay out of this public site.
import { join } from 'node:path';
import { listDir, readJson, writeJson } from './store.js';

const MAX = 50;

export function toIso(s) {
  if (typeof s !== 'string') return null;
  const t = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s.replace(' ', 'T')}Z`); // no zone: read as UTC
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

export function toItems(file, creators) {
  const byHandle = new Map(creators.filter((c) => c.instagram).map((c) => [c.instagram.toLowerCase(), c.id]));
  const out = [];
  for (const r of (Array.isArray(file?.items) ? file.items : []).slice(0, MAX)) {
    const creator = byHandle.get(String(r?.author ?? '').toLowerCase());
    const m = String(r?.url ?? '').match(/^https:\/\/www\.instagram\.com\/(reel|p)\/([\w-]+)\/?$/);
    const published = toIso(r?.published);
    const narrative = String(r?.narrative ?? '').trim();
    if (!creator || !m || !published || !narrative) continue;
    out.push({
      id: `ig-${m[2]}`,
      creator,
      kind: 'instagram',
      via: 'narrative',
      url: `https://www.instagram.com/${m[1]}/${m[2]}/`,
      title: String(r.title ?? '').trim().slice(0, 90) || 'Instagram reel',
      published,
      text: narrative,
    });
  }
  return out;
}

// Puts reels we have not summarized into the inbox. Returns how many are new.
export async function importMuse({ file, creators, have, inbox }) {
  const data = await readJson(file, null);
  if (!data) return null;
  const queued = new Set(await listDir(inbox));
  let added = 0;
  for (const item of toItems(data, creators)) {
    if (have.has(item.id) || queued.has(`${item.id}.json`)) continue;
    await writeJson(join(inbox, `${item.id}.json`), item);
    added++;
  }
  return added;
}

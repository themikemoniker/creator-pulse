// Instagram posts through Apify's apify/instagram-scraper. Apify charges per result,
// so every call asks only for new posts, is capped, and is counted against a monthly limit.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeJson } from './store.js';

const API = 'https://api.apify.com/v2/acts/apify~instagram-scraper/run-sync-get-dataset-items';
export const PRICE = 0.0027; // USD per result on the free plan
export const MONTHLY_CAP = 1700; // results, about $4.60 of the free $5
const BACKFILL = 10;
const PER_RUN = 3;

export async function readToken(file) {
  try {
    return (await readFile(file, 'utf8')).match(/^\s*APIFY_TOKEN\s*=\s*["']?([^"'\s]+)/m)?.[1] ?? null;
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

export function toItems(results, creator, since) {
  return results
    .filter((r) => /^[\w-]+$/.test(r.shortCode ?? '') && !Number.isNaN(Date.parse(r.timestamp)))
    .map((r) => {
      const caption = String(r.caption ?? '').trim();
      return {
        id: `ig-${r.shortCode}`,
        creator,
        kind: 'instagram',
        url: `https://www.instagram.com/p/${r.shortCode}/`,
        title: caption.split('\n')[0].slice(0, 90) || 'Instagram post',
        published: new Date(r.timestamp).toISOString(),
        text: caption,
      };
    })
    .filter((i) => !since || i.published > since);
}

// Saves new posts to the inbox, where the update run picks them up. A post is only paid for once.
export async function fetchInstagram({ creators, state, token, inbox, now = new Date(), request = fetch }) {
  state.instagram ??= {};
  const month = now.toISOString().slice(0, 7);
  if (state.apify?.month !== month) state.apify = { month, results: 0 };
  let saved = 0;
  for (const c of creators.filter((c) => c.instagram)) {
    const since = state.instagram[c.id];
    const limit = Math.min(since ? PER_RUN : BACKFILL, MONTHLY_CAP - state.apify.results);
    if (limit <= 0) {
      console.warn(`Instagram paused: reached ${MONTHLY_CAP} results for ${month}.`);
      break;
    }
    const query = new URLSearchParams({ maxItems: String(limit), maxTotalChargeUsd: (limit * PRICE).toFixed(4) });
    const input = {
      directUrls: [`https://www.instagram.com/${c.instagram}/`],
      resultsType: 'posts',
      resultsLimit: limit,
      skipPinnedPosts: true,
      // one second later, so the last post we saw is not returned and billed again
      ...(since && { onlyPostsNewerThan: new Date(Date.parse(since) + 1000).toISOString() }),
    };
    try {
      const r = await request(`${API}?${query}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(320_000),
      });
      if ([401, 402, 403].includes(r.status)) {
        console.warn(`Instagram skipped: Apify returned ${r.status} (check the token and remaining credit).`);
        break;
      }
      if (!r.ok) throw new Error(`Apify returned ${r.status}`);
      const results = await r.json();
      state.apify.results += results.length;
      const items = toItems(results, c.id, since);
      for (const item of items) await writeJson(join(inbox, `${item.id}.json`), item);
      if (items.length) state.instagram[c.id] = items.map((i) => i.published).sort().at(-1);
      else if (results[0]?.error) console.warn(`instagram ${c.id}: ${results[0].errorDescription ?? results[0].error}`);
      saved += items.length;
    } catch (e) {
      state.apify.results += limit; // the run may have been billed
      console.warn(`instagram ${c.id}: ${e.message}`);
    }
  }
  return saved;
}

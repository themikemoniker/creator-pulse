// Decides what gets summarized, and when a creator profile is rebuilt.
const DAY = 864e5;

// The first time we see a creator, only their newest `backfill` items count. Later items all count.
export function cutoffFor(entries, backfill) {
  const dates = entries.map((e) => e.published).sort().reverse();
  return dates[Math.min(backfill, dates.length) - 1] ?? null;
}

// Newest item of every creator first, then everyone's second newest, and so on.
export function interleave(lists) {
  return lists
    .flatMap((list) => [...list].sort((a, b) => b.published.localeCompare(a.published)).map((item, rank) => ({ item, rank })))
    .sort((a, b) => a.rank - b.rank || b.item.published.localeCompare(a.item.published))
    .map((x) => x.item);
}

// Long items go one per call. Short ones share a call.
export function batches(items, { shortChars = 4000, size = 10 } = {}) {
  const short = items.filter((i) => i.content.length <= shortChars);
  const out = items.filter((i) => i.content.length > shortChars).map((i) => [i]);
  for (let n = 0; n < short.length; n += size) out.push(short.slice(n, n + size));
  return out;
}

// Keep the start and the end of a long transcript.
export function clip(text, max = 32000) {
  if (text.length <= max) return text;
  const head = Math.floor(max * 0.75);
  return `${text.slice(0, head)}\n[...]\n${text.slice(head - max)}`;
}

export function needsProfile(profile, count, pending, now = Date.now()) {
  if (!count) return false;
  if (!profile) return count >= 3 || pending === 0;
  if (count <= profile.itemCount) return false;
  return count >= profile.itemCount * 2 || now - Date.parse(profile.builtAt) >= 7 * DAY;
}

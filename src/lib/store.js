import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    throw e;
  }
}

export async function writeJson(file, value) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, `${JSON.stringify(value, null, 1)}\n`);
  await rename(`${file}.tmp`, file);
}

export async function loadSite(root) {
  const config = await readJson(join(root, 'config/creators.json'));
  const items = {};
  const profiles = {};
  for (const c of config.creators) {
    items[c.id] = await readJson(join(root, 'data/items', `${c.id}.json`), []);
    profiles[c.id] = await readJson(join(root, 'data/creators', `${c.id}.json`), null);
  }
  return { ...config, items, profiles };
}

export const allItems = (site) =>
  site.creators.flatMap((c) => site.items[c.id].map((i) => ({ ...i, creator: c.id }))).sort((a, b) => b.published.localeCompare(a.published));

// The file a daily digest reads.
export function latest(site, now = Date.now(), hours = 48) {
  const names = Object.fromEntries(site.creators.map((c) => [c.id, c.name]));
  return allItems(site)
    .filter((i) => now - Date.parse(i.published) <= hours * 36e5)
    .map(({ id, creator, kind, title, url, published, summary, tags }) => ({ id, creator: names[creator], kind, title, url, published, summary, tags }));
}

export async function listDir(dir) {
  try {
    return await readdir(dir);
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

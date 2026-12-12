import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { allItems, loadSite, readJson } from '../src/lib/store.js';
import * as page from '../src/render.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export async function build(out = join(root, 'dist')) {
  const site = await loadSite(root);
  const emit = async (path, content) => {
    const file = join(out, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  };

  await rm(out, { recursive: true, force: true });
  await cp(join(root, 'src/site'), out, { recursive: true });
  await emit('.nojekyll', '');
  await emit('latest.json', JSON.stringify(await readJson(join(root, 'data/latest.json'), { generatedAt: null, windowHours: 48, items: [] })));
  await emit('index.html', page.homePage(site));
  await emit('interests/index.html', page.interestsPage(site));
  const days = page.digestDays(site);
  await emit('digest/index.html', page.digestIndexPage(site, days));
  for (let i = 0; i < days.length; i++) await emit(`digest/${days[i].day}/index.html`, page.digestDayPage(site, days, i));
  for (const c of site.creators) await emit(`creators/${c.id}/index.html`, page.creatorPage(site, c));
  return { creators: site.creators.length, items: allItems(site).length, days: days.length };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const s = await build();
  console.log(`Built dist/: ${s.creators} creators, ${s.items} items, ${s.days} digest days.`);
}

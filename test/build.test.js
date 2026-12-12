import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from '../scripts/build.js';
import { dayOf, itemCard } from '../src/render.js';
import { loadSite } from '../src/lib/store.js';

test('escapes item data and refuses script links', () => {
  const html = itemCard(
    { creators: [], interests: [] },
    { creator: 'x', kind: 'post', title: '<script>', url: 'javascript:alert(1)', published: '2026-01-01', summary: 'a & <b>', points: [], tags: [] },
    '',
  );
  assert.ok(!html.includes('<script>') && !html.includes('<b>') && !html.includes('javascript:'));
});

test('config is consistent', async () => {
  const site = await loadSite(join(import.meta.dirname, '..'));
  assert.equal(new Set(site.creators.map((c) => c.id)).size, site.creators.length);
  for (const c of site.creators) {
    assert.match(c.id, /^[a-z0-9-]+$/);
    assert.ok(site.groups.some((g) => g.id === c.group), `${c.id}: unknown group`);
    assert.ok(c.youtube || c.feed, `${c.id}: no source`);
  }
});

test('builds the real data into a complete site', async (t) => {
  const out = await mkdtemp(join(tmpdir(), 'pulse-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  const { creators } = await build(out);
  const read = (p) => readFile(join(out, p), 'utf8');
  for (const p of ['index.html', 'interests/index.html', 'styles.css', 'fonts/bricolage.woff2']) await read(p);
  assert.ok(Array.isArray(JSON.parse(await read('latest.json')).items));
  assert.ok(creators >= 25);
  await read('creators/simon-willison/index.html');
  const archive = await read('digest/index.html');
  const site = await loadSite(join(import.meta.dirname, '..'));
  const newest = Object.values(site.items).flat().map((i) => i.published).sort().at(-1);
  if (newest) {
    assert.ok(archive.includes(`href="${dayOf(newest)}/"`));
    assert.match(await read(`digest/${dayOf(newest)}/index.html`), /All days/);
  }
});

test('days follow the site clock', () => {
  assert.equal(dayOf('2026-12-12T03:00:00Z'), '2026-12-11');
  assert.equal(dayOf('2026-12-12T15:00:00Z'), '2026-12-12');
});

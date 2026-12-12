import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importMuse, toIso, toItems } from '../src/lib/muse.js';

const creators = [{ id: 'asha', instagram: 'ashabuilds' }, { id: 'other' }];
const row = (author, code, extra = {}) => ({ author, url: `https://www.instagram.com/reel/${code}/`, title: 'T', published: '2026-12-11 15:13:09', kind: 'saved', narrative: 'A description.', ...extra });

test('keeps only reels by listed creators, and no saved/liked labels', () => {
  const items = toItems({ items: [row('AshaBuilds', 'abc'), row('stranger', 'def')] }, creators);
  assert.deepEqual(items.map((i) => [i.id, i.creator, i.published]), [['ig-abc', 'asha', '2026-12-11T15:13:09.000Z']]);
  assert.ok(!('kind' in items[0]) || items[0].kind === 'instagram');
  assert.ok(!JSON.stringify(items).includes('saved'));
});

test('skips rows that are malformed or lack a description', () => {
  const bad = [row('ashabuilds', 'a', { url: 'https://evil.test/reel/a/' }), row('ashabuilds', 'b', { narrative: '' }), row('ashabuilds', 'c', { published: 'nope' }), null, 'x'];
  assert.deepEqual(toItems({ items: bad }, creators), []);
  assert.deepEqual(toItems({ items: 'nope' }, creators), []);
  assert.deepEqual(toItems(null, creators), []);
});

test('dates without a zone are read as UTC', () => {
  assert.equal(toIso('2026-01-02 03:04:05'), '2026-01-02T03:04:05.000Z');
  assert.equal(toIso('2026-01-02T03:04:05+02:00'), '2026-01-02T01:04:05.000Z');
});

test('imports once, skips known items, and tolerates a missing file', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'muse-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'f.json');
  const inbox = join(dir, 'inbox');
  assert.equal(await importMuse({ file, creators, have: new Set(), inbox }), null);
  await writeFile(file, JSON.stringify({ items: [row('ashabuilds', 'a'), row('ashabuilds', 'b')] }));
  assert.equal(await importMuse({ file, creators, have: new Set(['ig-b']), inbox }), 1);
  assert.equal(await importMuse({ file, creators, have: new Set(['ig-b']), inbox }), 0);
  assert.deepEqual(await readdir(inbox), ['ig-a.json']);
});

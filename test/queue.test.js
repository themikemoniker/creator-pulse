import test from 'node:test';
import assert from 'node:assert/strict';
import { batches, clip, cutoffFor, interleave, needsProfile } from '../src/lib/queue.js';
import { clean } from '../src/lib/summarize.js';

const at = (d, id = d) => ({ id, published: `2026-01-${d}` });

test('backfill keeps only the newest items', () => {
  assert.equal(cutoffFor([at('01'), at('03'), at('02')], 2), '2026-01-02');
  assert.equal(cutoffFor([at('01')], 5), '2026-01-01');
  assert.equal(cutoffFor([], 5), null);
});

test('every creator gets a turn before anyone gets a second', () => {
  const order = interleave([[at('09', 'a1'), at('08', 'a2')], [at('01', 'b1')]]).map((i) => i.id);
  assert.deepEqual(order, ['a1', 'b1', 'a2']);
});

test('short items share a call', () => {
  const items = [{ content: 'x'.repeat(5000) }, ...Array.from({ length: 12 }, () => ({ content: 'x' }))];
  assert.deepEqual(batches(items).map((b) => b.length), [1, 10, 2]);
});

test('clip keeps both ends', () => {
  const out = clip(`start${'-'.repeat(100)}end`, 40);
  assert.ok(out.startsWith('start') && out.endsWith('end') && out.length < 60);
});

test('profiles rebuild at most weekly unless the item count doubles', () => {
  const now = Date.parse('2026-02-01');
  const profile = { itemCount: 10, builtAt: '2026-01-30' };
  assert.equal(needsProfile(null, 2, 3, now), false);
  assert.equal(needsProfile(null, 3, 3, now), true);
  assert.equal(needsProfile(profile, 11, 0, now), false);
  assert.equal(needsProfile(profile, 20, 0, now), true);
  assert.equal(needsProfile({ ...profile, builtAt: '2026-01-01' }, 11, 0, now), true);
});

test('drops ids and tags the model made up', () => {
  const out = clean(
    [{ id: 'a', summary: 's', points: [], opinion: '', tags: ['speech', 'nope'] }, { id: 'zzz', summary: 's', points: [], opinion: '', tags: [] }],
    [{ id: 'a' }],
    [{ id: 'speech' }],
  );
  assert.deepEqual([...out.keys()], ['a']);
  assert.deepEqual(out.get('a').tags, ['speech']);
});

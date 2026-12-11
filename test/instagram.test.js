import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fetchInstagram, MONTHLY_CAP, readToken } from '../src/lib/instagram.js';

const post = (shortCode, day) => ({ shortCode, timestamp: `2026-01-${day}T00:00:00.000Z`, caption: 'Hello\nmore' });
const creators = [{ id: 'a', instagram: 'a_handle' }, { id: 'no-instagram' }];
const reply = (body, status = 200) => async () => ({ ok: status < 300, status, json: async () => body });

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ig-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('backfills 10, then asks only for newer posts', async (t) => {
  const inbox = await setup(t);
  const state = {};
  const calls = [];
  const request = async (url, init) => {
    calls.push({ url, input: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => (calls.length === 1 ? [post('x', '01'), post('y', '02')] : []) };
  };
  const now = new Date('2026-01-03');
  assert.equal(await fetchInstagram({ creators, state, token: 't', inbox, now, request }), 2);
  assert.equal(await fetchInstagram({ creators, state, token: 't', inbox, now, request }), 0);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].input.resultsLimit, 10);
  assert.equal(calls[0].input.onlyPostsNewerThan, undefined);
  assert.equal(calls[1].input.resultsLimit, 3);
  assert.equal(calls[1].input.onlyPostsNewerThan, '2026-01-02T00:00:01.000Z');
  assert.ok(!calls[0].url.includes('token'));
  assert.equal(state.apify.results, 2);
  assert.deepEqual((await readdir(inbox)).sort(), ['ig-x.json', 'ig-y.json']);
});

test('stops at the monthly cap and resets next month', async (t) => {
  const inbox = await setup(t);
  const state = { apify: { month: '2026-01', results: MONTHLY_CAP } };
  let calls = 0;
  const request = async () => (calls++, reply([])());
  await fetchInstagram({ creators, state, token: 't', inbox, now: new Date('2026-01-20'), request });
  assert.equal(calls, 0);
  await fetchInstagram({ creators, state, token: 't', inbox, now: new Date('2026-02-01'), request });
  assert.equal(calls, 1);
});

test('a bad token or an error result does not throw or save anything', async (t) => {
  const inbox = await setup(t);
  assert.equal(await fetchInstagram({ creators, state: {}, token: 't', inbox, request: reply({}, 401) }), 0);
  assert.equal(await fetchInstagram({ creators, state: {}, token: 't', inbox, request: reply([{ error: 'no_items' }]) }), 0);
  assert.deepEqual(await readdir(inbox), []);
});

test('reads the token file, or null when it is missing', async (t) => {
  const dir = await setup(t);
  await writeFile(join(dir, 'apify.env'), 'APIFY_TOKEN=abc123\n');
  assert.equal(await readToken(join(dir, 'apify.env')), 'abc123');
  assert.equal(await readToken(join(dir, 'nope.env')), null);
});

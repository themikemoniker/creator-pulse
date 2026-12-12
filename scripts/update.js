// One update run: fetch -> transcript -> summarize -> test -> commit -> push.
//   node scripts/update.js [--limit 15] [--dry-run] [--no-push]
import { execFile } from 'node:child_process';
import { rm, writeFile, readFile, mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { hash, parseBlog, parseYouTube, stripHtml } from '../src/lib/feeds.js';
import { fetchInstagram, readToken } from '../src/lib/instagram.js';
import { importMuse } from '../src/lib/muse.js';
import { batches, clip, cutoffFor, interleave, needsProfile } from '../src/lib/queue.js';
import { latest, listDir, loadSite, readJson, writeJson } from '../src/lib/store.js';
import { buildProfile, summarizeItems } from '../src/lib/summarize.js';
import { Blocked, transcript } from '../src/lib/youtube.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const stateDir = join(homedir(), '.local/state/creator-pulse');
const cacheDir = join(homedir(), '.cache/creator-pulse');
const inbox = join(homedir(), '.local/share/creator-pulse/inbox');
const exec = promisify(execFile);
const git = (...args) => exec('git', args, { cwd: root, timeout: 120_000 });

const { values: opt } = parseArgs({
  options: { limit: { type: 'string', default: '15' }, 'dry-run': { type: 'boolean' }, 'no-push': { type: 'boolean' } },
});
const apifyEnv = join(homedir(), '.config/creator-pulse/apify.env');
const museFile = process.env.PULSE_MUSE_FILE ?? join(homedir(), 'agents-broker/shared/instagram/ig-latest.json');
const BACKFILL = 5;
const MAX_PROFILES = 8;

async function lock() {
  const file = join(stateDir, 'lock');
  await mkdir(stateDir, { recursive: true });
  try {
    await writeFile(file, String(process.pid), { flag: 'wx' });
  } catch {
    const pid = Number(await readFile(file, 'utf8'));
    try {
      process.kill(pid, 0);
      throw new Error(`another run is active (pid ${pid})`);
    } catch (e) {
      if (e.code !== 'ESRCH') throw e;
      await writeFile(file, String(process.pid));
    }
  }
  return () => rm(file, { force: true });
}

async function get(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'creator-pulse' }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  return r.text();
}

async function entriesFor(creator) {
  const out = [];
  if (creator.youtube) out.push(...parseYouTube(await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${creator.youtube}`)));
  if (creator.feed) out.push(...parseBlog(await get(creator.feed), creator.feed));
  return out;
}

// Adds the text to summarize. Returns null to try again on a later run.
async function withContent(item, state, youtube) {
  if (item.kind === 'paste') return { ...item, content: clip(item.text), source: 'pasted text' };
  if (item.kind === 'instagram') return { ...item, content: clip(item.text || '(no caption)', 4000), source: item.via ?? 'caption' };
  if (item.video) {
    if (youtube.blocked) return null;
    try {
      const text = await transcript(item.video, join(cacheDir, 'transcripts'));
      if (text) return { ...item, content: clip(text), source: 'transcript' };
    } catch (e) {
      if (e instanceof Blocked) {
        youtube.blocked = true;
        console.warn(e.message);
        return null;
      }
      const tries = (state.attempts[item.id] = (state.attempts[item.id] ?? 0) + 1);
      console.warn(`transcript ${item.id} (try ${tries}): ${e.message}`);
      if (tries < 3) return null;
    }
    return { ...item, content: clip(item.text || '(no description)', 4000), source: 'description' };
  }
  let text = item.text;
  if (text.length < 600) {
    try {
      const page = await get(item.url);
      text = stripHtml(page.match(/<(article|main)\b[\s\S]*<\/\1>/i)?.[0] ?? page);
    } catch (e) {
      console.warn(`page ${item.url}: ${e.message}`);
    }
  }
  return { ...item, content: clip(text || item.title), source: 'article' };
}

async function main() {
  if (!opt['dry-run']) await git('pull', '--rebase', '--autostash', '-q').catch(async (e) => {
    console.warn(`git pull skipped: ${e.stderr?.trim().split('\n')[0] ?? e.message}`);
    await git('rebase', '--abort').catch(() => {});
  });

  const site = await loadSite(root);
  const stateFile = join(stateDir, 'state.json');
  const state = await readJson(stateFile, { cutoff: {}, attempts: {} });

  if (!opt['dry-run']) {
    const token = await readToken(apifyEnv);
    if (token) {
      console.log(`Instagram: ${await fetchInstagram({ creators: site.creators, state, token, inbox })} new post(s).`);
      await writeJson(stateFile, state);
    } else console.log(`Instagram skipped: no APIFY_TOKEN in ${apifyEnv}`);
  }

  if (!opt['dry-run']) {
    const have = new Set(Object.values(site.items).flat().map((i) => i.id));
    const n = await importMuse({ file: museFile, creators: site.creators, have, inbox });
    console.log(n === null ? `Muse Instagram file not found: ${museFile}` : `Muse Instagram: ${n} new reel(s).`);
  }

  const pastes = [];
  const posts = {}; // Instagram posts take turns with feed items; hand-pasted ones go first
  for (const f of (await listDir(inbox)).filter((f) => f.endsWith('.json'))) {
    const p = await readJson(join(inbox, f));
    if (!site.items[p.creator] || (state.attempts[p.id] ?? 0) >= 6) continue;
    const item = { ...p, file: join(inbox, f) };
    if (p.kind === 'instagram') (posts[p.creator] ??= []).push(item);
    else pastes.push(item);
  }

  const pending = [];
  for (const c of site.creators) {
    try {
      const entries = await entriesFor(c);
      const cutoff = (state.cutoff[c.id] ??= cutoffFor(entries, BACKFILL));
      const have = new Set(site.items[c.id].map((i) => i.id));
      pending.push(entries
        .filter((e) => e.published >= cutoff && !have.has(e.id) && (state.attempts[e.id] ?? 0) < 6)
        .map((e) => ({ ...e, creator: c.id })));
    } catch (e) {
      console.warn(`feed ${c.id}: ${e.message}`);
    }
  }
  const queue = [...pastes, ...interleave([...pending, ...Object.values(posts)])];
  const chosen = queue.slice(0, Number(opt.limit));
  console.log(`${queue.length} new item(s), taking ${chosen.length}.`);
  if (opt['dry-run']) return chosen.forEach((i) => console.log(`${i.creator}\t${i.kind}\t${i.title}`));

  let tokens = 0;
  let added = 0;
  let failure;
  const youtube = { blocked: false };
  const ready = [];
  for (const item of chosen) {
    const full = await withContent(item, state, youtube);
    if (full) ready.push(full);
  }
  await writeJson(stateFile, state);

  for (const batch of batches(ready)) {
    try {
      const r = await summarizeItems(batch, site.interests);
      tokens += r.tokens;
      for (const item of batch) {
        const s = r.results.get(item.id);
        if (!s) {
          state.attempts[item.id] = (state.attempts[item.id] ?? 0) + 1;
          continue;
        }
        const { id, creator, kind, title, url, published, source } = item;
        const list = site.items[creator].filter((i) => i.id !== id);
        list.push({ id, kind, title, url, published, source, ...s });
        site.items[creator] = list.sort((a, b) => b.published.localeCompare(a.published));
        await writeJson(join(root, 'data/items', `${creator}.json`), site.items[creator]);
        if (item.file) await rm(item.file);
        added++;
      }
      await writeJson(stateFile, state);
    } catch (e) {
      failure = e; // usually a plan limit or an expired login: stop and retry next run
      break;
    }
  }

  const waiting = (id) => queue.filter((i) => i.creator === id && !site.items[id].some((s) => s.id === i.id)).length;
  const stale = site.creators.filter((c) => needsProfile(site.profiles[c.id], site.items[c.id].length, waiting(c.id)));
  for (const c of failure ? [] : stale.slice(0, MAX_PROFILES)) {
    try {
      const r = await buildProfile(c.name, site.items[c.id]);
      tokens += r.tokens;
      site.profiles[c.id] = r.profile;
      await writeJson(join(root, 'data/creators', `${c.id}.json`), r.profile);
    } catch (e) {
      failure = e;
      break;
    }
  }

  // Rewrite latest.json only when its items change, so quiet runs make no commit.
  const latestFile = join(root, 'data/latest.json');
  const items = latest(site);
  const old = await readJson(latestFile, null);
  if (JSON.stringify(old?.items) !== JSON.stringify(items)) {
    await writeJson(latestFile, { generatedAt: new Date().toISOString(), windowHours: 48, items });
  }

  console.log(`Added ${added} item(s). Claude tokens this run: ${tokens}.`);
  await publish(added);
  if (failure) throw failure;
}

async function publish(added) {
  const { stdout } = await git('status', '--porcelain', '--', 'data');
  if (stdout.trim()) {
    await exec(process.execPath, ['--test'], { cwd: root, timeout: 120_000, maxBuffer: 1e7 }).catch((e) => {
      throw new Error(`tests failed, nothing committed:\n${e.stdout?.slice(-2000)}`);
    });
    await git('add', '--', 'data');
    await git('commit', '-q', '-m', added ? `data: add ${added} item(s)` : 'data: refresh', '--', 'data');
  }
  if (opt['no-push']) return;
  const ahead = await git('rev-list', '--count', '@{u}..HEAD').then((r) => Number(r.stdout), () => 0);
  if (ahead) {
    await git('push', '-q');
    console.log('Pushed.');
  }
}

const unlock = await lock();
try {
  await main();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await unlock();
}

// Transcripts via yt-dlp, cached outside the repo. They are never committed.
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { listDir } from './store.js';

const run = promisify(execFile);

export class Blocked extends Error {}

export const json3Text = (json) =>
  (json.events ?? []).flatMap((e) => e.segs ?? []).map((s) => s.utf8 ?? '').join('').replace(/\s+/g, ' ').trim();

// Returns '' when the video has no English captions. Throws when the fetch itself fails.
export async function transcript(video, cache) {
  await mkdir(cache, { recursive: true });
  const saved = join(cache, `${video}.txt`);
  try {
    return await readFile(saved, 'utf8');
  } catch {}
  const dir = join(cache, 'raw', video);
  let failure;
  try {
    await run('yt-dlp', ['--skip-download', '--write-subs', '--write-auto-subs', '--sub-langs', 'en-orig,en', '--sub-format', 'json3',
      '--js-runtimes', `node:${process.execPath}`, '--sleep-requests', '1', '-o', join(dir, '%(id)s'), '--', `https://www.youtube.com/watch?v=${video}`],
      { timeout: 120_000 });
  } catch (e) {
    failure = e;
  }
  const files = (await listDir(dir)).filter((f) => f.endsWith('.json3')).sort((a, b) => b.includes('orig') - a.includes('orig'));
  if (!files.length) {
    if (failure) {
      const message = String(failure.stderr || failure.message);
      if (/HTTP Error 429|confirm you.re not a bot/i.test(message)) throw new Blocked('YouTube is rate limiting this machine');
      throw new Error(message.trim().split('\n').pop().slice(0, 200));
    }
    return '';
  }
  const text = json3Text(JSON.parse(await readFile(join(dir, files[0]), 'utf8')));
  await writeFile(saved, text);
  return text;
}

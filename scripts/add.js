// Add a post by hand:  npm run add -- <creator-id> <url> [--title "..."]   then paste, then Ctrl-D.
// The pasted text stays on this machine; only its summary is published, on the next update run.
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { text } from 'node:stream/consumers';
import { parseArgs } from 'node:util';
import { hash } from '../src/lib/feeds.js';
import { readJson, writeJson } from '../src/lib/store.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { values, positionals } = parseArgs({ allowPositionals: true, options: { title: { type: 'string' }, date: { type: 'string' } } });
const [creator, url] = positionals;
const { creators } = await readJson(join(root, 'config/creators.json'));

if (!creators.some((c) => c.id === creator) || !/^https?:\/\//.test(url ?? '')) {
  console.error(`Usage: npm run add -- <creator-id> <url> [--title "..."] [--date 2026-01-31]\nCreator ids: ${creators.map((c) => c.id).join(', ')}`);
  process.exit(1);
}
if (process.stdin.isTTY) console.log('Paste the post, then press Ctrl-D on an empty line.');
const body = (await text(process.stdin)).trim();
if (!body) {
  console.error('Nothing pasted.');
  process.exit(1);
}
const id = `paste-${hash(url)}`;
await writeJson(join(homedir(), '.local/share/creator-pulse/inbox', `${id}.json`), {
  id,
  creator,
  kind: 'paste',
  url,
  title: values.title ?? body.split('\n')[0].slice(0, 90),
  published: new Date(values.date ?? Date.now()).toISOString(),
  text: body,
});
console.log('Saved. It appears after the next update run (or run: npm run update).');

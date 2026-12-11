import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBlog, parseYouTube } from '../src/lib/feeds.js';
import { json3Text } from '../src/lib/youtube.js';

test('reads a YouTube feed and spots Shorts', () => {
  const entry = (v, path) => `<entry><yt:videoId>${v}</yt:videoId><title>A &amp; B</title><link rel="alternate" href="https://www.youtube.com/${path}"/><published>2026-01-02T00:00:00+00:00</published><media:group><media:description>about</media:description></media:group></entry>`;
  const [long, short] = parseYouTube(`<feed>${entry('aaa', 'watch?v=aaa')}${entry('bbb', 'shorts/bbb')}</feed>`);
  assert.deepEqual([long.id, long.kind, long.title, long.text], ['yt-aaa', 'video', 'A & B', 'about']);
  assert.equal(short.kind, 'short');
});

test('reads Atom and RSS blogs', () => {
  const atom = '<feed><entry><title>One</title><link href="/one" rel="alternate"/><updated>2026-01-01T00:00:00Z</updated><summary type="html">&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;</summary></entry></feed>';
  const rss = '<rss><channel><item><title><![CDATA[Two]]></title><link>https://x.test/two</link><pubDate>Thu, 01 Jan 2026 00:00:00 GMT</pubDate><description><![CDATA[<b>Body</b>]]></description></item></channel></rss>';
  const [a] = parseBlog(atom, 'https://x.test/feed');
  assert.deepEqual([a.url, a.title, a.text], ['https://x.test/one', 'One', 'Hi & bye']);
  const [b] = parseBlog(rss, 'https://x.test/rss');
  assert.deepEqual([b.url, b.title, b.text], ['https://x.test/two', 'Two', 'Body']);
});

test('joins caption segments', () => {
  assert.equal(json3Text({ events: [{ segs: [{ utf8: 'hello' }, { utf8: '\n' }] }, {}, { segs: [{ utf8: 'world' }] }] }), 'hello world');
});

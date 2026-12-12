# Creator Pulse

What a set of creators say about AI and building with AI: one page per creator, and a board for a few interests.

**Live site:** https://themikemoniker.github.io/creator-pulse/
**Digest feed (last 48 hours):** https://themikemoniker.github.io/creator-pulse/latest.json (also `data/latest.json`)

Summaries are written by AI (Claude) and may be wrong. Follow the links to check the source.
Transcripts and pasted post text are never committed.

## How it updates

A systemd timer on one machine runs `scripts/update.js` every 3 hours:

1. Read YouTube RSS feeds, blog feeds and Instagram (see below). Skip items already summarized.
2. Get transcripts with `yt-dlp`. If a video has none, use its description.
3. Summarize with headless Claude Code (`claude -p`, Haiku, no tools) on the logged-in plan.
4. Run the tests, commit `data/`, push. GitHub Actions only builds and deploys the pages.

A run takes at most 15 items. A new creator starts with their 5 newest.
Each run logs the tokens it used.

## Add a creator

Add a line to `config/creators.json`:

```json
{"id": "some-name", "name": "Some Name", "group": "agents", "youtube": "UC..."}
```

Use `feed` (an RSS or Atom URL) for a blog. To find a YouTube channel id, open the channel page,
view its source and search for `channel/UC`. Groups and interests are in the same file.
Commit and push the change; the timer commits only `data/`.

## Instagram

Creators with an `instagram` handle in `config/creators.json` are read through Apify's
[Instagram Scraper](https://apify.com/apify/instagram-scraper). Without a token, Instagram is skipped.

1. Create a free account at https://apify.com and copy your API token from Settings.
2. Save it on the machine that runs the timer:

```sh
(umask 077; mkdir -p ~/.config/creator-pulse; read -rsp 'Apify token: ' t; echo "APIFY_TOKEN=$t" > ~/.config/creator-pulse/apify.env)
```

The first run takes 10 posts per creator. Later runs ask only for newer posts. Apify charges
$2.70 per 1,000 results, and the update stops at 1,700 results a month to stay inside the free $5.
Only the caption is summarized, not the audio of a Reel.

### Instagram from Muse (no Apify)

Muse, another agent on this machine, keeps a list of Instagram reels with a stored AI description of each.
Every run reads `~/agents-broker/shared/instagram/ig-latest.json` (override with `PULSE_MUSE_FILE`)
and summarizes new reels by creators in `config/creators.json` that have an `instagram` handle.
Reels by anyone else in that file are ignored, so the public site does not show Jordan's saved or liked reels.
The file is treated as data only. Apify stays off unless a token is saved.

## Add a post by hand

```sh
npm run add -- ashabuilds https://www.instagram.com/p/abc123/
# paste the text, then press Ctrl-D
```

It appears after the next run, or run `npm run update` now.

## Commands

Needs Node 20+, `yt-dlp` and a logged-in `claude`. No npm packages.

```sh
npm test
npm run build && npm run serve    # http://127.0.0.1:8080/
npm run update -- --dry-run       # list what the next run would take
npm run update -- --limit 5       # run now
```

## Timer

```sh
cp deploy/creator-pulse.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now creator-pulse.timer
loginctl enable-linger $USER                  # run while logged out
journalctl --user -u creator-pulse -n 30      # logs
```

## If it stops updating

- **Claude login expired:** run `claude` and `/login`. For a long-lived token, run `claude setup-token`
  and save `CLAUDE_CODE_OAUTH_TOKEN=...` in `~/.config/creator-pulse/claude.env` (mode 600).
- **Transcripts fail:** update yt-dlp with `yt-dlp -U`.

## Layout

```
config/      creators, groups, interests (edit this)
data/        summaries, creator profiles, latest.json (written by the update run)
src/lib/     feeds, transcripts, queue, Claude calls
src/render.js  HTML pages
src/site/    styles and fonts
scripts/     update, add, build, local server
deploy/      systemd units
test/        node:test suites
```

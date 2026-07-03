# Berlin, in English

A personal, static news site that aggregates Berlin coverage from five German
newsrooms and machine-translates the headlines and summaries into English. It
is rebuilt on a schedule by GitHub Actions and published to GitHub Pages.

## Sources

| Source | Feed |
| --- | --- |
| rbb24 | native RSS |
| Tagesspiegel (Berlin) | native RSS |
| Berliner Morgenpost (Berlin) | native RSS |
| B.Z. Berlin | via Google News (own feed is blocked) |
| Westdeutsche Zeitung | via Google News (native Berlin feed is empty) |

Each story links back to the original article. Nothing is republished in full;
this is a headline + summary aggregator for personal use.

## How it works

GitHub Pages only serves static files, so there is no server. Instead:

1. A GitHub Actions job (`.github/workflows/build.yml`) runs on a schedule.
2. `npm run build` (`src/build.ts`) fetches all five feeds, de-duplicates
   stories, translates German → English via the Claude API (Haiku), and renders
   `dist/index.html`.
3. The `dist/` folder is uploaded and deployed to GitHub Pages.

Translations are cached in `cache/translations.json` (persisted between runs via
`actions/cache`), so each unique string is only ever translated once. Spend is
fenced in on several layers (see below), so a busy news day or a misbehaving feed
cannot run up the bill.

## Cost & spend safety

Translation is the only thing that costs money, and it is fenced in on five layers:

1. **Account ceiling (the real backstop).** The API key lives in a dedicated
   Anthropic workspace with a monthly spend limit. Nothing below it can exceed
   that cap: not a bug, not abuse, not a runaway loop.
2. **No live endpoint.** The site is fully static. The API is only ever called
   during the CI build (cron, manual, or push); there is no server a visitor or
   attacker can hit to trigger spend.
3. **Persistent cache.** Each unique headline or summary is translated once, ever.
   Re-runs cost nothing for text already seen.
4. **Per-run cap.** A single build translates at most ~40k new characters
   (`MAX_CHARS_PER_RUN` in `src/translate.ts`); anything beyond is deferred to a
   later run, so one bad feed cannot blow up a build.
5. **Bounded inputs and retries.** Over-long strings are skipped, output tokens
   are capped per request, and a failed call retries at most once before falling
   back to German. No retry storms.

Each build logs its token usage and an estimated cost so spend stays observable.

## One-time setup

1. **Anthropic API key.** Create a key at <https://console.anthropic.com>. Put it
   in a dedicated **workspace** and set a monthly **spend limit** on that
   workspace (e.g. $5); this is the hard ceiling no bug or abuse can exceed. Use a
   workspace-scoped key so a leak only affects the capped workspace and can be
   rotated.
2. **Create the repo** on GitHub and push this project to the `main` branch.
3. **Add the secret.** Repo → Settings → Secrets and variables → Actions → New
   repository secret. Name it `ANTHROPIC_API_KEY`, paste the key.
4. **Enable Pages.** Repo → Settings → Pages → Build and deployment → Source →
   **GitHub Actions**.
5. Push (or run the workflow manually from the Actions tab). The site publishes
   to `https://<your-user>.github.io/<repo-name>/`.

## Run it locally

```bash
npm install
ANTHROPIC_API_KEY=your-key-here npm run build   # or omit the key to keep German text
open dist/index.html
```

Without an `ANTHROPIC_API_KEY` the build still runs and produces a page;
untranslated summaries are marked with a small `DE` badge.

## Configuration

- **Sources, colors, feed URLs:** `src/sources.ts`
- **Items kept per source:** `MAX_ITEMS_PER_SOURCE` in `src/sources.ts` (default 12)
- **Refresh schedule:** the `cron` line in `.github/workflows/build.yml`
- **Design:** `assets/styles.css`

## Project layout

```
src/
  build.ts        orchestrator: fetch → dedupe → translate → render
  sources.ts      feed definitions
  fetchFeeds.ts   fetch + parse RSS, normalize, cap per source
  dedupe.ts       drop cross-source duplicate stories
  translate.ts    Claude client, cache, spend caps
  render.ts       HTML generation
  strip.ts        clean/truncate RSS text
  types.ts        shared types
assets/styles.css design (editorial, Works in Progress inspired)
cache/            translation cache (persisted across CI runs)
```

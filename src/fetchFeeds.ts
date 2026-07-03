import { createHash } from "node:crypto";
import Parser from "rss-parser";

import { cleanSummary, cleanTitle } from "./strip.js";
import { MAX_ITEMS_PER_SOURCE, SOURCES } from "./sources.js";
import type { Article, Source } from "./types.js";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) berlin-news-aggregator/1.0";
const FETCH_TIMEOUT_MS = 20_000;

const parser = new Parser();

function idFromLink(link: string): string {
  return createHash("sha1").update(link).digest("hex").slice(0, 12);
}

function parseDate(...candidates: (string | undefined)[]): number | null {
  for (const value of candidates) {
    if (!value) {
      continue;
    }

    const ms = Date.parse(value);

    if (Number.isFinite(ms)) {
      return ms;
    }
  }

  return null;
}

// Google News wraps titles as "Real headline - Publisher name". Drop the
// trailing publisher segment so the card shows a clean headline.
function stripPublisherSuffix(title: string, publisher: string | undefined): string {
  if (publisher && title.endsWith(` - ${publisher}`)) {
    return title.slice(0, -(publisher.length + 3)).trim();
  }

  const lastDash = title.lastIndexOf(" - ");

  if (lastDash > 0 && title.length - lastDash <= 40) {
    return title.slice(0, lastDash).trim();
  }

  return title;
}

async function fetchText(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/xml, text/xml, */*" },
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }

    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSource(source: Source): Promise<Article[]> {
  const xml = await fetchText(source.feedUrl);
  const feed = await parser.parseString(xml);

  const articles: Article[] = [];

  for (const item of feed.items) {
    const link = (item.link ?? "").trim();
    const rawTitle = cleanTitle(item.title);

    if (!link || !rawTitle) {
      continue;
    }

    const publisher = (item as { source?: string | { $?: unknown } }).source;
    const publisherName = typeof publisher === "string" ? publisher : source.name;
    const title = source.viaGoogleNews
      ? stripPublisherSuffix(rawTitle, publisherName)
      : rawTitle;

    // Google News descriptions are noisy link markup; skip the summary there.
    const summary = source.viaGoogleNews
      ? ""
      : cleanSummary(item.contentSnippet ?? item.content ?? item.summary);

    articles.push({
      id: idFromLink(link),
      sourceId: source.id,
      sourceName: source.name,
      sourceColor: source.color,
      title,
      summary,
      link,
      publishedAt: parseDate(item.isoDate, item.pubDate),
    });
  }

  articles.sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0));

  return articles.slice(0, MAX_ITEMS_PER_SOURCE);
}

/**
 * Fetch every source in parallel. A failing feed logs a warning and yields no
 * articles rather than failing the whole build.
 */
export async function fetchFeeds(): Promise<Article[]> {
  const results = await Promise.allSettled(SOURCES.map(fetchSource));

  const all: Article[] = [];

  results.forEach((result, index) => {
    const source = SOURCES[index]!;

    if (result.status === "fulfilled") {
      console.log(`  ${source.name}: ${result.value.length} items`);
      all.push(...result.value);
    } else {
      console.warn(`  ${source.name}: FAILED (${String(result.reason)})`);
    }
  });

  return all;
}

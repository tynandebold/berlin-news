import { SOURCES } from "./sources.js";
import type { Article } from "./types.js";

// Preference order for keeping a duplicate: native feeds win over the
// Google News mirror, so lower index = higher priority.
const SOURCE_PRIORITY = new Map(SOURCES.map((s, i) => [s.id, i]));

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{Letter}\p{Number}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function priority(article: Article): number {
  return SOURCE_PRIORITY.get(article.sourceId) ?? Number.MAX_SAFE_INTEGER;
}

/**
 * Collapse duplicates across sources. Two articles are the same story when
 * they share a link or a normalized title. The higher-priority source's copy
 * is kept.
 */
export function dedupe(articles: Article[]): Article[] {
  const byKey = new Map<string, Article>();

  const consider = (key: string, article: Article): void => {
    const existing = byKey.get(key);

    if (!existing || priority(article) < priority(existing)) {
      byKey.set(key, article);
    }
  };

  // First pass keys on link; second on normalized title. We resolve titles
  // against whatever survived the link pass to avoid dropping distinct stories.
  const linkWinners = new Map<string, Article>();

  for (const article of articles) {
    const existing = linkWinners.get(article.link);

    if (!existing || priority(article) < priority(existing)) {
      linkWinners.set(article.link, article);
    }
  }

  for (const article of linkWinners.values()) {
    consider(`t:${normalizeTitle(article.title)}`, article);
  }

  return [...byKey.values()];
}

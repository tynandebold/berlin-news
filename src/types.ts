// Shared types for the Berlin news build pipeline.

export interface Source {
  /** Stable identifier, used in cache keys and CSS classes. */
  id: string;
  /** Human-readable name shown as the kicker on each card. */
  name: string;
  /** Feed URL to fetch. */
  feedUrl: string;
  /** Accent color (hex) used for this source's kicker and chip. */
  color: string;
  /**
   * Google News feeds wrap the source; when true we unwrap the real
   * publisher link and strip the trailing " - Publisher" from titles.
   */
  viaGoogleNews?: boolean;
}

export interface Article {
  /** Deterministic id derived from the canonical link. */
  id: string;
  sourceId: string;
  sourceName: string;
  sourceColor: string;
  /** Original German title. */
  title: string;
  /** Original German summary (cleaned + truncated), possibly empty. */
  summary: string;
  /** Canonical article URL on the publisher's site. */
  link: string;
  /** Publish time in epoch ms, or null when the feed omits it. */
  publishedAt: number | null;
  /** English title, filled in by the translate step. */
  titleEn?: string;
  /** English summary, filled in by the translate step (empty if none). */
  summaryEn?: string;
  /** True when the summary could not be translated (quota guard). */
  summaryUntranslated?: boolean;
  /** One topic label from the fixed taxonomy, filled in by the translate step. */
  category?: string;
}

/** DE -> EN translation cache, keyed by the exact source string. */
export type TranslationCache = Record<string, string>;

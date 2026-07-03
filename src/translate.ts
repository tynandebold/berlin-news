import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import type { Article, TranslationCache } from "./types.js";

const CACHE_PATH = resolve(process.cwd(), "cache/translations.json");
const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";
const MODEL = "claude-haiku-4-5-20251001";

// --- Spend safety rails ---------------------------------------------------
// The hard ceiling is a monthly spend limit on the Anthropic workspace (see
// README). These are the in-code backstops so a busy day, a misbehaving feed,
// or a lost cache can never balloon a single build.
const BATCH_SIZE = 15; // strings per API request
const MAX_CHARS_PER_RUN = 40_000; // never translate more new text than this per build
const MAX_STRING_CHARS = 400; // skip pathologically long strings (real ones are < ~250)
const MAX_OUTPUT_TOKENS = 2_048; // cap tokens generated per request
const MAX_RETRIES = 1; // bounded; no retry storms

// Approximate Claude Haiku 4.5 rates (USD per million tokens), used only for the
// logged cost estimate. Update if pricing changes.
const INPUT_RATE = 1.0;
const OUTPUT_RATE = 5.0;

type Kind = "headlines" | "summaries";

async function loadCache(): Promise<TranslationCache> {
  try {
    const raw = await readFile(CACHE_PATH, "utf8");

    return JSON.parse(raw) as TranslationCache;
  } catch {
    return {};
  }
}

async function saveCache(cache: TranslationCache): Promise<void> {
  await mkdir(dirname(CACHE_PATH), { recursive: true });
  await writeFile(CACHE_PATH, `${JSON.stringify(cache, null, 2)}\n`, "utf8");
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];

  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }

  return out;
}

/** Parse a model reply into exactly `expectedLen` strings, or null on any mismatch. */
function safeParseStringArray(raw: string, expectedLen: number): string[] | null {
  try {
    const value = JSON.parse(raw);

    if (!Array.isArray(value) || value.length !== expectedLen) {
      return null;
    }

    if (!value.every((v) => typeof v === "string")) {
      return null;
    }

    return value;
  } catch {
    return null;
  }
}

function systemPrompt(kind: Kind): string {
  const noun = kind === "headlines" ? "headline" : "article summary";

  return (
    `You are a professional German-to-English news translator for a Berlin news site. ` +
    `Translate each German ${noun} into natural, idiomatic English, the way an ` +
    `English-language Berlin outlet would write it. Preserve meaning, names, and places. ` +
    `Do not add notes, quotes, or commentary. Return ONLY a JSON array of strings: one ` +
    `translation per input, in the same order, with the same length.`
  );
}

function createClient(apiKey: string) {
  const headers = {
    "x-api-key": apiKey,
    "anthropic-version": API_VERSION,
    "content-type": "application/json",
  };

  let inputTokens = 0;
  let outputTokens = 0;

  /** Translate one batch. Returns null (never throws) so a failure just leaves that batch in German. */
  async function translateBatch(texts: string[], kind: Kind): Promise<string[] | null> {
    const body = JSON.stringify({
      model: MODEL,
      max_tokens: MAX_OUTPUT_TOKENS,
      system: systemPrompt(kind),
      messages: [
        { role: "user", content: JSON.stringify(texts) },
        { role: "assistant", content: "[" }, // prefill forces a bare JSON array (no prose, no fences)
      ],
    });

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const res = await fetch(API_URL, { method: "POST", headers, body });

        if (res.status === 429 || res.status >= 500) {
          if (attempt < MAX_RETRIES) {
            await sleep(1_000);
            continue;
          }

          console.warn(`  Claude ${res.status} — leaving this batch in German.`);

          return null;
        }

        if (!res.ok) {
          console.warn(`  Claude error ${res.status} — leaving this batch in German.`);

          return null;
        }

        const data = (await res.json()) as {
          content: { text?: string }[];
          stop_reason: string;
          usage?: { input_tokens: number; output_tokens: number };
        };

        inputTokens += data.usage?.input_tokens ?? 0;
        outputTokens += data.usage?.output_tokens ?? 0;

        if (data.stop_reason === "max_tokens") {
          console.warn("  Claude hit max_tokens — skipping batch to avoid partial output.");

          return null;
        }

        const raw = `[${data.content.map((b) => b.text ?? "").join("")}`;

        const parsed = safeParseStringArray(raw, texts.length);

        if (!parsed) {
          console.warn("  Claude returned unexpected format — leaving this batch in German.");

          return null;
        }

        return parsed;
      } catch (err) {
        if (attempt < MAX_RETRIES) {
          await sleep(1_000);
          continue;
        }

        console.warn(`  Claude request failed (${String(err)}) — leaving this batch in German.`);

        return null;
      }
    }

    return null;
  }

  function usage(): { inputTokens: number; outputTokens: number } {
    return { inputTokens, outputTokens };
  }

  return { translateBatch, usage };
}

/**
 * Enforce the per-run character ceiling, prioritizing headlines over summaries.
 * Anything over budget is deferred to a later run rather than translated now.
 */
function applyRunBudget(
  titles: string[],
  summaries: string[],
): { titles: string[]; summaries: string[]; budgetedChars: number; dropped: number } {
  const outTitles: string[] = [];
  const outSummaries: string[] = [];
  let used = 0;
  let dropped = 0;

  for (const t of titles) {
    if (used + t.length <= MAX_CHARS_PER_RUN) {
      outTitles.push(t);
      used += t.length;
    } else {
      dropped++;
    }
  }

  for (const s of summaries) {
    if (used + s.length <= MAX_CHARS_PER_RUN) {
      outSummaries.push(s);
      used += s.length;
    } else {
      dropped++;
    }
  }

  return { titles: outTitles, summaries: outSummaries, budgetedChars: used, dropped };
}

/**
 * Translate every article's title and summary German -> English in place.
 *
 * - Uses a persistent on-disk cache so each unique string is translated once, ever.
 * - Spend is bounded by a per-run character cap, per-string length skip, capped
 *   output tokens, and at most one retry per batch. A failed batch falls back to
 *   German rather than failing the build or retrying endlessly.
 * - When no API key is present, leaves text in German (marked) so local builds work.
 */
export async function translateArticles(articles: Article[]): Promise<void> {
  const cache = await loadCache();
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();

  const applyFromCache = (): void => {
    for (const article of articles) {
      article.titleEn = cache[article.title] ?? article.title;

      if (!article.summary) {
        article.summaryEn = "";
        continue;
      }

      const cached = cache[article.summary];

      if (cached !== undefined) {
        article.summaryEn = cached;
      } else {
        article.summaryEn = article.summary;
        article.summaryUntranslated = true;
      }
    }
  };

  if (!apiKey) {
    console.warn("  ANTHROPIC_API_KEY not set — leaving text in German.");
    applyFromCache();

    return;
  }

  // Collect uncached, sanely-sized strings (deduped). Over-long strings are
  // skipped entirely, so they stay in German and never reach the API.
  const titleList: string[] = [];
  const summaryList: string[] = [];
  const seenTitles = new Set<string>();
  const seenSummaries = new Set<string>();

  for (const article of articles) {
    const t = article.title;

    if (t && t.length <= MAX_STRING_CHARS && !(t in cache) && !seenTitles.has(t)) {
      seenTitles.add(t);
      titleList.push(t);
    }

    const s = article.summary;

    if (s && s.length <= MAX_STRING_CHARS && !(s in cache) && !seenSummaries.has(s)) {
      seenSummaries.add(s);
      summaryList.push(s);
    }
  }

  const { titles, summaries, budgetedChars, dropped } = applyRunBudget(titleList, summaryList);

  if (dropped > 0) {
    console.warn(
      `  Per-run cap (${MAX_CHARS_PER_RUN.toLocaleString()} chars) reached — deferring ${dropped} string(s) to a later run.`,
    );
  }

  if (titles.length === 0 && summaries.length === 0) {
    console.log("  Nothing new to translate (all cached).");
    applyFromCache();

    return;
  }

  console.log(
    `  Translating ${titles.length} headline(s) + ${summaries.length} summary(ies) (${budgetedChars.toLocaleString()} chars) via ${MODEL}.`,
  );

  const client = createClient(apiKey);

  for (const batch of chunk(titles, BATCH_SIZE)) {
    const out = await client.translateBatch(batch, "headlines");

    if (out) {
      batch.forEach((src, i) => {
        cache[src] = out[i] ?? src;
      });
    }
  }

  for (const batch of chunk(summaries, BATCH_SIZE)) {
    const out = await client.translateBatch(batch, "summaries");

    if (out) {
      batch.forEach((src, i) => {
        cache[src] = out[i] ?? src;
      });
    }
  }

  const { inputTokens, outputTokens } = client.usage();
  const estCost = (inputTokens / 1e6) * INPUT_RATE + (outputTokens / 1e6) * OUTPUT_RATE;

  console.log(
    `  Claude usage: ${inputTokens.toLocaleString()} in / ${outputTokens.toLocaleString()} out tokens (~$${estCost.toFixed(4)}).`,
  );

  await saveCache(cache);
  applyFromCache();
}

// Helpers for cleaning RSS text into plain, bounded strings.

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  auml: "ä",
  ouml: "ö",
  uuml: "ü",
  Auml: "Ä",
  Ouml: "Ö",
  Uuml: "Ü",
  szlig: "ß",
  euro: "€",
};

function decodeEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const code = Number.parseInt(body.slice(2), 16);

      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }

    if (body.startsWith("#")) {
      const code = Number.parseInt(body.slice(1), 10);

      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }

    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, body)
      ? NAMED_ENTITIES[body]!
      : match;
  });
}

/**
 * Strip HTML tags and entities from an RSS summary, collapse whitespace, and
 * truncate to a sentence-ish boundary under `maxLen` characters.
 */
export function cleanSummary(raw: string | undefined | null, maxLen = 220): string {
  if (!raw) {
    return "";
  }

  const withoutTags = raw.replace(/<[^>]*>/g, " ");
  const decoded = decodeEntities(withoutTags);
  const collapsed = decoded.replace(/\s+/g, " ").trim();

  if (collapsed.length <= maxLen) {
    return collapsed;
  }

  const slice = collapsed.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > maxLen * 0.6 ? slice.slice(0, lastSpace) : slice;

  return `${cut.replace(/[.,;:\s]+$/, "")}…`;
}

/** Decode entities and collapse whitespace in a title (no truncation). */
export function cleanTitle(raw: string | undefined | null): string {
  if (!raw) {
    return "";
  }

  return decodeEntities(raw.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

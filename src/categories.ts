// Fixed topic taxonomy used for story classification and filtering. The order
// here defines the order of the filter chips. Keeping the set small and fixed
// means the classifier can only ever return a known label.

export const CATEGORIES = [
  "Politics",
  "City",
  "Business",
  "Culture",
  "Sports",
  "Crime",
  "Other",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const DEFAULT_CATEGORY: Category = "Other";

const CATEGORY_SET = new Set<string>(CATEGORIES);

/** Coerce a model-supplied label to a known category, falling back to "Other". */
export function normalizeCategory(raw: string | undefined): Category {
  if (raw && CATEGORY_SET.has(raw)) {
    return raw as Category;
  }

  return DEFAULT_CATEGORY;
}

/** One-line guidance handed to the classifier so labels stay consistent. */
export const CATEGORY_GUIDE =
  "Politics = government, elections, parties, policy, protests. " +
  "City = local Berlin life, transport, housing, infrastructure, environment, health, education. " +
  "Business = economy, companies, jobs, money. " +
  "Culture = arts, music, film, food, events, lifestyle. " +
  "Sports = sports. " +
  "Crime = crime, police, courts, accidents, fires. " +
  "Other = anything that fits none of the above.";

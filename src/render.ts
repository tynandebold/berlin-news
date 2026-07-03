import { SOURCES } from "./sources.js";
import type { Article } from "./types.js";

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const berlinDateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function formatTimestamp(ms: number): string {
  return berlinDateTime.format(new Date(ms));
}

function relativeTime(ms: number | null, now: number): string {
  if (ms === null) {
    return "";
  }

  const diffMin = Math.round((now - ms) / 60_000);

  if (diffMin < 1) {
    return "just now";
  }

  if (diffMin < 60) {
    return `${diffMin}m ago`;
  }

  const diffHr = Math.round(diffMin / 60);

  if (diffHr < 24) {
    return `${diffHr}h ago`;
  }

  const diffDay = Math.round(diffHr / 24);

  return `${diffDay}d ago`;
}

function renderCard(article: Article, now: number): string {
  const title = escapeHtml(article.titleEn ?? article.title);
  const rawSummary = article.summaryEn ?? article.summary;
  const summary = rawSummary ? escapeHtml(rawSummary) : "";
  const deMark = article.summaryUntranslated ? '<span class="de-mark">DE</span>' : "";
  const rel = relativeTime(article.publishedAt, now);
  const abs = article.publishedAt !== null ? formatTimestamp(article.publishedAt) : "";

  const summaryHtml = summary ? `<p class="card-summary">${summary}${deMark}</p>` : "";
  const timeHtml =
    article.publishedAt !== null
      ? `<time class="card-time" datetime="${new Date(article.publishedAt).toISOString()}">${escapeHtml(abs)}${rel ? ` &middot; ${rel}` : ""}</time>`
      : "";

  return `      <article class="card" style="--accent:${article.sourceColor}">
        <span class="card-kicker">${escapeHtml(article.sourceName)}</span>
        <h2 class="card-title"><a href="${escapeHtml(article.link)}" target="_blank" rel="noopener noreferrer">${title}</a></h2>
        ${summaryHtml}
        ${timeHtml}
      </article>`;
}

function renderLegend(): string {
  const items = SOURCES.map(
    (s) =>
      `<li class="legend-item"><span class="legend-dot" style="background:${s.color}"></span>${escapeHtml(s.name)}</li>`,
  ).join("\n        ");

  return `      <ul class="legend">
        ${items}
      </ul>`;
}

/** Build the full index.html document from the finished article list. */
export function renderPage(articles: Article[], now: number): string {
  const sorted = [...articles].sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
  const cards = sorted.map((a) => renderCard(a, now)).join("\n");
  const updated = formatTimestamp(now);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Berlin, in English</title>
  <meta name="description" content="Berlin news from five German sources, translated into English." />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
  <header class="masthead">
    <p class="masthead-kicker">Daily dispatch &middot; five newsrooms</p>
    <h1 class="masthead-title">Berlin</h1>
    <p class="masthead-sub">The city's news, translated into English</p>
    <p class="masthead-updated">Updated ${escapeHtml(updated)} Berlin time &middot; ${sorted.length} stories</p>
${renderLegend()}
  </header>

  <main class="feed">
${cards}
  </main>

  <footer class="site-footer">
    <p>Headlines and summaries are aggregated from public RSS feeds and machine-translated with Claude. Every story links to its original publisher. A non-commercial personal project.</p>
    <p class="footer-sources">Sources: ${SOURCES.map((s) => escapeHtml(s.name)).join(" &middot; ")}</p>
  </footer>
</body>
</html>
`;
}

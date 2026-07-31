import { CATEGORIES } from "./categories.js";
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
    return `${diffMin}min ago`;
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
  const category = escapeHtml(article.category ?? "Other");
  const rel = relativeTime(article.publishedAt, now);
  const abs = article.publishedAt !== null ? formatTimestamp(article.publishedAt) : "";

  const summaryHtml = summary ? `<p class="card-summary">${summary}${deMark}</p>` : "";
  const timeHtml =
    article.publishedAt !== null
      ? `<time class="card-time" datetime="${new Date(article.publishedAt).toISOString()}">${escapeHtml(abs)}${rel ? ` &middot; <span class="card-rel">${rel}</span>` : ""}</time>`
      : "";

  return `      <article class="card" data-category="${category}" style="--accent:${article.sourceColor}">
        <div class="card-head"><span class="card-kicker">${escapeHtml(article.sourceName)}</span> • <span class="card-cat">${category}</span></div>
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

/** Sticky topic filter bar. Only rendered when at least two topics are present. */
function renderFilterBar(articles: Article[]): string {
  const counts = new Map<string, number>();

  for (const article of articles) {
    const c = article.category ?? "Other";

    counts.set(c, (counts.get(c) ?? 0) + 1);
  }

  const present = CATEGORIES.filter((c) => (counts.get(c) ?? 0) > 0);

  if (present.length < 2) {
    return "";
  }

  const chips = [
    `<button class="filter-chip is-active" data-filter="all" type="button" aria-pressed="true">All <span class="filter-count">${articles.length}</span></button>`,
    ...present.map(
      (c) =>
        `<button class="filter-chip" data-filter="${c}" type="button" aria-pressed="false">${c} <span class="filter-count">${counts.get(c)}</span></button>`,
    ),
  ].join("\n      ");

  return `  <nav class="filter-bar" aria-label="Filter stories by topic">
    <div class="filter-inner">
      ${chips}
    </div>
  </nav>`;
}

// Client-side filtering. Progressive enhancement: with no JS every card shows.
const FILTER_SCRIPT = `
    (function () {
      var bar = document.querySelector('.filter-bar');
      if (!bar) return;
      var cards = Array.prototype.slice.call(document.querySelectorAll('.card'));
      bar.addEventListener('click', function (e) {
        var btn = e.target.closest('.filter-chip');
        if (!btn) return;
        var filter = btn.getAttribute('data-filter');
        bar.querySelectorAll('.filter-chip').forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        cards.forEach(function (card) {
          card.hidden = !(filter === 'all' || card.getAttribute('data-category') === filter);
        });
      });
    })();`;

// Recompute "X ago" from each <time> datetime in the browser, so relative times
// stay correct however old the static build is. Refreshes every minute.
const TIME_SCRIPT = `
    (function () {
      function rel(iso) {
        var t = new Date(iso).getTime();
        if (isNaN(t)) return null;
        var min = Math.round((Date.now() - t) / 60000);
        if (min < 1) return 'just now';
        if (min < 60) return min + 'min ago';
        var hr = Math.round(min / 60);
        if (hr < 24) return hr + 'h ago';
        return Math.round(hr / 24) + 'd ago';
      }
      function tick() {
        document.querySelectorAll('time.card-time[datetime]').forEach(function (el) {
          var span = el.querySelector('.card-rel');
          if (!span) return;
          var r = rel(el.getAttribute('datetime'));
          if (r) span.textContent = r;
        });
      }
      tick();
      setInterval(tick, 60000);
    })();`;

// Register the worker that backs offline reading (assets/sw.js). The guard also
// covers opening dist/index.html over file://, where registration is unavailable.
const SW_SCRIPT = `
    (function () {
      if (!('serviceWorker' in navigator)) return;
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () {});
      });
    })();`;

/** Build the full index.html document from the finished article list. */
export function renderPage(articles: Article[], now: number, styleVersion = ""): string {
  const sorted = [...articles].sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
  const cards = sorted.map((a) => renderCard(a, now)).join("\n");
  const filterBar = renderFilterBar(sorted);
  const updated = formatTimestamp(now);
  const styleHref = styleVersion ? `./styles.css?v=${styleVersion}` : "./styles.css";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Berlin, in English</title>
  <meta name="description" content="Berlin news from five German sources, translated into English." />
  <link rel="icon" type="image/x-icon" href="./favicon.ico" />
  <link rel="apple-touch-icon" href="./icon-180.png" />
  <link rel="manifest" href="./manifest.json" />
  <meta name="theme-color" content="#f7f4ec" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  <meta name="apple-mobile-web-app-title" content="Berlin" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="${styleHref}" />
</head>
<body>
  <header class="masthead">
    <p class="masthead-kicker">Daily dispatch &middot; five newsrooms</p>
    <h1 class="masthead-title">Berlin</h1>
    <p class="masthead-sub">The city's news, translated into English</p>
    <p class="masthead-updated">Updated ${escapeHtml(updated)} Berlin time &middot; ${sorted.length} stories</p>
${renderLegend()}
  </header>

${filterBar}

  <main class="feed">
${cards}
  </main>

  <footer class="site-footer">
    <p>Headlines and summaries are aggregated from public RSS feeds and machine-translated with Claude. Every story links to its original publisher. A non-commercial personal project.</p>
    <p class="footer-sources">Sources: ${SOURCES.map((s) => escapeHtml(s.name)).join(" &middot; ")}</p>
  </footer>
  <script>${FILTER_SCRIPT}${TIME_SCRIPT}${SW_SCRIPT}
  </script>
</body>
</html>
`;
}

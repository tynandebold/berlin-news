import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { dedupe } from "./dedupe.js";
import { fetchFeeds } from "./fetchFeeds.js";
import { renderPage } from "./render.js";
import { translateArticles } from "./translate.js";

const ASSETS_DIR = resolve(process.cwd(), "assets");
const DIST_DIR = resolve(process.cwd(), "dist");

/** Copied verbatim from assets/ into dist/. sw.js is versioned, so it is not here. */
const STATIC_ASSETS = [
  "styles.css",
  "favicon.ico",
  "manifest.json",
  "icon-180.png",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
];

function shortHash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("")).digest("hex").slice(0, 8);
}

async function main(): Promise<void> {
  const now = Date.now();

  console.log("Fetching feeds…");
  const fetched = await fetchFeeds();

  const articles = dedupe(fetched);

  console.log(`Collected ${fetched.length} items, ${articles.length} after dedupe.`);

  if (articles.length === 0) {
    throw new Error("No articles fetched from any source — refusing to publish an empty page.");
  }

  console.log("Translating…");
  await translateArticles(articles);

  console.log("Rendering…");
  const stylesCss = await readFile(resolve(ASSETS_DIR, "styles.css"), "utf8");
  const manifestJson = await readFile(resolve(ASSETS_DIR, "manifest.json"), "utf8");
  const swSource = await readFile(resolve(ASSETS_DIR, "sw.js"), "utf8");

  const styleVersion = shortHash(stylesCss);
  // Hash the placeholder source rather than the substituted output, so the version
  // only moves when the offline shell itself changes, not on every rebuild.
  const shellVersion = shortHash(swSource, stylesCss, manifestJson);

  const html = renderPage(articles, now, styleVersion);

  await mkdir(DIST_DIR, { recursive: true });

  await Promise.all([
    writeFile(resolve(DIST_DIR, "index.html"), html, "utf8"),
    writeFile(
      resolve(DIST_DIR, "sw.js"),
      swSource.replaceAll("__SHELL_VERSION__", shellVersion),
      "utf8",
    ),
    ...STATIC_ASSETS.map((name) => copyFile(resolve(ASSETS_DIR, name), resolve(DIST_DIR, name))),
  ]);

  console.log(
    `Done. Wrote dist/index.html (${articles.length} stories), offline shell ${shellVersion}.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

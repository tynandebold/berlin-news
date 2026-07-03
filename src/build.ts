import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { dedupe } from "./dedupe.js";
import { fetchFeeds } from "./fetchFeeds.js";
import { renderPage } from "./render.js";
import { translateArticles } from "./translate.js";

const DIST_DIR = resolve(process.cwd(), "dist");
const STYLES_SRC = resolve(process.cwd(), "assets/styles.css");
const FAVICON_SRC = resolve(process.cwd(), "assets/favicon.ico");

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
  const stylesCss = await readFile(STYLES_SRC, "utf8");
  const styleVersion = createHash("sha256").update(stylesCss).digest("hex").slice(0, 8);

  const html = renderPage(articles, now, styleVersion);

  await mkdir(DIST_DIR, { recursive: true });
  await writeFile(resolve(DIST_DIR, "index.html"), html, "utf8");
  await copyFile(STYLES_SRC, resolve(DIST_DIR, "styles.css"));
  await copyFile(FAVICON_SRC, resolve(DIST_DIR, "favicon.ico"));

  console.log(`Done — wrote dist/index.html (${articles.length} stories).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

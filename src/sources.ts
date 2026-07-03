import type { Source } from "./types.js";

// The five Berlin sources. Accent colors are borrowed from the Works in
// Progress category palette. BZ has no reachable native feed (Akamai blocks
// every /feed path), so we pull it through Google News search RSS.
export const SOURCES: Source[] = [
  {
    id: "rbb24",
    name: "rbb24",
    feedUrl: "https://www.rbb24.de/aktuell/index.xml/feed=rss.xml",
    color: "#073429",
  },
  {
    id: "tagesspiegel",
    name: "Tagesspiegel",
    feedUrl: "https://www.tagesspiegel.de/contentexport/feed/berlin",
    color: "#363b8f",
  },
  {
    id: "morgenpost",
    name: "Berliner Morgenpost",
    feedUrl: "https://www.morgenpost.de/berlin/rss",
    color: "#e20a39",
  },
  {
    // WZ's native Berlin feed is empty (it is an NRW regional paper), so we
    // pull its Berlin coverage through Google News instead.
    id: "wz",
    name: "Westdeutsche Zeitung",
    feedUrl:
      "https://news.google.com/rss/search?q=site:wz.de+Berlin+when:4d&hl=de&gl=DE&ceid=DE:de",
    color: "#4c3906",
    viaGoogleNews: true,
  },
  {
    id: "bz",
    name: "B.Z. Berlin",
    feedUrl:
      "https://news.google.com/rss/search?q=site:bz-berlin.de+when:2d&hl=de&gl=DE&ceid=DE:de",
    color: "#5b6470",
    viaGoogleNews: true,
  },
];

/** Newest N items kept per source (bounds page size and translation cost). */
export const MAX_ITEMS_PER_SOURCE = 12;

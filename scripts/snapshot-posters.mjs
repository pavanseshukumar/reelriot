#!/usr/bin/env node
/**
 * Poster Puzzle pool (spec §2.2 poster pool + §2.3 Wikipedia posters).
 * Telugu films from 2000 onwards that have an English Wikipedia article, plus that
 * article's poster thumbnail (pilicense=any: film posters are non-free images).
 * Only upload.wikimedia.org URLs are kept. The images themselves still load over
 * the network at play time; this only saves the per-round lookups.
 * Clue fields (lead, director, music) come from hotcold-pool.json: run snapshot:hotcold first.
 * Writes src/data/poster-pool.json. Run:  npm run snapshot:posters
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { cleanTitle } from './snapshot-movies.mjs';

const SPARQL = 'https://query.wikidata.org/sparql';
const WIKI = 'https://en.wikipedia.org/w/api.php';
const USER_AGENT = 'ReelRiotSnapshot/0.1 (Telugu movie party game; offline data snapshot)';
const OUT = fileURLToPath(new URL('../src/data/poster-pool.json', import.meta.url));
const HOTCOLD = fileURLToPath(new URL('../src/data/hotcold-pool.json', import.meta.url));
const THUMB = 480;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function politeFetch(url, label, accept = 'application/json') {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url, { headers: { Accept: accept, 'User-Agent': USER_AGENT } });
    if (res.ok) return res.json();
    const wait = Number(res.headers.get('retry-after')) * 1000 || 2000 * 2 ** attempt;
    console.log(`  ${label}: ${res.status}, waiting ${Math.round(wait / 1000)} s`);
    await sleep(wait);
  }
  throw new Error(`${label}: kept refusing`);
}

async function main() {
  console.log('Fetching poster pool…');
  const query = `SELECT ?film ?title ?article ?links (MIN(?date) AS ?released)
      (GROUP_CONCAT(DISTINCT ?alias; separator="|") AS ?aliases) WHERE {
      ?film wdt:P364 wd:Q8097 ; wdt:P31 wd:Q11424 ; wikibase:sitelinks ?links ; wdt:P577 ?date .
      ?film rdfs:label ?title . FILTER(LANG(?title) = "en")
      ?article schema:about ?film ; schema:isPartOf <https://en.wikipedia.org/> .
      OPTIONAL { ?film skos:altLabel ?alias . FILTER(LANG(?alias) = "en") }
    } GROUP BY ?film ?title ?article ?links`;
  const json = await politeFetch(`${SPARQL}?query=${encodeURIComponent(query)}`, 'films', 'application/sparql-results+json');
  const rows = json.results.bindings;
  console.log(`  films with an enwiki article: ${rows.length}`);

  const hot = JSON.parse(await readFile(HOTCOLD, 'utf8'));
  const people = hot.people;
  const hotById = new Map(hot.movies.map((m) => [m.id, m]));
  const names = (ids, n = 2) => ids.slice(0, n).map((id) => people[id]).filter(Boolean).join(' & ') || undefined;

  const films = [];
  const seen = new Set();
  for (const row of rows) {
    const year = Number(row.released.value.slice(0, 4));
    const title = cleanTitle(row.title.value);
    if (!title || year < 2000 || year > new Date().getFullYear()) continue;
    const key = title.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    const qid = row.film.value.split('/').pop();
    const article = decodeURIComponent(row.article.value.split('/wiki/').pop()).replace(/_/g, ' ');
    // The cleaned article name is also an alias ("Julayi" for "Julai").
    const articleTitle = cleanTitle(article.replace(/\s*\((?:\d{4} )?(?:Telugu )?film\)$/i, ''));
    const aliases = [
      ...new Set([...(row.aliases?.value ?? '').split('|').map(cleanTitle), articleTitle].filter(Boolean)),
    ]
      .filter((a) => a !== title)
      .slice(0, 6);
    const h = hotById.get(qid);
    films.push({
      id: `wd-${qid}`,
      title,
      year,
      ...(aliases.length ? { aliases } : {}),
      links: Number(row.links.value),
      ...(h ? { lead: names(h.c, h.billed ? 2 : 1), director: names(h.d), music: names(h.m) } : {}),
      article,
    });
  }

  console.log(`  looking up posters for ${films.length} films…`);
  const byArticle = new Map(films.map((f) => [f.article, f]));
  for (let i = 0; i < films.length; i += 50) {
    const batch = films.slice(i, i + 50);
    const url =
      `${WIKI}?action=query&format=json&formatversion=2&redirects=1&prop=pageimages&piprop=thumbnail` +
      `&pithumbsize=${THUMB}&pilicense=any&titles=${encodeURIComponent(batch.map((f) => f.article).join('|'))}`;
    const res = await politeFetch(url, 'posters');
    const redirect = new Map(
      [...(res.query?.normalized ?? []), ...(res.query?.redirects ?? [])].map((r) => [r.to, r.from]),
    );
    for (const page of res.query?.pages ?? []) {
      let from = page.title;
      while (redirect.has(from)) from = redirect.get(from);
      const film = byArticle.get(from) ?? byArticle.get(page.title);
      const t = page.thumbnail;
      if (!film || !t?.source?.startsWith('https://upload.wikimedia.org/')) continue;
      film.poster = t.source.split('?')[0];
      film.w = t.width;
      film.h = t.height;
    }
    await sleep(500);
  }

  // Portrait images only: a poster, not a still or a logo.
  const list = films
    .filter((f) => f.poster && f.h > f.w * 1.15)
    .map(({ article: _a, ...f }) => f)
    .sort((a, b) => b.links - a.links);
  await writeFile(OUT, JSON.stringify({ source: 'Wikidata (CC0) + Wikipedia page images', fetchedAt: new Date().toISOString(), movies: list }) + '\n');
  console.log(`Wrote ${list.length} posters to ${OUT}`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});

#!/usr/bin/env node
/**
 * Lost in Translation pool: Telugu films whose English Wikipedia article gives a
 * literal translation of the title ({{Literal translation|Great Warrior}},
 * {{translation|Rogue}}, |lit=…, "transl. …"). Translations are taken from
 * Wikipedia as written; nothing is translated here.
 * Clue fields (lead, director, music) come from hotcold-pool.json: run snapshot:hotcold first.
 * Writes src/data/translation-pool.json. Run:  npm run snapshot:translations
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { cleanTitle } from './snapshot-movies.mjs';

const SPARQL = 'https://query.wikidata.org/sparql';
const WIKI = 'https://en.wikipedia.org/w/api.php';
const USER_AGENT = 'ReelRiotSnapshot/0.1 (Telugu movie party game; offline data snapshot)';
const OUT = fileURLToPath(new URL('../src/data/translation-pool.json', import.meta.url));
const HOTCOLD = fileURLToPath(new URL('../src/data/hotcold-pool.json', import.meta.url));
const MIN_YEAR = 1950;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (t) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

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

/** Strip wiki markup from a captured translation. */
function cleanText(raw) {
  return raw
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/^["'‘“\s]+|["'’”\s.,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const PATTERNS = [
  /\{\{\s*(?:literal translation|lit|literally|translation)\s*\|\s*([^{}|]+?)\s*(?:\||\}\})/i,
  /\|\s*lit\s*=\s*([^{}|]+?)\s*(?:\||\}\})/i,
  /\btransl\.\s*([^)\n;]+)/i,
  /\blit\.\s*([^)\n;]+)/i,
];

/** The translation from the article lead (after the infobox, from the bold title on). */
export function findTranslation(wikitext, title) {
  const start = wikitext.indexOf("'''");
  if (start < 0) return null;
  const lead = wikitext.slice(start, start + 1500);
  // Wikidata lists several languages for dubbed and bilingual films; the lead says which came first.
  const language = lead.match(/\b(Telugu|Tamil|Hindi|Kannada|Malayalam|Bengali|Marathi|Odia|English)[- ]language/i);
  if (language && language[1].toLowerCase() !== 'telugu') return null;
  for (const re of PATTERNS) {
    const m = lead.match(re);
    if (!m) continue;
    const text = cleanText(m[1]);
    if (text.length < 2 || text.length > 45 || /[{}<>=|[\]]/.test(text)) continue;
    if (key(text) === key(title)) continue; // an English title: nothing to translate
    return text;
  }
  return null;
}

async function main() {
  console.log('Fetching Telugu films with an enwiki article…');
  const query = `SELECT ?film ?title ?article ?links (MIN(?date) AS ?released)
      (GROUP_CONCAT(DISTINCT ?alias; separator="|") AS ?aliases) WHERE {
      ?film wdt:P364 wd:Q8097 ; wdt:P31 wd:Q11424 ; wikibase:sitelinks ?links ; wdt:P577 ?date .
      ?film rdfs:label ?title . FILTER(LANG(?title) = "en")
      ?article schema:about ?film ; schema:isPartOf <https://en.wikipedia.org/> .
      OPTIONAL { ?film skos:altLabel ?alias . FILTER(LANG(?alias) = "en") }
    } GROUP BY ?film ?title ?article ?links`;
  const json = await politeFetch(`${SPARQL}?query=${encodeURIComponent(query)}`, 'films', 'application/sparql-results+json');
  const hot = JSON.parse(await readFile(HOTCOLD, 'utf8'));
  const people = hot.people;
  const hotById = new Map(hot.movies.map((m) => [m.id, m]));
  const names = (ids, n = 2) => ids.slice(0, n).map((id) => people[id]).filter(Boolean).join(' & ') || undefined;

  const films = [];
  const seen = new Set();
  for (const row of json.results.bindings) {
    const year = Number(row.released.value.slice(0, 4));
    const title = cleanTitle(row.title.value);
    if (!title || year < MIN_YEAR || year > new Date().getFullYear()) continue;
    const k = key(title);
    if (seen.has(k)) continue;
    seen.add(k);
    const qid = row.film.value.split('/').pop();
    const article = decodeURIComponent(row.article.value.split('/wiki/').pop()).replace(/_/g, ' ');
    const articleTitle = cleanTitle(article.replace(/\s*\((?:\d{4} )?(?:Telugu )?film\)$/i, ''));
    const aliases = [...new Set([...(row.aliases?.value ?? '').split('|').map(cleanTitle), articleTitle].filter(Boolean))]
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
  console.log(`  ${films.length} films; reading article leads…`);

  const byArticle = new Map(films.map((f) => [f.article, f]));
  for (let i = 0; i < films.length; i += 50) {
    const batch = films.slice(i, i + 50);
    const url =
      `${WIKI}?action=query&format=json&formatversion=2&redirects=1&prop=revisions&rvprop=content&rvsection=0` +
      `&titles=${encodeURIComponent(batch.map((f) => f.article).join('|'))}`;
    const res = await politeFetch(url, 'leads');
    const redirect = new Map([...(res.query?.normalized ?? []), ...(res.query?.redirects ?? [])].map((r) => [r.to, r.from]));
    for (const page of res.query?.pages ?? []) {
      let from = page.title;
      while (redirect.has(from)) from = redirect.get(from);
      const film = byArticle.get(from) ?? byArticle.get(page.title);
      const text = page.revisions?.[0]?.content;
      if (!film || !text) continue;
      const translation = findTranslation(text, film.title);
      if (translation) film.translation = translation;
    }
    if ((i / 50) % 10 === 0) console.log(`  ${Math.min(i + 50, films.length)}/${films.length}`);
    await sleep(500);
  }

  const list = films
    .filter((f) => f.translation)
    .map(({ article: _a, ...f }) => f)
    .sort((a, b) => b.links - a.links);
  await writeFile(
    OUT,
    JSON.stringify({ source: 'Wikidata (CC0) + English Wikipedia article leads (CC BY-SA)', fetchedAt: new Date().toISOString(), movies: list }) + '\n',
  );
  console.log(`Wrote ${list.length} translated titles to ${OUT}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

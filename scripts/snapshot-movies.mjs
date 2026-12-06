#!/usr/bin/env node
/**
 * Snapshot of well-known Telugu films from Wikidata (spec §2.2, "general pool").
 * Writes src/data/wikidata-movies.json, which the app bundles and merges after the
 * hand-curated `movies` list. Re-run weekly-ish:  npm run snapshot:movies
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ENDPOINT = 'https://query.wikidata.org/sparql';
// Wikidata asks automated clients to identify themselves.
const USER_AGENT = 'ReelRiotSnapshot/0.1 (Telugu movie party game; offline data snapshot)';
const OUT = fileURLToPath(new URL('../src/data/wikidata-movies.json', import.meta.url));
const MIN_SITELINKS = 4;

const QUERY = `
SELECT ?film ?title ?sitelinks (MIN(?date) AS ?released)
  (GROUP_CONCAT(DISTINCT ?castName; separator="|") AS ?cast)
  (GROUP_CONCAT(DISTINCT ?directorName; separator="|") AS ?directors)
  (GROUP_CONCAT(DISTINCT ?composerName; separator="|") AS ?composers) WHERE {
  ?film wdt:P364 wd:Q8097 ; wdt:P31 wd:Q11424 ; wikibase:sitelinks ?sitelinks .
  FILTER(?sitelinks >= ${MIN_SITELINKS})
  ?film rdfs:label ?title . FILTER(LANG(?title) = "en")
  OPTIONAL { ?film wdt:P577 ?date }
  OPTIONAL { ?film wdt:P161 ?castItem . ?castItem rdfs:label ?castName . FILTER(LANG(?castName) = "en") }
  OPTIONAL { ?film wdt:P57 ?directorItem . ?directorItem rdfs:label ?directorName . FILTER(LANG(?directorName) = "en") }
  OPTIONAL { ?film wdt:P86 ?composerItem . ?composerItem rdfs:label ?composerName . FILTER(LANG(?composerName) = "en") }
} GROUP BY ?film ?title ?sitelinks`;

/** Strip "(2008 film)", accents and extra spaces; keep only plain Latin titles. */
export function cleanTitle(raw) {
  const t = String(raw ?? '')
    .replace(/\s*\((?:\d{4}\s+)?(?:telugu\s+)?film\)\s*$/i, '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!/^[A-Za-z0-9\s:'’.,!?&-]+$/.test(t)) return null;
  if ((t.match(/[A-Za-z]/g) ?? []).length < 2) return null;
  return t;
}

const split = (s) => (s ? s.split('|').map((x) => x.trim()).filter(Boolean) : []);
const firstTwo = (list) => (list.length ? list.slice(0, 2).join(' & ') : undefined);

const API = 'https://www.wikidata.org/w/api.php';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

async function getEntities(ids, props) {
  const url = `${API}?action=wbgetentities&format=json&ids=${ids.join('|')}&props=${props}&languages=en`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (res.status === 429 || res.status >= 500) {
      // Honour Retry-After; otherwise back off exponentially.
      const wait = Number(res.headers.get('retry-after')) * 1000 || 2000 * 2 ** attempt;
      console.log(`  Wikidata busy (${res.status}), waiting ${Math.round(wait / 1000)} s`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error(`Wikidata API answered ${res.status}`);
    await sleep(600); // be gentle between batches
    return (await res.json()).entities ?? {};
  }
  throw new Error('Wikidata API kept refusing; try again later');
}

/**
 * The SPARQL cast list is unordered, but editors list the lead first in each film's
 * P161 claims. Replace `lead` with the first two billed actors where we can.
 */
async function applyBillingOrder(movies) {
  const byQid = new Map(movies.map((m) => [m.id.slice(3), m]));
  const topCast = new Map();
  for (const batch of chunks([...byQid.keys()], 50)) {
    const entities = await getEntities(batch, 'claims');
    for (const [qid, entity] of Object.entries(entities)) {
      const ids = (entity.claims?.P161 ?? [])
        .map((c) => c.mainsnak?.datavalue?.value?.id)
        .filter(Boolean)
        .slice(0, 2);
      if (ids.length) topCast.set(qid, ids);
    }
  }
  const people = [...new Set([...topCast.values()].flat())];
  const names = new Map();
  for (const batch of chunks(people, 50)) {
    const entities = await getEntities(batch, 'labels');
    for (const [qid, entity] of Object.entries(entities)) {
      const name = entity.labels?.en?.value;
      if (name) names.set(qid, name);
    }
  }
  let fixed = 0;
  for (const [qid, ids] of topCast) {
    const lead = ids.map((id) => names.get(id)).filter(Boolean);
    const movie = byQid.get(qid);
    if (movie && lead.length) {
      movie.lead = lead.join(' & ');
      fixed++;
    }
  }
  console.log(`Billing order applied to ${fixed} of ${movies.length} films`);
}

async function main() {
  const url = `${ENDPOINT}?query=${encodeURIComponent(QUERY)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/sparql-results+json', 'User-Agent': USER_AGENT },
  });
  if (!res.ok) throw new Error(`Wikidata answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = await res.json();

  const seen = new Set();
  const movies = [];
  for (const row of json.results.bindings) {
    const title = cleanTitle(row.title?.value);
    if (!title) continue;
    const key = title.toUpperCase().replace(/[^A-Z]/g, '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const year = row.released?.value ? Number(row.released.value.slice(0, 4)) : undefined;
    movies.push({
      id: `wd-${row.film.value.split('/').pop()}`,
      title,
      ...(year && year > 1900 ? { year } : {}),
      ...(firstTwo(split(row.cast?.value)) ? { lead: firstTwo(split(row.cast?.value)) } : {}),
      ...(firstTwo(split(row.directors?.value)) ? { director: firstTwo(split(row.directors?.value)) } : {}),
      ...(firstTwo(split(row.composers?.value)) ? { music: firstTwo(split(row.composers?.value)) } : {}),
      links: Number(row.sitelinks?.value ?? 0),
    });
  }
  await applyBillingOrder(movies);

  // Better-known films first, then newer.
  movies.sort((a, b) => b.links - a.links || (b.year ?? 0) - (a.year ?? 0));

  const out = { source: 'Wikidata (CC0)', fetchedAt: new Date().toISOString(), minSitelinks: MIN_SITELINKS, movies };
  await writeFile(OUT, JSON.stringify(out, null, 0) + '\n');
  const dated = movies.filter((m) => m.year).length;
  console.log(`Wrote ${movies.length} movies (${dated} with a year) to ${OUT}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

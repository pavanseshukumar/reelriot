#!/usr/bin/env node
/**
 * Hot & Cold pool from Wikidata (spec §2.2): films plus their cast, directors,
 * composers and genres, fetched as five small queries (one big join times out).
 * Writes src/data/hotcold-pool.json:
 *   { people: { qid: name }, movies: [{ id, title, year?, aliases?, links, d, c, m, g }] }
 * Cast (c) is in billing order for well-known films, so "starring" hints name the lead.
 * Run:  npm run snapshot:hotcold
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { cleanTitle } from './snapshot-movies.mjs';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const API = 'https://www.wikidata.org/w/api.php';
const USER_AGENT = 'ReelRiotSnapshot/0.1 (Telugu movie party game; offline data snapshot)';
const OUT = fileURLToPath(new URL('../src/data/hotcold-pool.json', import.meta.url));
const MIN_LINKS = 2;
const FILMS = `?film wdt:P364 wd:Q8097 ; wdt:P31 wd:Q11424 ; wikibase:sitelinks ?links . FILTER(?links >= ${MIN_LINKS})`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const qid = (uri) => uri.split('/').pop();

async function sparql(query, label) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`${ENDPOINT}?query=${encodeURIComponent(query)}`, {
      headers: { Accept: 'application/sparql-results+json', 'User-Agent': USER_AGENT },
    });
    if (res.ok) {
      const rows = (await res.json()).results.bindings;
      console.log(`  ${label}: ${rows.length} rows`);
      await sleep(1000);
      return rows;
    }
    const wait = Number(res.headers.get('retry-after')) * 1000 || 3000 * 2 ** attempt;
    console.log(`  ${label}: Wikidata answered ${res.status}, waiting ${Math.round(wait / 1000)} s`);
    await sleep(wait);
  }
  throw new Error(`${label}: Wikidata kept refusing`);
}

async function getClaims(ids) {
  const url = `${API}?action=wbgetentities&format=json&ids=${ids.join('|')}&props=claims`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (res.ok) {
      await sleep(600);
      return (await res.json()).entities ?? {};
    }
    const wait = Number(res.headers.get('retry-after')) * 1000 || 2000 * 2 ** attempt;
    console.log(`  claims: ${res.status}, waiting ${Math.round(wait / 1000)} s`);
    await sleep(wait);
  }
  throw new Error('Wikidata API kept refusing');
}

async function main() {
  console.log('Fetching Hot & Cold pool from Wikidata…');
  const films = await sparql(
    `SELECT ?film ?title ?links (MIN(?date) AS ?released)
       (GROUP_CONCAT(DISTINCT ?alias; separator="|") AS ?aliases) WHERE {
       ${FILMS}
       ?film rdfs:label ?title . FILTER(LANG(?title) = "en")
       OPTIONAL { ?film wdt:P577 ?date }
       OPTIONAL { ?film skos:altLabel ?alias . FILTER(LANG(?alias) = "en") }
     } GROUP BY ?film ?title ?links`,
    'films',
  );

  const movies = new Map();
  const seen = new Set();
  for (const row of films) {
    const title = cleanTitle(row.title?.value);
    if (!title) continue;
    const key = title.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const id = qid(row.film.value);
    if (seen.has(key) || movies.has(id)) continue;
    seen.add(key);
    const year = row.released?.value ? Number(row.released.value.slice(0, 4)) : undefined;
    const aliases = [...new Set((row.aliases?.value ?? '').split('|').map(cleanTitle).filter(Boolean))]
      .filter((a) => a !== title)
      .slice(0, 6);
    movies.set(id, {
      id,
      title,
      ...(year && year > 1900 ? { year } : {}),
      ...(aliases.length ? { aliases } : {}),
      links: Number(row.links.value),
      d: [],
      c: [],
      m: [],
      g: [],
    });
  }

  const people = {};
  const relation = async (prop, field, label) => {
    const rows = await sparql(
      `SELECT ?film ?p ?name WHERE { ${FILMS} ?film wdt:${prop} ?p . ?p rdfs:label ?name . FILTER(LANG(?name) = "en") }`,
      label,
    );
    for (const row of rows) {
      const movie = movies.get(qid(row.film.value));
      if (!movie) continue;
      if (field === 'g') {
        const genre = row.name.value.replace(/ film$/i, '').toLowerCase();
        if (!movie.g.includes(genre)) movie.g.push(genre);
      } else {
        const p = qid(row.p.value);
        people[p] = row.name.value;
        if (!movie[field].includes(p)) movie[field].push(p);
      }
    }
  };
  await relation('P161', 'c', 'cast');
  await relation('P57', 'd', 'directors');
  await relation('P86', 'm', 'composers');
  await relation('P136', 'g', 'genres');

  // Billing order for films that can be secrets (the "starring" hint names the lead).
  const secrets = [...movies.values()].filter((m) => (m.year ?? 0) >= 2000 && m.links >= 4 && m.c.length >= 2);
  console.log(`  billing order for ${secrets.length} films…`);
  for (let i = 0; i < secrets.length; i += 50) {
    const batch = secrets.slice(i, i + 50);
    const entities = await getClaims(batch.map((m) => m.id));
    for (const m of batch) {
      const order = (entities[m.id]?.claims?.P161 ?? []).map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
      if (!order.length) continue;
      const rank = new Map(order.map((id, k) => [id, k]));
      m.c.sort((a, b) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9));
      m.billed = true;
    }
  }

  const list = [...movies.values()].sort((a, b) => b.links - a.links);
  const used = new Set(list.flatMap((m) => [...m.c, ...m.d, ...m.m]));
  const compactPeople = Object.fromEntries(Object.entries(people).filter(([id]) => used.has(id)));
  const out = {
    source: 'Wikidata (CC0)',
    fetchedAt: new Date().toISOString(),
    people: compactPeople,
    movies: list,
  };
  await writeFile(OUT, JSON.stringify(out) + '\n');
  console.log(`Wrote ${list.length} movies and ${Object.keys(compactPeople).length} people to ${OUT}`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});

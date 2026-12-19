#!/usr/bin/env node
/**
 * The Gist and Cast List pool: well-known Telugu films, with
 * - `gist`: the opening sentences of the Plot section of the film's English Wikipedia article,
 * - `cast`: character names from its Cast section ("* [[Actor]] as Character"), in billing order.
 * Text is taken from Wikipedia as written, with the title blanked out ("____") so it can't give
 * the answer away. Nothing is summarised or invented here.
 * Clue fields (lead, director, music) come from hotcold-pool.json: run snapshot:hotcold first.
 * Writes src/data/plot-pool.json. Run:  npm run snapshot:plots
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { cleanTitle } from './snapshot-movies.mjs';

const SPARQL = 'https://query.wikidata.org/sparql';
const WIKI = 'https://en.wikipedia.org/w/api.php';
const USER_AGENT = 'ReelRiotSnapshot/0.1 (Telugu movie party game; offline data snapshot)';
const OUT = fileURLToPath(new URL('../src/data/plot-pool.json', import.meta.url));
const HOTCOLD = fileURLToPath(new URL('../src/data/hotcold-pool.json', import.meta.url));
/** Fallback for clue fields the Hot & Cold pool lacks: run snapshot:movies first. */
const MOVIES = fileURLToPath(new URL('../src/data/wikidata-movies.json', import.meta.url));
const MIN_YEAR = 1975;
/** Wikipedia language links: only films people have heard of. */
const MIN_LINKS = 4;
const BATCH = 20;
const MAX_GIST = 4;
const MAX_CAST = 8;
export const BLANK = '____';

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

/* ---------- wikitext ---------- */

/** Drop {{templates}}, innermost first, so nested ones go too. */
function dropTemplates(text) {
  let out = text;
  for (let i = 0; i < 8; i++) {
    const next = out.replace(/\{\{[^{}]*\}\}/g, '');
    if (next === out) break;
    out = next;
  }
  return out;
}

export function plainText(wikitext) {
  return dropTemplates(
    wikitext
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<ref[^>/]*\/>/gi, '')
      .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, ''),
  )
    .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[https?:[^\s\]]+\s*([^\]]*)\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/** The body of the first "== Name ==" section matching the pattern, up to the next level-2 heading. */
export function section(wikitext, name) {
  const re = new RegExp(`^==\\s*(?:${name})\\s*==\\s*$`, 'im');
  const m = re.exec(wikitext);
  if (!m) return null;
  const rest = wikitext.slice(m.index + m[0].length);
  const end = rest.search(/^==[^=].*==\s*$/m);
  return end < 0 ? rest : rest.slice(0, end);
}

const ABBREV = /\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|Lt|Col|Capt|Gen|Maj|Prof|Insp|Sgt|No|vs|Smt|Sri|Shri)\.$|\b[A-Z]\.$/;

export function sentences(paragraph) {
  const parts = paragraph.split(/(?<=[.!?]["”’)]?)\s+(?=["“(]?[A-Z0-9])/);
  const out = [];
  for (const p of parts) {
    if (out.length && ABBREV.test(out[out.length - 1])) out[out.length - 1] += ` ${p}`;
    else out.push(p);
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

const STOP = new Set(['the', 'and', 'with', 'from', 'love', 'story', 'part', 'returns', 'beginning', 'conclusion', 'rise', 'rule']);

/** Phrases to blank: the title, its aliases, the part before a colon, and its distinctive words. */
export function titleBlanks(title, aliases = []) {
  const names = [title, ...aliases].flatMap((t) => [t, t.split(':')[0]]).map((t) => t.trim());
  const words = names.flatMap((t) => t.split(/[\s:,.!?'’-]+/)).filter((w) => w.length >= 4 && !STOP.has(w.toLowerCase()));
  return [...new Set([...names, ...words])].filter((t) => key(t).length >= 3).sort((a, b) => b.length - a.length);
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function blankTitle(text, blanks) {
  let out = text;
  for (const b of blanks) out = out.replace(new RegExp(`\\b${escape(b)}(?:'s)?\\b`, 'gi'), BLANK);
  return out.replace(new RegExp(`${escape(BLANK)}(?:\\s+${escape(BLANK)})+`, 'g'), BLANK);
}

export const mentionsTitle = (text, blanks) => blankTitle(text, blanks) !== text;

/** The opening sentences of the plot, each short enough to read aloud, title blanked. */
export function findGist(wikitext, blanks) {
  const plot = section(wikitext, 'Plot|Plot summary|Synopsis|Story|Premise');
  if (!plot) return null;
  const para = plainText(plot).split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).find((p) => p.length > 80 && !p.startsWith('='));
  if (!para) return null;
  const list = [];
  for (const s of sentences(para)) {
    // Leftover markup (e.g. a nested image caption) means the text didn't clean up: stop there.
    if (s.length < 30 || s.length > 280 || /[[\]{}|<>]/.test(s)) break;
    // Parentheses hold actor names and translations, which give too much away.
    list.push(blankTitle(s.replace(/\s*\([^)]*\)/g, ''), blanks));
    if (list.length === MAX_GIST) break;
  }
  return list.length >= 2 ? list : null;
}

const NOT_A_NAME =
  /\b(?:cameo|special appearance|appearance|himself|herself|themselves|voice|narrator|uncredited|guest|item number|song|dancer|unnamed|friend|mother|father|brother|sister|wife|husband|son|daughter|uncle|aunt)\b/i;

/** One character from a cast line's "as …", or null for a description ("Pandu's friend", "a reporter"). */
export function characterName(raw) {
  let s = plainText(raw)
    .replace(/\s*\([^)]*\)/g, '')
    .split(/\s+[–—-]\s+|,|;|\bin\b(?= (?:a|the|his|her) )/)[0]
    // "A / B": a dubbed version's name or a second role; keep the first.
    .split(/\s*\/\s*/)[0]
    .replace(/["“”]/g, '')
    .replace(/^['‘]+|['’.\s]+$/g, '')
    .trim();
  if (/^(?:a|an|the)\s/i.test(s) || !/^[A-Z"]/.test(s)) return null;
  if (/'s\b|’s\b|\d|\bof\b|\.\w\b|[[\]{}|<>=]/.test(s) || NOT_A_NAME.test(s)) return null;
  if (s.split(/\s+/).length > 5 || s.length < 3 || s.length > 34) return null;
  s = s.replace(/\s+/g, ' ');
  return s;
}

/** Character names in billing order, without repeats or any that give the title away. */
export function findCast(wikitext, blanks) {
  const cast = section(wikitext, 'Cast|Cast and characters|Starring');
  if (!cast) return null;
  const names = [];
  for (const line of cast.split('\n')) {
    if (!/^\*(?!\*)/.test(line)) continue;
    const m = line.match(/\]\]\s*(?:\([^)]*\)\s*)?as\s+(.+)$/i) ?? line.match(/^\*\s*[^[\]]+?\s+as\s+(.+)$/i);
    if (!m) continue;
    // "as A and B" (a double role): the first one.
    const name = characterName(m[1].split(/\s+and\s+/)[0]);
    if (!name || mentionsTitle(name, blanks) || names.some((n) => key(n) === key(name))) continue;
    names.push(name);
    if (names.length === MAX_CAST) break;
  }
  return names.length >= 4 ? names : null;
}

function isTeluguFilm(wikitext) {
  const start = wikitext.indexOf("'''");
  const lead = start < 0 ? '' : wikitext.slice(start, start + 1500);
  const language = lead.match(/\b(Telugu|Tamil|Hindi|Kannada|Malayalam|Bengali|Marathi|Odia|English)[- ]language/i);
  return !language || language[1].toLowerCase() === 'telugu';
}

/* ---------- main ---------- */

async function main() {
  console.log('Fetching Telugu films with an enwiki article…');
  const query = `SELECT ?film ?title ?article ?links (MIN(?date) AS ?released)
      (GROUP_CONCAT(DISTINCT ?alias; separator="|") AS ?aliases) WHERE {
      ?film wdt:P364 wd:Q8097 ; wdt:P31 wd:Q11424 ; wikibase:sitelinks ?links ; wdt:P577 ?date .
      FILTER(?links >= ${MIN_LINKS})
      ?film rdfs:label ?title . FILTER(LANG(?title) = "en")
      ?article schema:about ?film ; schema:isPartOf <https://en.wikipedia.org/> .
      OPTIONAL { ?film skos:altLabel ?alias . FILTER(LANG(?alias) = "en") }
    } GROUP BY ?film ?title ?article ?links`;
  const json = await politeFetch(`${SPARQL}?query=${encodeURIComponent(query)}`, 'films', 'application/sparql-results+json');
  const hot = JSON.parse(await readFile(HOTCOLD, 'utf8'));
  const people = hot.people;
  const hotById = new Map(hot.movies.map((m) => [m.id, m]));
  const wikiById = new Map(JSON.parse(await readFile(MOVIES, 'utf8')).movies.map((m) => [m.id, m]));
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
    const w = wikiById.get(`wd-${qid}`);
    const clues = {
      lead: (h && names(h.c, h.billed ? 2 : 1)) || w?.lead,
      director: (h && names(h.d)) || w?.director,
      music: (h && names(h.m)) || w?.music,
    };
    films.push({
      id: `wd-${qid}`,
      title,
      year,
      ...(aliases.length ? { aliases } : {}),
      links: Number(row.links.value),
      ...Object.fromEntries(Object.entries(clues).filter(([, v]) => v)),
      article,
    });
  }
  console.log(`  ${films.length} films; reading articles…`);

  const byArticle = new Map(films.map((f) => [f.article, f]));
  for (let i = 0; i < films.length; i += BATCH) {
    const batch = films.slice(i, i + BATCH);
    const url =
      `${WIKI}?action=query&format=json&formatversion=2&redirects=1&prop=revisions&rvprop=content&rvslots=main` +
      `&titles=${encodeURIComponent(batch.map((f) => f.article).join('|'))}`;
    const res = await politeFetch(url, 'articles');
    const redirect = new Map([...(res.query?.normalized ?? []), ...(res.query?.redirects ?? [])].map((r) => [r.to, r.from]));
    for (const page of res.query?.pages ?? []) {
      let from = page.title;
      while (redirect.has(from)) from = redirect.get(from);
      const film = byArticle.get(from) ?? byArticle.get(page.title);
      const text = page.revisions?.[0]?.slots?.main?.content ?? page.revisions?.[0]?.content;
      if (!film || !text || !isTeluguFilm(text)) continue;
      const blanks = titleBlanks(film.title, film.aliases);
      const gist = findGist(text, blanks);
      const cast = findCast(text, blanks);
      if (gist) film.gist = gist;
      if (cast) film.cast = cast;
    }
    if ((i / BATCH) % 10 === 0) console.log(`  ${Math.min(i + BATCH, films.length)}/${films.length}`);
    await sleep(400);
  }

  const list = films
    .filter((f) => f.gist || f.cast)
    .map(({ article: _a, ...f }) => f)
    .sort((a, b) => b.links - a.links);
  await writeFile(
    OUT,
    JSON.stringify({
      source: 'Wikidata (CC0) + English Wikipedia Plot and Cast sections (CC BY-SA 4.0)',
      fetchedAt: new Date().toISOString(),
      movies: list,
    }) + '\n',
  );
  console.log(
    `Wrote ${list.length} films (${list.filter((f) => f.gist).length} with a gist, ${list.filter((f) => f.cast).length} with a cast list) to ${OUT}`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

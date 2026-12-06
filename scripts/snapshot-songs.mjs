#!/usr/bin/env node
/**
 * Songs for the audio games (Tune In, Music Director, Name the Singer), built from
 * real data instead of a hand-written list: films from the Wikidata pool
 * (hotcold-pool.json, so run snapshot:hotcold first), their soundtrack tracks from
 * iTunes Search (spec §2.4), and the film's composer from Wikidata.
 *
 * Tracks are scored like spec §2.4: the film must match the album or the
 * `(From "Movie")` note; remixes, lo-fi, covers and dubbed versions are rejected.
 * iTunes allows about 20 searches a minute, so responses are cached in
 * node_modules/.cache and a rerun only fetches what's missing.
 *
 * Writes src/data/songs.json. Run:  npm run snapshot:songs
 * Add --cached to build from cached responses only, without calling iTunes.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ITUNES = 'https://itunes.apple.com/search';
const USER_AGENT = 'ReelRiotSnapshot/0.1 (Telugu movie party game; offline data snapshot)';
const POOL = fileURLToPath(new URL('../src/data/hotcold-pool.json', import.meta.url));
const OUT = fileURLToPath(new URL('../src/data/songs.json', import.meta.url));
const CACHE_DIR = fileURLToPath(new URL('../node_modules/.cache/', import.meta.url));
const CACHE = `${CACHE_DIR}reelriot-itunes.json`;
const MIN_LINKS = 3;
const PER_FILM = 5;
const GAP_MS = 3200;
const CACHED_ONLY = process.argv.includes('--cached');

const BAD = /remix|lo-?fi|reprise|version|cover|instrumental|karaoke|slowed|reverb|unplugged|mashup|\b8d\b|jukebox|theme|bgm|dialogue/i;
const DUB = /tamil|hindi|malayalam|kannada/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const compact = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
/** Credits spell names loosely ("M.M. Keeravaani" for "M. M. Keeravani"): squeeze doubled letters. */
const nameKey = (s) => compact(s).replace(/(.)\1+/g, '$1');

/** "Panchadaara (From "Magadheera") [Remix]" → "Panchadaara". */
function cleanTrack(name) {
  return name
    .replace(/\(from [^)]*\)/gi, '')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, '')
    .replace(/\s+-\s+.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Album head: the part before " (", " - ", ":" or " [". */
const albumHead = (album) => album.split(/\s[([-]|:|\s–\s/)[0].trim();
const fromNote = (text) => /\(from ["“]([^"”]+)["”]\)/i.exec(text)?.[1] ?? null;

function scoreTrack(t, filmKeys) {
  if (!t.previewUrl || !t.trackName || !t.collectionName) return -1;
  // iTunes files each language version under its own genre; dubs say Bollywood, Tamil, Kannada…
  if (t.primaryGenreName !== 'Telugu') return -1;
  const album = t.collectionName;
  let score = 0;
  if (filmKeys.has(compact(albumHead(album)))) score += 4;
  else {
    const note = fromNote(t.trackName) ?? fromNote(album);
    if (note && filmKeys.has(compact(note))) score += 3;
    else return -1; // same-named songs from other films are common
  }
  if (/soundtrack/i.test(album)) score += 2;
  if (BAD.test(t.trackName) || BAD.test(album)) score -= 8;
  if (DUB.test(album) || DUB.test(t.trackName)) score -= 5;
  return score;
}

/** First credits in artistName, minus the composer and placeholders. */
function singersOf(artist, composerKeys) {
  return artist
    .split(/\s*(?:,|&|\/|\band\b|\bfeat\.?|\bft\.?)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((s) => !composerKeys.has(nameKey(s)) && !/various|chorus|unknown/i.test(s));
}

async function loadCache() {
  try {
    return JSON.parse(await readFile(CACHE, 'utf8'));
  } catch {
    return {};
  }
}

async function search(term) {
  const url = `${ITUNES}?term=${encodeURIComponent(term)}&country=IN&media=music&entity=song&limit=50`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (res.ok) return (await res.json()).results ?? [];
    const wait = 15000 * 2 ** attempt;
    console.log(`  iTunes answered ${res.status} for "${term}", waiting ${wait / 1000} s`);
    await sleep(wait);
  }
  throw new Error('iTunes kept refusing; rerun later (cached results are kept)');
}

async function main() {
  const pool = JSON.parse(await readFile(POOL, 'utf8'));
  const year = new Date().getFullYear();
  const films = pool.movies.filter((m) => (m.year ?? 0) >= 2000 && m.year <= year && m.links >= MIN_LINKS && m.m.length);
  const cache = await loadCache();
  await mkdir(CACHE_DIR, { recursive: true });
  console.log(`Looking up soundtracks for ${films.length} films (${Object.keys(cache).length} cached)…`);

  const songs = [];
  let fetched = 0;
  for (const [i, film] of films.entries()) {
    // Entries cached before the genre was stored are fetched again.
    const cached = cache[film.id]?.every((t) => 'primaryGenreName' in t) ? cache[film.id] : null;
    if (!cached && CACHED_ONLY) continue;
    if (!cached) {
      cache[film.id] = (await search(film.title)).map((t) => ({
        trackId: t.trackId,
        trackName: t.trackName,
        collectionName: t.collectionName,
        artistName: t.artistName,
        previewUrl: t.previewUrl,
        artworkUrl100: t.artworkUrl100,
        trackViewUrl: t.trackViewUrl,
        primaryGenreName: t.primaryGenreName ?? null,
      }));
      fetched++;
      if (fetched % 20 === 0) {
        await writeFile(CACHE, JSON.stringify(cache));
        console.log(`  ${i + 1}/${films.length}`);
      }
      await sleep(GAP_MS);
    }

    const filmKeys = new Set([film.title, ...(film.aliases ?? [])].map(compact).filter(Boolean));
    const composers = film.m.map((id) => pool.people[id]).filter(Boolean);
    const composerKeys = new Set(composers.map(nameKey));
    const best = new Map();
    for (const t of cache[film.id]) {
      const score = scoreTrack(t, filmKeys);
      const title = cleanTrack(t.trackName);
      const key = compact(title);
      if (score <= 0 || key.length < 2) continue;
      if (!best.has(key) || best.get(key).score < score) best.set(key, { t, score, title });
    }
    const picked = [...best.values()].sort((a, b) => b.score - a.score).slice(0, PER_FILM);
    for (const { t, title } of picked) {
      songs.push({
        id: `it-${t.trackId}`,
        title,
        movie: film.title,
        movieId: film.id,
        ...(film.aliases?.length ? { movieAliases: film.aliases } : {}),
        year: film.year,
        links: film.links,
        composer: composers.join(' & '),
        artist: t.artistName,
        singers: singersOf(t.artistName ?? '', composerKeys),
        preview: t.previewUrl,
        artwork: t.artworkUrl100?.replace('/100x100bb.', '/600x600bb.'),
        trackUrl: t.trackViewUrl,
      });
    }
  }
  if (!CACHED_ONLY) await writeFile(CACHE, JSON.stringify(cache));

  const out = { source: 'iTunes Search API + Wikidata (CC0)', fetchedAt: new Date().toISOString(), songs };
  await writeFile(OUT, JSON.stringify(out) + '\n');
  const filmsWithSongs = new Set(songs.map((s) => s.movieId)).size;
  console.log(`Wrote ${songs.length} songs from ${filmsWithSongs} films to ${OUT}`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});

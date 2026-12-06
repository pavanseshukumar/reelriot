import raw from './movie-games-data.json';
import wiki from './wikidata-movies.json';

export type Movie = {
  id: string;
  title: string;
  year?: number;
  lead?: string;
  director?: string;
  music?: string;
  aliases?: string[];
  /** Wikipedia sitelinks: a fame signal. Hand-curated movies have none. */
  links?: number;
};

export type EmojiMovie = Movie & { emoji: string };

export type Song = { id: string; title: string; movie: string; year: number; composer: string; aliases: string[] };

export type ClueCard = { id: string; answer: string; movie: string; year: number; clues: [string, string, string] };

type Data = {
  movies: Movie[];
  fillTheFilmExtraMovies: Movie[];
  emojiMovies: EmojiMovie[];
  songs: Song[];
  singers: string[];
  songStoryCards: ClueCard[];
  memeDialogueCards: ClueCard[];
};

const data = raw as unknown as Partial<Data>;

export const movies: Movie[] = data.movies ?? [];
export const fillTheFilmExtraMovies: Movie[] = data.fillTheFilmExtraMovies ?? [];
export const emojiMovies: EmojiMovie[] = data.emojiMovies ?? [];
export const songs: Song[] = data.songs ?? [];
export const singers: string[] = data.singers ?? [];
export const songStoryCards: ClueCard[] = data.songStoryCards ?? [];
export const memeDialogueCards: ClueCard[] = data.memeDialogueCards ?? [];

/** Emoji are space-separated, one tile each. */
export function emojiTiles(movie: EmojiMovie) {
  return movie.emoji.split(/\s+/).filter(Boolean);
}

/** Dedupe key: the uppercase letters of the title. */
export const letterKey = (title: string) => title.toUpperCase().replace(/[^A-Z]/g, '');

/** Keep the first copy of each title, so earlier (hand-curated) lists win. */
export function mergeMovies(...lists: Movie[][]): Movie[] {
  const seen = new Set<string>();
  const out: Movie[] = [];
  for (const list of lists) {
    for (const m of list) {
      const key = letterKey(m.title);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(m);
    }
  }
  return out;
}

export const wikidataMovies: Movie[] = (wiki as { movies: Movie[] }).movies;
export const SNAPSHOT_YEAR = new Date((wiki as { fetchedAt: string }).fetchedAt).getFullYear();

/**
 * The general movie pool (spec §2.2): bundled list first, then the Wikidata snapshot.
 * Limited to films players will recognise: 1990 onwards and already released.
 */
export const moviePool: Movie[] = mergeMovies(movies, wikidataMovies).filter(
  (m) => m.links == null || (m.year != null && m.year >= 1990 && m.year <= SNAPSHOT_YEAR),
);

/** Tile-playable title: uppercase A–Z and spaces, at most 4 words, 3–22 letters. Else null. */
export function tileTitle(title: string): string | null {
  const t = title.toUpperCase().replace(/[^A-Z ]/g, '').replace(/\s+/g, ' ').trim();
  const letters = t.replace(/ /g, '').length;
  return t && t.split(' ').length <= 4 && letters >= 3 && letters <= 22 ? t : null;
}

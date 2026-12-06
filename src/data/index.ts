import raw from './movie-games-data.json';

export type Movie = {
  id: string;
  title: string;
  year?: number;
  lead?: string;
  director?: string;
  music?: string;
  aliases?: string[];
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

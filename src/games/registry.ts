import type { Href } from 'expo-router';

export type GameInfo = {
  slug: string;
  name: string;
  tagline: string;
  /** Short line on the hub card. */
  meta: string;
  offline: boolean;
  /** Route once the game is built; null shows "Coming soon". */
  href: Href | null;
};

/** Hub cards, in the spec's build order. Taglines are from the web app. */
export const GAMES: GameInfo[] = [
  {
    slug: 'emoji-talkies',
    name: 'Emoji Talkies',
    tagline: "A Telugu movie, told in emojis. Name it fast: it's worth 100 at the start and slides as the clock runs.",
    meta: 'Teams · 45 s',
    offline: true,
    href: '/games/emoji-talkies',
  },
  {
    slug: 'song-story',
    name: 'Song Story',
    tagline: 'A Telugu film song described in English, one clue at a time. Name it on the first clue for 100.',
    meta: 'Say it aloud',
    offline: true,
    href: null,
  },
  {
    slug: 'meme-dialogue',
    name: 'Meme Dialogue',
    tagline: 'Read when the meme gets used, then say the famous Telugu movie dialogue out loud. Fewer clues, more points.',
    meta: 'Say it aloud',
    offline: true,
    href: null,
  },
  {
    slug: 'jumble-rumble',
    name: 'Jumble Rumble',
    tagline: 'Unscramble a Telugu movie title against the clock. Miss it, and the next team gets a steal.',
    meta: 'Letter tiles · steals',
    offline: true,
    href: '/games/jumble-rumble',
  },
  {
    slug: 'release-ladder',
    name: 'Release Ladder',
    tagline: 'Which came first? Drag a handful of Telugu movies into release order. 10 a rung, +20 for a perfect ladder.',
    meta: 'Release order',
    offline: true,
    href: '/games/release-ladder',
  },
  {
    slug: 'fill-the-film',
    name: 'Fill the Film',
    tagline:
      'Every team works down its own list of Telugu movie blanks. Guess right to go again; ask for a letter or clue and the turn passes.',
    meta: 'Chained titles',
    offline: true,
    href: '/games/fill-the-film',
  },
  {
    slug: 'guess-the-song',
    name: 'Guess the Song',
    tagline: 'Every team gets its own hidden song title. Call letters, guard your 3 lives, and name it early: every letter costs 10.',
    meta: '3 lives',
    offline: true,
    href: null,
  },
  {
    slug: 'tune-in',
    name: 'Tune In',
    tagline: 'Play and pause a 30-second song clip, then name the Telugu movie. Guess within 5 seconds for 100.',
    meta: '30 s clips',
    offline: false,
    href: null,
  },
  {
    slug: 'music-director',
    name: 'Music Director',
    tagline: 'Just listen: no song name, no movie. Pick the music director from four. Quick answers score more.',
    meta: 'Pick from 4',
    offline: false,
    href: null,
  },
  {
    slug: 'name-the-singer',
    name: 'Name the Singer',
    tagline: 'Hear the voice, pick the playback singer from four. Sid Sriram or Anurag Kulkarni?',
    meta: 'Pick from 4',
    offline: false,
    href: null,
  },
  {
    slug: 'poster-puzzle',
    name: 'Poster Puzzle',
    tagline: 'Name the movie from a shuffled, blurred poster. Guess early for 100, or wait for it to clear for 50.',
    meta: 'Needs internet',
    offline: false,
    href: '/games/poster-puzzle',
  },
  {
    slug: 'hot-and-cold',
    name: 'Hot & Cold',
    tagline: 'Hunt down a secret Telugu movie. Every guess gets a temperature from shared cast, director and music.',
    meta: 'Shared board',
    offline: true,
    href: '/games/hot-and-cold',
  },
];

import type { Href } from 'expo-router';
import {
  AudioLines,
  Clapperboard,
  Contact,
  Languages,
  Link,
  ListOrdered,
  Mic,
  Music,
  PencilLine,
  Piano,
  Puzzle,
  Radio,
  ScrollText,
  Shapes,
  Shuffle,
  Smile,
  Sparkles,
  Thermometer,
  type LucideIcon,
} from 'lucide-react-native';

export type GameGroup = 'movie' | 'music' | 'buff';

/** Hub sections, in display order. */
export const GROUPS: { id: GameGroup; title: string; blurb: string }[] = [
  { id: 'movie', title: 'Guess the movie', blurb: 'Emojis, posters, stars and scrambled titles' },
  { id: 'music', title: 'Music round', blurb: 'Songs, singers and composers' },
  { id: 'buff', title: 'Film buffs', blurb: 'For the ones who know every release date' },
];

export type GameInfo = {
  slug: string;
  /** Small glyph on the hub card. */
  icon: LucideIcon;
  group: GameGroup;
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
    icon: Smile,
    group: 'movie',
    name: 'Emoji Talkies',
    tagline: "A Telugu movie, told in emojis. Name it fast: it's worth 100 at the start and slides as the clock runs.",
    meta: 'Teams · 45 s',
    offline: true,
    href: '/games/emoji-talkies',
  },
  {
    slug: 'jumble-rumble',
    icon: Shuffle,
    group: 'movie',
    name: 'Jumble Rumble',
    tagline: 'Unscramble a Telugu movie title against the clock. Miss it, and the next team gets a steal.',
    meta: 'Letter tiles · steals',
    offline: true,
    href: '/games/jumble-rumble',
  },
  {
    slug: 'release-ladder',
    icon: ListOrdered,
    group: 'buff',
    name: 'Release Ladder',
    tagline: 'Which came first? Drag a handful of Telugu movies into release order. 10 a rung, +20 for a perfect ladder.',
    meta: 'Release order',
    offline: true,
    href: '/games/release-ladder',
  },
  {
    slug: 'fill-the-film',
    icon: PencilLine,
    group: 'movie',
    name: 'Fill the Film',
    tagline:
      'Every team works down its own list of Telugu movie blanks. Guess right to go again; ask for a letter or clue and the turn passes.',
    meta: 'Chained titles',
    offline: true,
    href: '/games/fill-the-film',
  },
  {
    slug: 'guess-the-song',
    icon: Music,
    group: 'music',
    name: 'Guess the Song',
    tagline: 'Every team gets its own hidden song title. Call letters, guard your 3 lives, and name it early: every letter costs 10.',
    meta: '3 lives',
    offline: true,
    href: '/games/guess-the-song',
  },
  {
    slug: 'tune-in',
    icon: Radio,
    group: 'music',
    name: 'Tune In',
    tagline: 'Play and pause a 30-second song clip, then name the Telugu movie. Guess within 5 seconds for 100.',
    meta: '30 s clips',
    offline: false,
    href: '/games/tune-in',
  },
  {
    slug: 'music-director',
    icon: Piano,
    group: 'music',
    name: 'Music Director',
    tagline: 'Just listen: no song name, no movie. Pick the music director from four. Quick answers score more.',
    meta: 'Pick from 4',
    offline: false,
    href: '/games/music-director',
  },
  {
    slug: 'name-the-singer',
    icon: Mic,
    group: 'music',
    name: 'Name the Singer',
    tagline: 'Hear the voice, pick the playback singer from four. Sid Sriram or Anurag Kulkarni?',
    meta: 'Pick from 4',
    offline: false,
    href: '/games/name-the-singer',
  },
  {
    slug: 'poster-puzzle',
    icon: Puzzle,
    group: 'movie',
    name: 'Poster Puzzle',
    tagline: 'Name the movie from a shuffled, blurred poster. Guess early for 100, or wait for it to clear for 50.',
    meta: 'Needs internet',
    offline: false,
    href: '/games/poster-puzzle',
  },
  {
    slug: 'hot-and-cold',
    icon: Thermometer,
    group: 'buff',
    name: 'Hot & Cold',
    tagline: 'Hunt down a secret Telugu movie. Every guess gets a temperature from shared cast, director and music.',
    meta: 'Shared board',
    offline: true,
    href: '/games/hot-and-cold',
  },
  {
    slug: 'star-pair',
    icon: Sparkles,
    group: 'movie',
    name: 'Star Pair',
    tagline: 'Two actors, one Telugu movie. Name it, or call in more stars and clues for fewer points.',
    meta: 'Teams · steal',
    offline: true,
    href: '/games/star-pair',
  },
  {
    slug: 'directors-cut',
    icon: Clapperboard,
    group: 'movie',
    name: "Director's Cut",
    tagline: 'A director and one star. Name their movie, or bring in the lead for fewer points.',
    meta: 'Teams · steal',
    offline: true,
    href: '/games/directors-cut',
  },
  {
    slug: 'missing-link',
    icon: Link,
    group: 'buff',
    name: 'Missing Link',
    tagline: 'Three movies, one person in common. Name the actor, director or music director who links them.',
    meta: 'Teams · steal',
    offline: true,
    href: '/games/missing-link',
  },
  {
    slug: 'lost-in-translation',
    icon: Languages,
    group: 'movie',
    name: 'Lost in Translation',
    tagline: 'A Telugu title in plain English. Shout the original before the clock runs out.',
    meta: 'Say it out loud',
    offline: true,
    href: '/games/lost-in-translation',
  },
  {
    slug: 'hum-it',
    icon: AudioLines,
    group: 'music',
    name: 'Hum It',
    tagline: 'One player hums a Telugu film song, no words. The team shouts guesses, and the other teams can steal.',
    meta: 'Same room · steals',
    offline: true,
    href: '/games/hum-it',
  },
  {
    slug: 'odd-one-out',
    icon: Shapes,
    group: 'buff',
    name: 'Odd One Out',
    tagline: 'Four Telugu movies: three share a director, composer or star. Tap the odd one, then name the link.',
    meta: 'Tap, then name',
    offline: true,
    href: '/games/odd-one-out',
  },
  {
    slug: 'the-gist',
    icon: ScrollText,
    group: 'movie',
    name: 'The Gist',
    tagline: "Read how a Telugu movie's story begins and name the film. Read on, or ask who's starring, for fewer points.",
    meta: 'Teams · steal',
    offline: true,
    href: '/games/the-gist',
  },
  {
    slug: 'cast-list',
    icon: Contact,
    group: 'movie',
    name: 'Cast List',
    tagline: 'Character names from a Telugu movie, one at a time. Name the film on the first one for 100.',
    meta: 'Teams · steal',
    offline: true,
    href: '/games/cast-list',
  },
];

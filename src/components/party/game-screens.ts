import type { ComponentType } from 'react';

import { GAMES, type GameInfo } from '@/games/registry';

import CastList from '@/app/games/cast-list';
import DirectorsCut from '@/app/games/directors-cut';
import EmojiTalkies from '@/app/games/emoji-talkies';
import FillTheFilm from '@/app/games/fill-the-film';
import GuessTheSong from '@/app/games/guess-the-song';
import HotAndCold from '@/app/games/hot-and-cold';
import JumbleRumble from '@/app/games/jumble-rumble';
import LostInTranslation from '@/app/games/lost-in-translation';
import MissingLink from '@/app/games/missing-link';
import MusicDirector from '@/app/games/music-director';
import NameTheSinger from '@/app/games/name-the-singer';
import OddOneOut from '@/app/games/odd-one-out';
import PosterPuzzle from '@/app/games/poster-puzzle';
import ReleaseLadder from '@/app/games/release-ladder';
import StarPair from '@/app/games/star-pair';
import TheGist from '@/app/games/the-gist';
import TuneIn from '@/app/games/tune-in';

/** A party game's name, icon and group, from the hub. */
export const gameInfo = (slug: string): GameInfo => GAMES.find((g) => g.slug === slug) ?? GAMES[0];

/** The games' own screens, played as they are inside a party round. */
export const GAME_SCREENS: Record<string, ComponentType> = {
  'emoji-talkies': EmojiTalkies,
  'jumble-rumble': JumbleRumble,
  'release-ladder': ReleaseLadder,
  'fill-the-film': FillTheFilm,
  'guess-the-song': GuessTheSong,
  'tune-in': TuneIn,
  'music-director': MusicDirector,
  'name-the-singer': NameTheSinger,
  'poster-puzzle': PosterPuzzle,
  'hot-and-cold': HotAndCold,
  'star-pair': StarPair,
  'directors-cut': DirectorsCut,
  'missing-link': MissingLink,
  'lost-in-translation': LostInTranslation,
  'odd-one-out': OddOneOut,
  'the-gist': TheGist,
  'cast-list': CastList,
};

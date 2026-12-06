# ReelRiot

Telugu movie party games for phones: pass the phone, start the riot. Built with Expo (SDK 58) and Expo Router.
The game rules live in [MOVIE_GAMES_SPEC.md](MOVIE_GAMES_SPEC.md).

## Run it

```bash
npm install
npx expo start        # scan the QR code with Expo Go, or press a / i / w
npm test              # engine + helper unit tests (node:test via tsx)
npm run typecheck
npx expo lint
```

## Layout

| Path | What's there |
|------|--------------|
| `src/app/` | Routes: `index.tsx` is the hub, `games/<slug>.tsx` is one screen per game |
| `src/games/<slug>/engine.ts` | Each game's pure `reducer(state, action)`; randomness and time arrive on actions |
| `src/games/registry.ts` | Hub cards (name, tagline, route) |
| `src/components/ui/` | Text, Button, Screen, Segmented, Sheet, Toast |
| `src/components/game/` | Team setup, ready card, turn timer and clock hook, scoreboard, clue picker, results |
| `src/lib/` | Turn clock, title matcher, draw-without-repeat and seeded shuffle, teams, clues, persistence |
| `src/theme/tokens.ts` | The Night Show design tokens: colours, fonts, radii, spacing, touch sizes |
| `src/data/movie-games-data.json` | Game content. **Currently a small sample**: replace it with the real file |
| `src/data/*.json` snapshots | Wikidata snapshots, refreshed by `scripts/`: `wikidata-movies.json` (`npm run snapshot:movies`), `hotcold-pool.json` with cast, crew and genres (`npm run snapshot:hotcold`), `poster-pool.json` with Wikipedia poster URLs (`npm run snapshot:posters`, run after `snapshot:hotcold`) |

Poster Puzzle is the only game that needs internet: the poster images load from Wikimedia at play time.

## Design: Night Show

A dark cinema hall lit by marquee gold. Anton (poster-style caps) for headings, Manrope for everything else.
Team colours and feedback colours (right / wrong / steal) never share a hue with the accent.
Every right/wrong cue also comes with an icon and a vibration.

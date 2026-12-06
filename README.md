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
| `src/data/movie-games-data.json` | Hand-curated game content: songs (Guess the Song), singers, emoji movies, Fill the Film lists |
| `src/data/*.json` snapshots | Wikidata snapshots, refreshed by `scripts/`: `wikidata-movies.json` (`npm run snapshot:movies`), `hotcold-pool.json` with cast, crew and genres (`npm run snapshot:hotcold`), `poster-pool.json` with Wikipedia poster URLs (`npm run snapshot:posters`, run after `snapshot:hotcold`), `songs.json` with real soundtrack tracks from iTunes plus each film's composer from Wikidata (`npm run snapshot:songs`, run after `snapshot:hotcold`; iTunes allows ~20 searches a minute, so a full run takes about 40 minutes, and responses are cached for reruns), `translation-pool.json` with literal English translations of Telugu titles taken from each film's English Wikipedia article (`npm run snapshot:translations`, run after `snapshot:hotcold`) |

Poster Puzzle, Tune In, Music Director and Name the Singer need internet: posters load from Wikimedia and 30-second clips stream from iTunes at play time.

## Sign-in (optional)

Players can sign in with a one-time code sent to their email, through [Supabase Auth](https://supabase.com/docs/guides/auth/auth-email-passwordless). It's optional: every game works without an account.

After the intro, the app asks for a name (stored on the phone), with **Sign in with email** as the other choice. The avatar beside the home title opens the account page: guests can sign in there, signed-in players see their account and can sign out, and anyone can change their name. When signed in, the name is also saved on the account (Supabase user metadata, `username`), so it comes back on a new phone. Without keys, development builds use **demo mode** so the flow can be tried: any email works, no email is sent, and the code is `123456` (the demo account is kept on the phone). Release builds without keys hide sign-in instead.

To turn it on:

1. Create a Supabase project. Copy `.env.example` to `.env.local` (git-ignored) and fill in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the dashboard's **Connect** dialog. Only the publishable key goes in the app, never a secret key.
2. In **Authentication → Emails → Magic Link**, edit the template so it sends a code: include `{{ .Token }}`, for example `<p>Your ReelRiot code: {{ .Token }}</p>`. By default Supabase emails a link, which the app can't use.
3. Restart `npx expo start` so the new env values are picked up.

Supabase's built-in email sender is limited to a few emails an hour and meant for testing; set up custom SMTP (Authentication → Emails → SMTP settings) before real players use it. The code lives in `src/lib/supabase.ts` (client), `src/lib/auth.ts` (helpers), `src/components/auth/` (session provider, home-screen account button) and `src/app/sign-in.tsx`.

## Design: Night Show

A dark cinema hall with a curtain-coral accent (#FF6F59) and pastel team colours. Anton (poster-style caps) for headings, Manrope for everything else.
Team colours and feedback colours (right / wrong / steal) never share a hue with the accent.
Every right/wrong cue also comes with an icon and a vibration.

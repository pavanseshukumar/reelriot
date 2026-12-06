# Telugu Movie Party Games: spec for an Expo rebuild

This document describes every movie-themed game in **GameAdda**, a Next.js web app of pass-the-phone party games. It is written so that someone (or a coding agent) can rebuild the games in a new **Expo / React Native** app without seeing the original code.

It comes with **`movie-games-data.json`**, the hand-curated content: movie lists, emoji puzzles, songs, clue cards and sound-alikes. Ship that JSON in the app as-is. Section 3 says which game uses which key.

Every number in this document (points, timers, costs) is the value the web app uses today. Keep them unless you mean to rebalance.

---

## 0. The games at a glance

| # | Game | One-line idea | Content source |
|---|------|---------------|----------------|
| 1 | **Jumble Rumble** | Unscramble a movie title from letter tiles against the clock | `movies` + Wikidata |
| 2 | **Poster Puzzle** | Name the movie from a shuffled, blurred poster that clears over time | Wikidata + Wikipedia poster images |
| 3 | **Hot & Cold** | Find a secret movie; every guess gets a "temperature" based on shared cast, director, music, year | Wikidata (films + people) |
| 4 | **Emoji Talkies** | A movie told in emojis; type the title, quick answers score more | `emojiMovies` |
| 5 | **Release Ladder** | Drag 4–6 movies into release order | `movies` + Wikidata |
| 6 | **Fill the Film** | Each team works down a chain of blanked-out titles (each starts with the last letter of the one before) | `movies` + `fillTheFilmExtraMovies` + Wikidata |
| 7 | **Guess the Telugu Song** | Hangman-style: call letters to uncover a film-song title, with 3 lives | `songs` |
| 8 | **Tune In** | Hear a 30 s song clip; name the movie. Less heard = more points | `songs` + iTunes previews |
| 9 | **Music Director** | Hear a clip; pick the composer from 4 | `songs` + iTunes previews |
| 10 | **Name the Singer** | Hear a clip; pick the playback singer from 4 | `songs` + iTunes previews + `singers` |
| 11 | **Song Story** | A song described in English, 3 clues revealed one by one; say it out loud | `songStoryCards` |
| 12 | **Meme Dialogue** | When a meme gets used, then the scene, then who says it; say the famous dialogue | `memeDialogueCards` |

Party games that also include a **movie deck** (Section 6): Frozen Brains (sound-alikes), Head Rush (phone on forehead), Imposter, Hangman, Pictionary.

---

## 1. Shared foundations (build these first)

Every game is built from the same parts. Build them once and reuse them.

### 1.1 Players: Solo or Teams

- The setup screen has a **Solo / Teams** switch.
  - **Solo**: exactly one player (default name "You"). There's no steal and no passing the turn.
  - **Teams**: 2–6 teams, each with an editable name.
- Default team names (each starts with a different letter, because avatars show only the first letter): `Biryani Bandits, Mirchi Mavericks, Climax Kings, Tollywood Tigers, Gongura Gang, Interval Bangers`.
- Team colours, in order: `#8b5cf6 #ec4899 #f59e0b #06b6d4 #3b82f6 #f97316`. Green and red are kept for right/wrong feedback, so teams never use them.
- Text on a team-colour fill: pick dark ink (`#16120a`) when the colour's relative luminance is above 0.3, otherwise white.
- A team is `{ id, name, color, score }`. Ranking: score descending, ties keep the original order.
- **New game** keeps the team names and resets scores to 0, so the same group can replay quickly.

### 1.2 Two turn patterns

**A. "Round passes with a steal"** (Jumble Rumble, Poster Puzzle, Emoji Talkies, Tune In, Frozen Brains):
- Each round has one puzzle. The round's starting team plays first.
- If they fail (time up, or a wrong submit in Jumble Rumble), the **next team gets ONE steal**: half the time (rounded up), and the points are counted fresh on the steal's own clock, then halved. Clues the first team bought don't count against the stealing team: they're hidden again, and the stealing team can buy its own.
- If the steal fails too, the round ends unsolved. The turn never passes more than once.
- Solo: a failed try ends the round.
- The starting team rotates every round.

**B. "Every team plays its own item each round"** (Guess the Song, Music quizzes, Song Story, Meme Dialogue, Hangman, Release Ladder):
- Every round, each team plays once, always in the same order (Team 1, Team 2, …). The next round carries on from the team after the last one that played, so with 2 teams nobody ever plays twice in a row.

### 1.3 Turn clock

- Turn states: `ready → running ⇄ paused`. A **Ready card** comes before every timed turn. It says who's up ("Round 2" or "Steal chance"), shows a hint of the puzzle that doesn't give it away, and has a big **Start** button that starts the clock. This is what makes pass-the-phone work: the puzzle stays hidden until the right team taps Start.
- Store `endsAt` (an absolute timestamp) while running and `remainingMs` while paused. Never count seconds down with a ticking counter.
- **Pause automatically** when the app goes to the background (use React Native's `AppState`). A game restored from storage while its timer was running comes back **paused**.
- Allow a 300 ms grace window: a guess made at 0.1 s left must not lose to a slightly late timer. A `TIME_UP` that fires more than 300 ms early is ignored.
- For "the team didn't act in time" timers (Guess the Song, Fill the Film), the timeout action carries the event sequence number the timer was started from. If anything newer has happened since, ignore the timeout.

### 1.4 Pure reducers (strongly recommended)

Each game is a pure `reducer(state, action)` plus `createInitialState()`. Anything random or time-based comes in **on the action**, never from inside the reducer: `{ type: "GUESS", title, now: Date.now() }`, `{ type: "NEXT_ROUND", seed: Math.random() }`. Network data such as the movie pool or a poster URL also arrives on the action. This keeps engines testable and makes restoring a saved game trivial.

The common phases are `setup → playing ⇄ roundOver → finished`. **End game** is allowed from playing or roundOver and goes to a final results screen (podium, confetti, a per-round breakdown).

Every state carries `lastEvent: { seq, type, ... }`. The UI turns each new event into a toast or haptic, for example `wrong` → "Not 'Pokiri'. Keep guessing!", `timeout` with a steal → "Time's up! <Team> can steal", `movies-recycled` → "All movies played. Reshuffling the list".

### 1.5 Persistence

Save each game's state to storage on every change (AsyncStorage or MMKV in Expo), under its own key with a `version` number. On load: drop saves with the wrong version, run `migrate`, then `validate`, and fall back to a fresh state if validation fails. Don't save `lastEvent`. Also keep **used item ids** across games, so the next game deals fresh items.

### 1.6 Draw without repeats

```js
// random in [0,1) comes from the action. avoidId = the current item, so a reshuffle never repeats it at once.
function drawWithoutRepeat(allIds, usedIds, random, avoidId = null) {
  let used = usedIds.filter((id) => allIds.includes(id));
  let available = allIds.filter((id) => !used.includes(id));
  let recycled = false;
  if (available.length === 0) {
    recycled = true; used = [];
    available = allIds.length > 1 ? allIds.filter((id) => id !== avoidId) : allIds;
  }
  const id = available[Math.min(available.length - 1, Math.floor(random * available.length))];
  return { id, usedIds: id ? [...used, id] : used, recycled };
}
```

Seeded shuffle: a mulberry32 PRNG with a Fisher–Yates shuffle, plus `shuffleChanged`, which never returns the original order when another order exists (so a jumble is never already solved).

### 1.7 Judging a typed movie title (important)

Telugu titles have no single English spelling ("Baahubali"/"Bahubali", "Geethanjali"/"Geetanjali", "Siva"/"Shiva"). Use this matcher everywhere a movie title is typed (Poster Puzzle, Emoji Talkies, Tune In). It accepts the title, its aliases, and the part before a colon ("Baahubali: The Beginning" → "Baahubali").

```js
export function titleKey(text) {
  return String(text ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
}
function phoneticKey(text) {
  return titleKey(text).replace(/ee/g, "i").replace(/oo/g, "u")
    .replace(/(?<=.)h/g, "")   // drop aspirate h (not a leading h)
    .replace(/w/g, "v").replace(/(.)\1+/g, "$1"); // squeeze doubles
}
function editDistance(a, b) { /* standard Levenshtein */ }
const allowedTypos = (len) => (len >= 10 ? 2 : len >= 5 ? 1 : 0);

export function acceptedTitles(movie) {
  const titles = [movie.title, ...(movie.aliases ?? [])];
  const heads = titles.map((t) => t.split(":")[0]).filter((h) => titleKey(h).length >= 4);
  return [...new Set([...titles, ...heads])];
}
export function isGuessCorrect(movie, guess) {
  const plain = titleKey(guess);
  if (!movie || plain.length < 2) return false;
  const titles = acceptedTitles(movie);
  if (titles.some((t) => titleKey(t) === plain)) return true; // needed for "RRR" → "r"
  const typed = phoneticKey(guess);
  return titles.some((t) => {
    const answer = phoneticKey(t);
    return answer && (typed === answer ||
      editDistance(typed, answer) <= allowedTypos(Math.min(typed.length, answer.length)));
  });
}
```

Exceptions: **Fill the Film** wants the exact spelling (letters only; case, spaces and punctuation ignored), because the title is laid out in blanks. **Guess the Song** and the clue cards use their own simpler rules, described in their sections.

Cleaning titles that come from outside sources: strip a trailing `(2008 film)`, remove accents, collapse spaces, and reject the title unless it is plain Latin text with at least 2 letters: `/^[A-Za-z0-9\s:'’.,!?&-]+$/`.

### 1.8 The movie clue picker

Movie records can carry optional `year` (number), `lead`, `director` and `music` (display strings). When a team asks for a hint, **they pick which clue to buy** from a sheet with four rows: Year ("When it came out"), Starring ("Who's in it"), Director ("Who directed it") and Music ("Who scored it"). Rows are disabled when the movie lacks that detail or the clue was already shown. Each game sets its own price per clue.

---

## 2. Data sources

### 2.1 Bundled data (`movie-games-data.json`)

| Key | Shape | Used by |
|-----|-------|---------|
| `movies` | `{ id, title, year, lead, director, music }` | Jumble Rumble, Release Ladder, Fill the Film, Head Rush ("Telugu Movies" and "Tollywood Stars" decks) |
| `fillTheFilmExtraMovies` | same | Fill the Film (titles chosen for their first and last letters, so chains can be built offline) |
| `emojiMovies` | `{ id, title, year, lead, director?, music?, emoji: "☂️ 👑", aliases? }`; emoji are space-separated, one tile each | Emoji Talkies |
| `songs` | `{ id, title, movie, year, composer, aliases[] }`: Telugu film songs, 2000–2025 | Guess the Song, Tune In, Music Director, Name the Singer |
| `singers` | string[]: well-known Telugu playback singers | Name the Singer (wrong options) |
| `songStoryCards` | `{ id, answer, movie, year, clues: [3] }` | Song Story |
| `memeDialogueCards` | same shape | Meme Dialogue |
| `soundAlikeMoviePuzzles` | `{ id, clue, answer, aliases, category, difficulty }` | Frozen Brains (movie deck) |
| `worldMovieWords` | `{ id, text, category, difficulty, tags }` | Pictionary, Hangman, Imposter, Head Rush ("World Movies") |
| `teams` | default names and colours | setup |

Content notes from the original authors:
- The **Song Story** clues are original English descriptions. They are deliberately **not** lyrics or lyric translations, which are copyrighted; keep it that way when you add cards.
- **Meme Dialogue** has no images, because meme templates are stills of real actors. Each meme is a described scene.
- Song metadata was compiled from general knowledge. Spot-check composers and years before adding more.

### 2.2 Wikidata (free, no key): bigger movie pools

The endpoint is `https://query.wikidata.org/sparql`. Send `Accept: application/sparql-results+json` and a descriptive `User-Agent`, because Wikidata asks automated clients to identify themselves. Telugu films are `wdt:P364 wd:Q8097` (original language Telugu) with `wdt:P31 wd:Q11424` (instance of film). The number of sitelinks (how many Wikipedias cover the film) works as a fame filter.

**General pool** (Jumble Rumble, Release Ladder, Fill the Film), with sitelinks ≥ 4:

```sparql
SELECT ?film ?title (MIN(?date) AS ?released) (GROUP_CONCAT(DISTINCT ?castName; separator="|") AS ?cast)
  (GROUP_CONCAT(DISTINCT ?directorName; separator="|") AS ?directors)
  (GROUP_CONCAT(DISTINCT ?composerName; separator="|") AS ?composers) WHERE {
  ?film wdt:P364 wd:Q8097 ; wdt:P31 wd:Q11424 ; wikibase:sitelinks ?sitelinks .
  FILTER(?sitelinks >= 4)
  ?film rdfs:label ?title . FILTER(LANG(?title) = "en")
  OPTIONAL { ?film wdt:P577 ?date }
  OPTIONAL { ?film wdt:P161 ?castItem . ?castItem rdfs:label ?castName . FILTER(LANG(?castName) = "en") }
  OPTIONAL { ?film wdt:P57 ?directorItem . ?directorItem rdfs:label ?directorName . FILTER(LANG(?directorName) = "en") }
  OPTIONAL { ?film wdt:P86 ?composerItem . ?composerItem rdfs:label ?composerName . FILTER(LANG(?composerName) = "en") }
} GROUP BY ?film ?title
```

Map each row to `{ id: "wd-<Qid>", title (cleaned), year, lead: first 2 cast joined " & ", director: first 2, music: first 2 }`. Wikidata keeps cast unordered, so `lead` really means "featuring". **Merge** with the bundled `movies`, keeping the first copy of each title (dedupe on the uppercase letters of the title). The bundled list goes first, so its hand-written clues win. If the fetch fails, play with the bundled list alone.

**Tile-playable titles** (Jumble Rumble and Fill the Film): uppercase, strip everything except A–Z and spaces; at most 4 words, 3–22 letters.

**Poster pool** (Poster Puzzle): same as the general pool, plus `?article schema:about ?film ; schema:isPartOf <https://en.wikipedia.org/> .` to get the English Wikipedia article, and `OPTIONAL { ?film skos:altLabel ?alias . FILTER(LANG(?alias) = "en") }` for other spellings. Keep only films from **2000 onwards**, because those are the posters today's players have seen. The cleaned article name is also an alias ("Julayi" for "Julai"). Keep up to 6 aliases.

**Hot & Cold pool**: five small queries instead of one big join, which would time out. All of them use `FILTER(?links >= 2)`:
- films: `?film ?title ?links (MIN(?date) AS ?released) (GROUP_CONCAT(DISTINCT ?alias...) AS ?aliases)`
- then one query per relation: `SELECT ?film ?p ?name WHERE { <films> ?film wdt:PROP ?p . ?p rdfs:label ?name . FILTER(LANG(?name)="en") }` for cast `P161`, director `P57`, composer `P86` and genre `P136`. Genre names drop a trailing " film" and are lower-cased.
- Compact result (about 250 KB): `people: { qid: name }` and `movies: [{ id: qid, title, year?, aliases?, links, d: qid[], c: qid[], m: qid[], g: string[] }]`.
- Cast **billing order** (for the "Starring" hint) comes from `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=<Qid>&props=claims&format=json` → `entities[Qid].claims.P161[].mainsnak.datavalue.value.id`. Editors list the lead first.

### 2.3 Wikipedia posters

```
https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1
  &prop=pageimages&piprop=thumbnail&pithumbsize=480&pilicense=any&titles=<article>
```

The poster is at `query.pages[0].thumbnail.source`. `pilicense=any` is needed because film posters are non-free images. Accept only `upload.wikimedia.org` URLs. Look up **one poster per round**, not all at once, because Wikipedia rate-limits bulk lookups. Skip films with no poster for the rest of the session, try up to 6 films, and **prefetch the image** before dealing the round.

### 2.4 iTunes Search (free, no key): 30-second song previews

`https://itunes.apple.com/search?term=<title movie>&country=IN&media=music&entity=song&limit=20`

iTunes lists many remixes, lofi uploads and dubbed versions, so **score the results** and keep the best one that scores above 0:
- Track name (with `(From "…")` and bracketed notes removed, compacted to a–z0–9): an exact match with the title or an alias scores 10; a match after squeezing doubled letters ("Soo Cute"/"So Cute") scores 8; a prefix match scores 5; anything else is rejected.
- The film must match the album or the `From "Movie"` note: the full movie name adds 4, the head before `: - – (` adds 3, and anything else is rejected. Same-named songs from other films are common.
- `soundtrack` in the album name adds 2. `remix|lo-?fi|reprise|version|cover|instrumental|karaoke|slowed|reverb|unplugged|mashup|8d|jukebox` subtracts 8. `tamil|hindi|malayalam|kannada` subtracts 5. Having a `previewUrl` adds 1.
- If nothing matches, search again with the title alone.
- Result: `{ found, artist, album, artworkUrl (artworkUrl100 with "/100x100bb." swapped for "/600x600bb."), previewUrl, trackUrl }`.
- The limit is roughly **20 searches per minute per IP**. Cache the results for days.

### 2.5 Where to run the network calls in Expo

The web app runs these through its own server routes, which cache them for days. In Expo, pick one of these:
1. **Recommended: a snapshot script.** A Node script runs the Wikidata queries and the iTunes and poster lookups, and writes JSON. Bundle it with the app, or host it on any static host and refresh it weekly. The app then works offline and never hits rate limits.
2. Call the APIs **directly from the device**. Native apps aren't subject to browser CORS. Cache the results in storage with a TTL. This is fine for Wikidata pools; iTunes needs caching per song.
3. A small backend (Expo Router API routes, or any server) that proxies and caches, mirroring the web app.

---

## 3. The games

Below, "steal" means the rule in §1.2A, and "clue picker" means §1.8.

### 3.1 Jumble Rumble: unscramble the title

- **Idea:** A movie title is broken into shuffled letter tiles. The active team taps tiles into answer slots, grouped by word, before the timer ends.
- **Setup:** turn length 30 / **45** / 60 / 90 s.
- **Play:** tap a tile to place it in the next empty slot; tap a slot to remove its tile; Backspace; Clear; Shuffle. Hardware keyboard letters also work. **Submit** only works when every slot is full. A wrong submit ends the try, and the next team steals.
- **Hints** (at most 4 per round, each costing 20 from the base):
  - Buy a clue (clue picker).
  - **Reveal a letter**: locks the next unlocked slot with its correct letter, borrowing the tile from another slot if needed. It always leaves at least 2 letters for the team.
- **Scoring:** `max(20, 100 − hints×20) + seconds left` (the speed bonus).
  - Steal: half the time, and points = `round((base + speedBonus) × 0.5)`. Only the stealing team's own hints count. The speed bonus is scaled to the full turn, so answering instantly is still worth the whole turn's seconds before halving.
- **Round end:** solved, unsolved (the steal failed too), or revealed (the host gives up). Then the reveal screen shows the title and points.

### 3.2 Poster Puzzle: shuffled, blurred poster

- **Idea:** A movie poster is cut into a **4×5 grid of tiles that are swapped around** and blurred. It sharpens partway through the turn. The team types guesses; wrong guesses cost nothing but time.
- **Setup:** turn length 30 / **45** / 60 s.
- **Reveal stages** (2): stage 0 is fully scrambled (0% of tiles in place) with heavy blur (radius about 1.4% of the poster width); stage 1 has 50% of tiles back in place with blur about 1% of the width. The stage changes at the halfway point of the first team's timer. Scramble the tiles with a seeded RNG keyed on the movie id, so the layout is the same on every render. Animate the change.
- **Points:** `max(5, STAGE_POINTS[stage] − clues×15)` with `STAGE_POINTS = [100, 50]`.
  - Steal: always shown on the sharpest stage, with half the time. Points are scored on the steal's own clock (100, dropping to 50 halfway through the steal), minus the steal team's own clues, then halved (minimum 5). In effect that's 50, then 25.
- **Extras:** keep the last 12 wrong guesses on screen so teams don't repeat them. The host can **swap the poster** before the turn starts (if it didn't load, or it's a dud).
- **Needs network.** There's no offline mode: without Wikimedia there are no posters.

### 3.3 Hot & Cold: find the secret movie

- **Idea:** Each round hides a secret Telugu movie. Teams take turns guessing **any** Telugu movie from a search box with autocomplete. Every guess lands on one **shared board** with a temperature from 0 to 100 and "clue chips" showing what it shares with the secret (director, composer, actors, genres, year difference, e.g. "secret is 3 years newer"). Teams build on each other's guesses, and whoever names the secret takes the pot.
- **Setup:** turn length 20 / **30** / 45 s.
- **Secrets** come from the pool, filtered to well-known films: year ≥ 2000, sitelinks ≥ 4, at least 1 director and at least 2 cast. Any film in the pool (sitelinks ≥ 2) can be **guessed**.
- **Temperature** (0–99; 100 means the secret itself):
  - director shared: **+30**
  - cast: each shared actor adds `2 + 22 × rarity`, capped at **40** in total. Rarity is `1 − ln(count)/ln(maxCount)` across the pool, so sharing Brahmanandam (hundreds of films) is worth little and sharing a lead pair is worth a lot.
  - composer shared: **+12**
  - year: `12 × max(0, 1 − |yearDiff| / 8)`
  - genre: each shared genre adds `1 + 5 × rarity`, capped at **6**
  - Bands: 0 Freezing, 10 Cold, 25 Warm, 45 Hot, 70 Burning, 100 Found it.
- **Pot:** `max(20, 100 − 4 × guesses so far − 10 × hints bought)`.
- **Hints** (bought by the team, any order): decade ("the 2010s"), music by, directed by, starring. For the star, use the cast billing order (§2.2). Without it, pick the busiest actor with fewer than 120 films, since anyone above that is a character actor.
- **Turns:** a wrong guess passes the turn, and the next team's clock **starts immediately**. A timeout passes the turn with a **ready card** first, so an empty room doesn't spin forever. Guessing a movie already on the board just says so, and the team picks again on the same clock. Solo: a timeout reveals the movie and ends the round.
- **Search ranking:** an exact key match first, then prefix, then substring; better-known films (by sitelinks) first, then newer. Show 6 results.
- **Freeze the secret** with names and weights baked in, so a saved game can be scored without the pool.

### 3.4 Emoji Talkies: movie in emojis

- **Idea:** A movie spelled out in 2–6 emoji stickers, either from the title's meaning (Chatrapathi = ☂️ 👑) or from a famous scene (the baby held above the river in Baahubali). Type the title.
- **Setup:** turn length 30 / **45** / 60 s.
- **Worth** slides from **100 to 40** across the turn, in steps of 5 so the number doesn't flicker. Points = `max(10, worth − clues×20)`.
  - Steal: half the time, 50 sliding to 20 on its own clock, rounded to steps of 5, minimum 10.
- Clue picker, last 12 wrong guesses kept, and the host can skip to fresh emojis before the turn starts.
- **Answer check:** an exact match (ignoring case and punctuation) first, then `isGuessCorrect`.
- Every puzzle is bundled (`emojiMovies`), so this game works fully offline.

### 3.5 Release Ladder: which came first?

- **Idea:** The active team gets a handful of movies in shuffled order and **drags them into release order**, oldest at the top. Lock in, or the timer runs out, to reveal the years.
- **Setup:** ladder size 4 / **5** / 6; turn length 30 / **60** / 90 s or untimed; spread **easy** (≥ 5 years between any two movies), **medium** (≥ 2), or **hard** (≥ 1).
- **Dealing:** shuffle the dated pool (years 1930–2100), then pick greedily so every pair is at least the spread apart. Prefer movies not in the last 60 played; if that fails, allow recent ones; if that fails too, relax the spread to 1 (never allow a tie). Never deal a ladder that's already in order.
- **Scoring:** **10** per movie in its right spot, plus **20** for a perfect ladder.
- **Reveal:** show the years next to each rung, with a mark on every movie in its right spot.
- Pattern B: each team gets its own ladder each round.
- **Expo:** needs a drag-to-reorder list (for example `react-native-draggable-flatlist`, or Reanimated with Gesture Handler). Up/down buttons work as a fallback.

### 3.6 Fill the Film: chained blank titles

- **Idea:** Every team gets **its own list** of movie titles from 2000 onwards, shown as blanks. The list is **chained**: each title starts with the last letter of the one before (Magadheer**a** → **A**rya → …). Each title starts with its first letter and one random other letter showing; titles of 3 letters or fewer show only the first.
- **Setup:** list size 6 / **8** / 10; turn timer untimed / 30 / **45** / 60 s. The timer restarts after every right answer.
- **On its turn,** a team can only play the **first unsolved** movie on its list:
  - **Guess**, typed straight into the blanks. The spelling must be exact (letters only). Right: earn points, open the next movie, and **keep the turn**. Wrong: the guess is recorded on the movie for everyone to see, and the turn passes.
  - **Ask for a letter.** The team picks which blank to reveal, and at least 1 blank always stays hidden.
  - **Ask for a clue** (clue picker).
  - **Give up** on the movie: 0 points, the title is shown, and the next movie opens.
  - A letter, clue or give-up is **shown to everyone first**; then **Continue** passes the turn.
- **Points:** `max(10, 10 × letters still hidden)` when solved. The **first team to clear its list gets +30**. Finished teams are skipped, and the game ends when every list is done.
- **Chain building:** a depth-first search over movies indexed by first letter, with a 40,000-step budget. Try the full length for every team (no movie shared between teams), then shrink the length down to 3. If nothing chains at all, deal plain unchained lists. Remember recently dealt ids so the next game is fresh.

### 3.7 Guess the Telugu Song: hangman for song titles

- **Idea:** Every team gets **its own hidden song title** each round (pattern B). The clues shown are the **movie, year and composer**. The movie is hidden when it shares a word of 3+ letters with the title, e.g. "Dookudu" for "Nee Dookudu". Teams call letters from an on-screen keyboard, or type the full title.
- **Lives:** 3 per song. A missed letter, a wrong title guess, or **15 s without acting** costs a life. Losing the last life gives a **last chance**: letters lock, and one title guess decides the song.
- **Points:** `max(10, 100 − 10 × letters called)`. Every letter counts, hit or miss. Solving by typing the title, or by uncovering every letter, scores that worth. Failing or a host reveal scores 0.
- **Title match:** case-insensitive, ignoring punctuation and extra spaces, against the title and its aliases.
- **After a song:** show the title, the movie, and iTunes details (artwork, singers, a "listen" link) when available.

### 3.8 Tune In: name the movie from a clip

- **Idea:** The active team hears a **30 s iTunes preview** of a film song and can play and pause it freely while the turn clock runs. They type the **movie** (not the song). The less of the clip they've heard, the more it's worth.
- **Setup:** turn length 30 / **45** / 60 s.
- **Points by the furthest second heard:** ≤ 5 s → **100**, ≤ 10 s → **75**, ≤ 20 s → **50**, more → **25**. The one clue (the composer and year of the song) costs 15. Minimum 5.
  - Steal: the clip restarts from the top for the stealing team, and points are halved (50, 38, 25, 13).
- Report the playback position to the engine (`HEARD` with whole seconds). It only ever moves forward, so replaying the start doesn't lower it.
- Uses the movie-title matcher. The host can **swap the song** before the turn starts. Songs with no preview are skipped for the session (try up to 8).
- **Expo:** `expo-audio` (`useAudioPlayer(url)` and `useAudioPlayerStatus(player).currentTime`). Preload the clip before showing the ready card.

### 3.9 Music Director, and 3.10 Name the Singer: four-option quizzes

One engine serves both.
- **Idea:** **Listen only.** No song name and no movie are shown until the team answers. Pick the right answer from **4 options**.
- **Setup:** turn length 15 / **20** / 30 s. The clock starts when the team presses play.
- **Worth** slides from **100 to 50** across the timer (steps of 5). A wrong pick or a timeout scores 0. One pick only.
- Pattern B: each team gets one question per round.
- **Music Director:** the answer is the song's `composer`. The 3 wrong options are other composers that have at least 2 songs in the list. After answering, show "Sung by <iTunes artist>".
- **Name the Singer:** the answer is the **first singer** in the iTunes `artistName`, split on `, & / and feat. ft.`. Drop the composer, "Various Artists", "chorus" and "unknown". The 3 wrong options come from `singers`, excluding any name that shares a word with a real singer. Skip songs with no usable credit or no clip.
- Shuffle the option order. After answering, reveal the song title, the movie, the year and the artwork. Keep the last 200 used song ids.

### 3.11 Song Story, and 3.12 Meme Dialogue: three clues, say it out loud

One engine serves both, with a different deck.
- **Idea:** A card has **3 clues**, shown one at a time.
  - Song Story: (1) what happens in the song (scene and mood), (2) what the title means, (3) the movie, year and who made it.
  - Meme Dialogue: (1) when people use the meme, (2) the scene it comes from, (3) who says it, and the movie.
- The team **says the answer out loud**, taps **Show answer**, and the host marks **Got it** or **Missed**. It's an honour system, so there are no spelling fights over Telugu lines.
- **Points:** by clues shown when they got it: **100 / 70 / 40**. A timeout shows the answer and counts as a miss.
- **Setup:** turn length untimed / 30 / **45** / 60 s. Pattern B: one card per team per round. Cards can be skipped before the turn starts.

---

## 4. Party games with a movie deck (lighter priority)

These aren't movie games at heart, but they have movie content worth porting.

- **Frozen Brains (sound-alikes):** a clue made of real words that, said aloud fast, sounds like the answer ("PRAWN BUS" → Prabhas, "BAR WHO BALLY" → Baahubali). The movie deck is `soundAlikeMoviePuzzles` (easy/medium/hard). Type the answer, and wrong guesses don't end the try. Points: `max(10, 50 − hint×20) + seconds left`, with a steal at half time and half points. A pass or timeout gives the steal. Timer 20 / **30** / 45 / 60 s. Authoring rule: a clue must not share 4+ letters in a row with the answer's spelling, so only saying it aloud gives it away.
- **Head Rush (forehead guessing):** one player holds the phone to their forehead while the team shouts clues. They swipe right when they get it and left to pass. Decks: **Telugu Movies** (titles from `movies`), **Tollywood Stars** (unique names from the `lead` fields), World Movies, and others. Timer 30 / **60** / 90 s, 5 / **10** / 15 / 20 words per turn, 1 / 2 / **3** / 5 rounds; +1 per word. After a turn, the team can fix mis-swipes. Played **landscape**. In Expo, use `expo-screen-orientation`, and consider tilt gestures with `expo-sensors` (accelerometer) instead of swipes.
- **Imposter:** everyone sees the same secret word except the imposter(s). It has a "Movies" category. Pass the phone so each player can view their card, give one-word clues, discuss (timer off / 2 / **3** / 5 min), and vote. 3–12 players, with 2 imposters allowed from 6 players. Crew +2 if the imposter is caught and misses the word; imposter +2 if caught but they name the word; imposter +3 if they escape.
- **Hangman:** pattern B, each team gets its own word, and the category is the clue ("Movies" is one category). Six misses complete the figure. Points `max(10, 100 − 10 × letters called)`. Letter timer off / 10 / **15** / 30 s.
- **Pictionary Party:** draw on paper while the phone runs the board, dice, word cards and timer. It has a "Movies" category (`worldMovieWords`, which also has Tollywood and Bollywood entries).

---

## 5. Expo porting notes

| Web app | Expo equivalent |
|---------|-----------------|
| Next.js route per game | Expo Router: `app/games/<slug>.tsx`, plus a hub screen with a grid of game cards and an All / Solo filter |
| `localStorage` store | AsyncStorage or `react-native-mmkv`, same version / migrate / validate flow |
| `visibilitychange` pause | `AppState` change to `background` or `inactive` → dispatch `PAUSE` |
| `<audio>` previews | `expo-audio` |
| Blurred poster tiles | `expo-image` (has a `blurRadius` prop) clipped into a 4×5 grid of `View`s, each showing the poster offset to its source tile; animate with Reanimated |
| Drag to reorder | `react-native-draggable-flatlist`, or Gesture Handler with Reanimated |
| Fullscreen + landscape lock (Head Rush) | `expo-screen-orientation` |
| Toast + vibration feedback | `expo-haptics` (success, error, light impact on ticks) plus a small toast component |
| Confetti on results | `react-native-confetti-cannon`, or a Reanimated / Skia particle effect |
| Keep screen awake during a game | `expo-keep-awake` |
| Server routes for Wikidata, iTunes and posters | see §2.5 (snapshot JSON recommended) |

**Hub cards** (from the web app; reuse the taglines):
- Jumble Rumble: "Unscramble a Telugu movie title against the clock. Miss it, and the next team gets a steal."
- Poster Puzzle: "Name the movie from a shuffled, blurred poster. Guess early for 100, or wait for it to clear for 50."
- Hot & Cold: "Hunt down a secret Telugu movie. Every guess gets a temperature from shared cast, director and music."
- Emoji Talkies: "A Telugu movie, told in emojis. Name it fast: it's worth 100 at the start and slides as the clock runs."
- Release Ladder: "Which came first? Drag a handful of Telugu movies into release order. 10 a rung, +20 for a perfect ladder."
- Fill the Film: "Every team works down its own list of Telugu movie blanks. Guess right to go again; ask for a letter or clue and the turn passes."
- Guess the Song: "Every team gets its own hidden song title. Call letters, guard your 3 lives, and name it early: every letter costs 10." (The web app's hub tagline still says "for a 5× bonus", an older scoring rule. The rules above are the current ones.)
- Tune In: "Play and pause a 30-second song clip, then name the Telugu movie. Guess within 5 seconds for 100."
- Music Director: "Just listen: no song name, no movie. Pick the music director from four. Quick answers score more."
- Name the Singer: "Hear the voice, pick the playback singer from four. Sid Sriram or Anurag Kulkarni?"
- Song Story: "A Telugu film song described in English, one clue at a time. Name it on the first clue for 100."
- Meme Dialogue: "Read when the meme gets used, then say the famous Telugu movie dialogue out loud. Fewer clues, more points."

Each game in the web app has its own visual theme: Jumble Rumble a tabletop, Poster Puzzle a cinema marquee, Hot & Cold a thermal camera, Emoji Talkies stickers, Release Ladder a box office, Fill the Film newspaper listings, Guess the Song a songbook, Tune In a radio dial, Music Director a studio, Name the Singer a microphone, Song Story a cassette, Meme Dialogue meme style. You don't have to copy them, but one distinct look per game helps.

## 6. Suggested build order

1. Shared parts: team setup, ready card, turn clock with background pause, persistent reducer store, title matcher, clue picker, final results.
2. Offline games first: **Emoji Talkies**, **Song Story**, **Meme Dialogue**, **Jumble Rumble** (bundled list), **Release Ladder**, **Fill the Film**, **Guess the Song**.
3. Audio games: **Tune In**, **Music Director**, **Name the Singer** (iTunes lookup and cache).
4. Network-heavy games: **Poster Puzzle** (Wikidata and Wikipedia), **Hot & Cold** (Wikidata pool and temperature).
5. Party games with movie decks (§4).

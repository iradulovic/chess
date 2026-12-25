# Tabiya

A small chess site for coming back to the game: play, learn from the greats, and watch yourself improve.

- **Play the computer** at eight levels, plain or leaning toward the style of a great player. Stockfish runs in your browser.
- **Play a friend** by sending a link, live with clocks or slowly over days.
- **Review** every game: the moments that mattered, why, and a chance to try again from there.
- **The basics**: twelve short lessons on the board, from what the pieces are worth to checkmating with one rook, played out against the engine.
- **Learn** 21 openings from a coach who tells you the idea, what you get and what it costs, asks before showing, and can read aloud. They come back just before you forget them.
- **Lessons from 108 great games**: a reason for every move, and your turn at the big moments. Each opening links to games that used it, and back.
- **Whose chess is yours like?** After three games the site compares your habits with ten great players and suggests one to learn from.
- **Pick a player to learn from**, from Morphy to Carlsen. Openings, puzzles, model games and practice games follow their style.
- **Puzzles** at your level, about 6,700 of them.
- **See ahead**: hear two to four moves, keep the pieces still, and find the next move in your head.
- **Your own mistakes**: positions you got wrong come back as practice until you have solved each one four times.
- **Library** of more than 1,500 great games from 1851 to 2026. Watch them, or guess the winner's moves.
- **Progress**: ratings, results by colour and opening, blunders per game, days played.
- Six colour schemes and five piece sets.

## Run it

Needs Node 24.

```
npm install
npm run dev        # http://localhost:5173
```

Games are stored in a local database under `.wrangler/`.

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests, and the server in the real Workers runtime |
| `npm run build` | Typecheck and build |
| `npm run test:e2e` | Browser tests against the built site, including full games (run `npx playwright install chromium` once, and `npm run build` first) |
| `npm run calibrate` | Play the computer levels against each other to check their spacing |
| `npm run data` | Rebuild puzzles, openings and the library from their sources (see below) |
| `npm run deploy` | Deploy `main` to Cloudflare |

## How it is built

One Cloudflare Worker serves the site and the API.

| Path | |
| --- | --- |
| `src/` | React client. `board/` is the board, `lib/` the chess, engine and learning logic, `pages/` the screens |
| `worker/` | API (`index.ts`), sign-in (`auth.ts`), ratings in D1 (`db.ts`), and `game-room.ts`: one Durable Object per friend game, the only authority on its moves, clocks and result |
| `shared/` | Types, levels and Glicko-2, used by both sides |
| `scripts/` | Data building, calibration, deploy |

Results of computer games are replayed and judged on the server, but the opponent runs in the browser, so that rating is for your own use. Friend ratings only change through the game room.

## Ratings

Glicko-2, updated after every game, with separate ratings for computer games, friend games and puzzles. Everyone starts at 800. Numbers are this site's own scale, not FIDE's or chess.com's.

## Usernames without passwords

Anyone can play at once as a guest, remembered by a cookie. Taking a username gives a secret line, three pieces on three squares such as `knight f3, queen h5, rook d8`, which opens the account on another device. There are about 54 million lines, and an account accepts five wrong tries, then pauses for 15 minutes. Only a salted hash is stored. No email address, IP address or location is kept with a player, so a lost line can only be replaced from a browser that is still signed in.

## Who is online

`/online` lists players with a username who are on the site, with their ratings, and lets them challenge each other. One Durable Object (`worker/lobby.ts`) holds a sleeping WebSocket per open tab and stores nothing about them. A tab disconnects after two minutes in the background or ten without use. Anyone can hide in Settings.

## Rebuilding the data

`npm run data` expects two downloads in `.data-cache/`: player collections from [PGN Mentor](https://www.pgnmentor.com/files.html) unpacked into `.data-cache/pgn/`, and `a.tsv` to `e.tsv` from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings). Puzzles are fetched directly.

Lessons: `scripts/analyse-lessons.mjs` runs Stockfish over every position (about 20 minutes, can be resumed), then `scripts/build-lessons.mjs` writes the notes. Hand-written commentary lives in `scripts/lesson-notes.mjs`; everything else is worded by `scripts/commentary.mjs`, which only says what it can check on the board or with the engine.

## How the style match works

`src/lib/profile.ts` measures twelve habits in a game, such as trades, checks, early castling and pawn storms. `src/lib/match.ts` compares how you differ from amateurs of your level with how each great player differed from other masters. `scripts/build-styles.mjs` builds the averages from master games and a month of Lichess games (CC0), and tests the method on games it has not seen: from three games it names the right master 31% of the time (10% by chance), from twelve games 56%. Treat an early answer as a first impression.

## Licence and credits

GPL-3.0-or-later, see [LICENSE](LICENSE).

- [Stockfish](https://stockfishchess.org) 19 through [Stockfish.js](https://github.com/nmrugg/stockfish.js), GPL-3.0
- Puzzles and opening names from the [Lichess open database](https://database.lichess.org), CC0
- Master games collected from PGN Mentor
- Piece sets: Classic by Colin M.L. Burnett (GPL-2.0+), Merida by Armando Hernandez Marroquin (GPL-2.0+), Chessnut by Alexis Luengas (Apache-2.0), Fantasy by Maurizio Monge (MIT), Outline by Maxime Chupin (GPL-3.0+)

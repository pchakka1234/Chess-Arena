# Chess Arena

Chess Arena is a full-stack chess app. You can play pass-and-play on one device, play Stockfish at eight
strength levels, or play a friend in a private online room. The Java backend checks every move and saves it
to PostgreSQL. That means a game survives a refresh, a closed tab or a server restart, and a browser can't
put an illegal move into a game.

![Home page](docs/screenshots/home.png)

| Post-game review with variations and the evaluation graph | Analysis board with an imported PGN |
| --- | --- |
| ![Analysis](docs/screenshots/analysis.png) | ![Analysis board](docs/screenshots/standalone.png) |
| **Game in progress** | **Engine lines and move quality** |
| ![Game](docs/screenshots/game.png) | ![Engine lines](docs/screenshots/analysis-lower.png) |

| Phone: home | Phone: game | Phone: analysis board |
| --- | --- | --- |
| ![Mobile home](docs/screenshots/mobile-home.png) | ![Mobile game](docs/screenshots/mobile-game.png) | ![Mobile analysis](docs/screenshots/mobile-analysis.png) |

---

## 1. Quick start

You need Docker Desktop (or Docker Engine with the Compose plugin). Nothing else has to be installed.

```bash
docker compose up --build
```

Then open **http://localhost:3300**. The first build takes a few minutes because it downloads the Maven and npm
dependencies (the backend image builds with the official `maven:3.10.2-eclipse-temurin-21-alpine` image, and
dependency downloads retry with backoff if Maven Central rate-limits). Later starts take seconds.
In CI the backend image is built through Google's mirror of Maven Central (the `MAVEN_MIRROR` build argument),
because Central rate-limits shared runners; set the same variable locally if your builds hit 429 errors.

To use a different port, or to override the default database password, copy `.env.example` to `.env` and edit it.
The password is only applied when the database volume is first created: changing it later needs `docker compose down -v`,
which deletes saved games.

```bash
docker compose down        # stop and keep data
docker compose down -v     # stop and delete the database volume
```

### Kubernetes (Docker Desktop)

Turn on Kubernetes in Docker Desktop, then run:

```bash
./scripts/k8s-deploy.sh
```

Then open **http://localhost:30300**. `./scripts/k8s-teardown.sh` removes everything. It asks first, because
deleting the namespace also deletes the database volume. Compose and Kubernetes are independent. Run one at a time
on a 4 GB Docker Desktop VM.

### Local development without Docker for the app

```bash
# PostgreSQL only (any Postgres 17 works; this one is published on a non-default port)
docker run -d --name chess-arena-dev-db -e POSTGRES_DB=chess_arena -e POSTGRES_USER=chess_arena \
  -e POSTGRES_PASSWORD=chess_arena_local -p 55432:5432 postgres:17-alpine

cd backend && DATABASE_URL=jdbc:postgresql://localhost:55432/chess_arena DATABASE_PASSWORD=chess_arena_local ./mvnw spring-boot:run
cd frontend && npm ci && npm run dev      # http://localhost:5173, proxies /api and /ws to :8080
```

The backend needs JDK 21. The Maven Wrapper downloads Maven itself.

## 2. Features

**Chess rules.** The app implements the full rules of chess:

- Castling, including the rules about passing through or out of check.
- En passant.
- Promotion with a piece picker, including underpromotion.
- Check, checkmate and stalemate.
- Dead positions with insufficient material (K vs K, K+minor vs K, and bishops all on one colour).
- Threefold repetition and the fifty-move rule as draws the player to move can claim once the position is on the
  board (claiming by announcing the move that would repeat is not supported).
- Fivefold repetition and the seventy-five-move rule as automatic draws.
- A flag fall is a draw when the opponent has only a bare king, or king and one minor piece against a bare king.
  Otherwise the flag fall loses, even if a mate would need the other side's help (the FIDE rule).

**Board.**

- Click-to-move and drag-and-drop.
- Highlights for the selected piece, legal moves (dots and capture rings), the last move and a king in check.
- Coordinates, flip board, four board themes (green, wood, slate, neutral) and three piece colourings.
- A light or dark app theme, and a settings menu that is saved in the browser.
- Sounds, with a mute toggle. Animations are turned off when the system asks for reduced motion.

**Modes.**

- *Pass and play*: names, optional clocks, undo, draw offers the other side must accept, resignation.
- *Computer*: Stockfish 19 in a Web Worker. Eight levels change Skill Level, search depth and time. You can play
  White, Black or a random colour. The engine's moves go through the same server validation as a human's.
- *Online room*: a six-character code and a shareable link. Each seat is tied to one browser. A spectator or third
  browser is refused. Players reconnect automatically after a refresh or network loss and see whether their
  opponent is connected. Updates arrive over WebSocket. After the game either player can ask for a rematch; the
  server records the request, and when the opponent accepts it creates a new game with colours swapped.

**Clocks.** You can play untimed or with 1+0, 3+2, 5+0, 10+0 or 15+10. The server keeps the time and charges
thinking time on each move. The browser only displays the countdown. When a displayed clock reaches zero, the
browser asks the server to check for a flag fall.

**Review and analysis.**

- SAN move list and step-through with the buttons or the ←/→/Home/End keys.
- Captured pieces and the material balance, worked out from the move history (so promotions count correctly).
- After a game, the board becomes an analysis board. Moving a piece creates a variation, and variations can be
  nested, collapsed, deleted, and walked with ←/→ (along a line) and ↑/↓ (between alternatives). Analysis lives
  only in the browser tab and never calls the move API, so the saved game cannot change.
- Stockfish with 1, 3 or 5 lines and three depth presets. Each move in a line is clickable and plays the line up
  to that move as a variation. Only the latest position is searched; older searches are stopped.
- An evaluation graph for the whole game (click to jump) and move classifications (best, good, inaccuracy,
  mistake, blunder) with a per-player summary and a "next mistake" button.
- Opening names from the Lichess openings dataset, matched by position so transpositions are recognised.
- PGN download of the game exactly as played, export of the analysis with variations, and a separate export of
  any lines played after the game's last move (as a PGN that starts from the final position).
- A standalone **analysis board** (`/analysis`): start from any position, paste a FEN, paste or upload a PGN
  (variations, comments and NAGs are read and written back; for a file with several games you choose one), set up
  a position with the editor, and export PGN.
- If Stockfish fails to load or stops responding, the engine panel says so and offers a restart instead of
  waiting forever.
- Game history with stats by mode.
- Unfinished games appear on the home page with a board preview so you can resume them.

## 3. Architecture

```
 Browser ─────────────────────────────────────────────────────────────┐
 │ React 19 + TypeScript (Vite)                                       │
 │  react-chessboard (board UI) · chess.js (instant move preview only) │
 │  Stockfish 19 WASM in a Web Worker (computer moves, analysis)      │
 └──────┬──────────────────────────────▲───────────────────────────────┘
        │ REST: commands               │ WebSocket: pushed game state
        ▼                              │
 nginx (frontend container) ── serves the SPA, proxies /api and /ws ──┐
                                                                      ▼
 Spring Boot 4.2 / Java 21 (backend container)
   GameController ─► GameService (@Transactional) ─► ChessRules (chesslib + our SAN/draw rules)
        │                  │ publishes GameChangedEvent
        │                  ▼
        │          GameSocketHandler (@TransactionalEventListener AFTER_COMMIT → push to subscribers)
        ▼
   Spring Data JPA + Flyway ──► PostgreSQL 17 (games, moves) on a persistent volume
```

Docker Compose and Kubernetes run the same three components. In Kubernetes, PostgreSQL is a StatefulSet with a
PVC. The backend and frontend are Deployments with startup, readiness and liveness probes and resource limits.
The nginx frontend is exposed on NodePort 30300. The database password lives in a Secret that the deploy script
creates with a random value.

### Why the backend is authoritative

The browser never decides what the position is. It sends a move such as `e7e8q` together with the ply it
believes the game is at (`expectedPly`) and the game version it last saw (`expectedVersion`, both required). The
server then:

1. Loads the game in a transaction and checks the caller's token against the game's seats, then against the seat
   whose turn it is. Anyone without a seat gets `404`, exactly as if the game did not exist.
2. Checks for a flag fall before accepting the move.
3. Validates the move against the stored FEN with chesslib. It then computes SAN, the new FEN, the repetition key
   and the end-of-game status itself.
4. Saves the move and the game together. A `@Version` column and a unique `(game_id, ply)` constraint mean that
   two simultaneous moves can't both succeed. The loser gets `409 CONCURRENT_UPDATE`.
5. Only after the commit does it push the new state to WebSocket subscribers.

A stale client gets `409 STALE_STATE`. A retry of a move that already went through gets the current state back, but
only for the player who made that move, so a double click or a network retry is harmless and the retry path can't be
used to read someone else's game. The frontend shows the move immediately with chess.js, then
replaces the board with the server's answer. If the server rejects the move, the board reloads from the server.

**Identity.** There are no accounts, which the brief didn't ask for. Each browser makes a random 256-bit token,
keeps it in localStorage and sends it as `X-Player-Token`. The server stores only its SHA-256 hash on the seat it
owns. In pass-and-play and computer games one browser owns both seats. In an online game each seat belongs to one
browser.

### API

| Method & path | Purpose |
| --- | --- |
| `POST /api/games` | Create a local, computer or online game |
| `GET /api/games` · `GET /api/stats` | The caller's games and stats |
| `GET /api/games/{id}` | Full game state (moves, clocks, seats, status, claimable draws, version). Players only. |
| `GET /api/games/{id}/legal-moves` | Legal moves in UCI. Players only. |
| `POST /api/games/{id}/moves` | `{uci, expectedPly, expectedVersion}` (all required) |
| `POST /api/games/{id}/undo` | `{expectedPly, expectedVersion}` |
| `POST /api/games/{id}/resign` · `/flag` | Resign, check for a flag fall |
| `POST /api/games/{id}/draw/offer` · `/accept` · `/decline` · `/claim` | Draws |
| `GET /api/games/{id}/pgn` | PGN export. Players only. |
| `POST /api/games/{id}/rematch` · `/rematch/decline` | Online rematch handshake |
| `GET /api/rooms/{code}` | Room summary only: host name, open seat, clock, and the game id if you already hold a seat |
| `POST /api/rooms/{code}/join` | Join an online room |
| `WS /ws/games/{id}` | Send `{"type":"hello","token"}`; only a player of the game then receives `game` and `presence` messages |

Errors are always JSON with one shape, `{code, message, timestamp}`, and these statuses:

- `400`: malformed input or a failed validation (`MALFORMED_REQUEST`, `VALIDATION_FAILED`, `MALFORMED_MOVE`).
- `401`: missing or invalid token.
- `403`: a player acting out of turn or with the other side's pieces (`NOT_YOUR_TURN`, `NOT_YOUR_PIECES`).
- `404`: no such game or room, or a game the caller is not playing in, on every endpoint (so game ids can't be
  probed).
- `406` / `415`: an unsupported `Accept` or `Content-Type` header.
- `409`: the action isn't possible now: stale state, a concurrent update, a finished game, a full room, nothing to
  undo, no draw offer, a draw that can't be claimed, and similar.
- `422`: an illegal move (`ILLEGAL_MOVE`, `WRONG_TURN`, `PROMOTION_REQUIRED`).

## 4. Database design

Flyway migrations `V1__create_games_and_moves.sql` and `V2__version_and_rematch.sql`. Hibernate only validates the
schema; it never changes it.

**games**: one row per game.

- Mode, status, result and termination (each with a CHECK constraint).
- Player names and seat token hashes.
- Computer colour and level.
- Room code (unique).
- `initial_fen` and `current_fen`, `ply_count`.
- Clock settings, both remaining times and `turn_started_at`.
- `draw_offered_by`.
- `version` for optimistic locking, and timestamps.
- From V2: `rematch_offered_by`, `rematch_declined` and `rematch_game_id` (a foreign key to the new game).

Constraints make sure finished games have a result, computer games have a level and timed games have clocks.
Indexes on each seat hash plus `updated_at` serve the "my games" list.

**moves**: one row per half-move.

- `ply`, colour, UCI, SAN, `fen_after`.
- `position_key`: a FEN without the move counters, with the en-passant square only when a capture is really
  possible.
- Both clock readings after the move.
- `UNIQUE (game_id, ply)`.

The move rows are the game's history. They're used for repetition detection, replay, PGN and undo. Undo deletes
the last rows and restores the FEN and clocks from the row before.

## 5. Testing

| Suite | What it covers | Result on this machine |
| --- | --- | --- |
| `backend`: `ChessRulesTest` (53) | Each rule: castling legality, pins, en passant (including when it would expose the king), every promotion, SAN disambiguation and suffixes, each draw and end condition, FEN validation | pass |
| `backend`: `PerftTest` (5) | Move-generation node counts for 5 standard perft positions (e.g. Kiwipete depth 3 = 97,862) | pass |
| `backend`: `GameApiIntegrationTest` (43) | Real PostgreSQL via Testcontainers: create/persist/reload, validation and error codes, 6 concurrent moves → exactly 1 succeeds, optimistic locking, idempotent retry, undo, an undo-then-replay detected by version, draws, threefold from stored history, computer games, clocks with an injected clock (charging, increment, flag fall, timeout vs insufficient material), rooms (join, full, permissions), privacy and authorization (a stranger gets 404 on every read and write including move retries, an opponent can't use the retry path, the room code reveals only a summary, versions are required), online rematch, PGN, stats | pass |
| `frontend`: Vitest (65) | Analysis tree (variations, reuse of existing moves, deletion, promotion, navigation, RAV export), PGN import and export (nested variations, comments and NAGs kept through three round trips, multiple games, Black-to-move starts, promotions, FEN header, size limits, continuation export), move classification and win chances, opening lookup with transpositions, latest-only engine scheduling and load/stall timeouts with a fake worker, captured pieces from history, settings validation, move-tree component, move preview, clocks | pass |
| `frontend`: Playwright (10, plus 1 screenshot script that is skipped unless `OUT` is set) | Against the running stack: Scholar's-mate game with refresh and keyboard review, click and drag moves, underpromotion picker, undo, draw agreement, Stockfish reply, **two separate browsers** in an online room (sync, colour permissions, reconnect, invalid code, full room, resignation, rematch with colours swapped, stranger refused), post-game variations that send **no** write requests and leave the saved game unchanged, the analysis board (FEN validation, PGN with variations, opening names), phone viewport without horizontal scroll | pass on Compose (`:3300`) and Kubernetes (`:30300`) |

```bash
cd backend && ./mvnw test                     # needs Docker for Testcontainers
cd frontend && npm test && npm run lint
cd frontend && npx playwright install chromium && npm run test:e2e   # stack must be running
E2E_BASE_URL=http://localhost:30300 npm run test:e2e                  # against Kubernetes
```

The second schema migration (`V2`) was applied to databases that already held games, in both Compose (67
games) and Kubernetes (17 games), and every game was still readable afterwards. I also checked by hand that data
survives restarts. After `docker compose down && docker compose up`, all games
were still there. After deleting every pod in the `chess-arena` namespace, the game count was the same before and
after. `.github/workflows/ci.yml` runs all three layers on every push. Its first run on GitHub passed all three jobs, and
so did the latest (run #15, after the final QA round).

A final QA round on Dec 14 used six independent review agents (chess rules, security, UI/UX, analysis,
infrastructure, code and docs). Their merged findings, what was fixed and what was left are in
[docs/QA_REVIEW.md](docs/QA_REVIEW.md). The fixes added the regression tests counted above.

## 6. Project layout

```
backend/    Spring Boot app (chess/, game/, realtime/, player/, stats/, common/), Flyway migration, tests
frontend/   React app (pages/, components/, analysis/, hooks/, engine/, lib/, api/), opening data, nginx config, tests
k8s/        Namespace, ConfigMap, PostgreSQL StatefulSet, backend and frontend Deployments and Services
scripts/    k8s-deploy.sh, k8s-teardown.sh, export-transcript.py
docs/       DECISIONS.md (trade-offs), DEVELOPMENT_LOG.md (timeline), REVIEW.md, QA_REVIEW.md (final QA round), screenshots/
transcripts/  AI transcripts: Claude conversation, full agent transcript, QA agent transcripts, ChatGPT review excerpts
```

## 7. Limitations and next steps

- **One backend replica.** Game state is safe with any number of replicas because PostgreSQL and optimistic
  locking enforce it. However, WebSocket subscribers are held in memory, so online games need every player on the
  same instance. Scaling out would need Postgres `LISTEN/NOTIFY` or Redis pub/sub to fan out events.
- **No accounts.** A player's identity is their browser's token. Clearing site data loses access to past games,
  and a game can't be moved to another device.
- **Online clocks stop being checked while both players are disconnected.** A flag is decided when a player's
  client reports it (`POST /flag`, sent when a displayed clock reaches zero) or when a player next acts on the
  game. Simply reading the game doesn't decide it, so this is correct but can be delayed. A scheduled sweep would finish abandoned games.
- **The computer runs in the player's browser.** The server validates every engine move, but it can't prove that a
  move came from Stockfish and not from the player. For an unrated mode that seems fine; a rated mode would run the
  engine server-side.
- **Game review runs in the browser at depth 12.** That keeps a 40-move review to roughly half a minute on a
  laptop, but classifications are less reliable than a deep server-side review. Results are cached per position
  for the tab's session.
- **Analysis is not saved to the server.** Variations live in the tab (the analysis board also keeps a copy in
  session storage). Export PGN to keep them. Lines played after a finished game's last move are exported in their
  own file rather than inside the game.
- **Analysis ignores repetition history.** The engine and the move tree judge each position on its own, so a
  threefold repetition inside a variation isn't flagged as a draw (checkmate, stalemate and insufficient material
  are).
- **Dead positions are detected from material only.** Locked pawn structures where no mate is possible are not
  recognised as dead.
- **The position editor is simple.** Click to place or remove pieces; there's no drag from the palette and no
  en-passant field (it is always cleared).
- **No spectators**, no chat, and no time-odds handicaps.

## 8. Troubleshooting

| Problem | Fix |
| --- | --- |
| Port 3300 is in use | Set `CHESS_ARENA_PORT` in `.env` |
| `backend` stays unhealthy | `docker compose logs backend`. It waits for Postgres and runs Flyway on start. |
| Backend tests fail with "Could not find a valid Docker environment" | Start Docker Desktop. Testcontainers needs it. |
| Kubernetes pods are `Pending` / `OOMKilled` | Stop the Compose stack first (`docker compose stop`). Both together are tight on a 4 GB VM. |
| `ErrImagePull` / `ImagePullBackOff` / old UI in Kubernetes | Run `./scripts/k8s-deploy.sh` without `--no-build`; it rebuilds the `:local` images and restarts. |
| Computer never moves | The engine is a ~1.8 MB WASM file under `/engine/`. Check the browser console for blocked workers or WASM. |
| Lost access to games | They're tied to this browser's localStorage token. A private window gets a new identity. |

## 9. Development process

Built with Claude Code, with ChatGPT used to review and plan the later rounds. [docs/DEVELOPMENT_LOG.md](docs/DEVELOPMENT_LOG.md)
is the timeline, taken only from git, `date` and the GitHub Actions API: about 4 h 21 min of counted wall-clock time
(breaks and waits excluded), of which Pardhav estimates about 3 h 40–50 min was actual working time; the log
explains the difference. [transcripts/](transcripts/README.md) holds the conversation, the full agent transcript
with tool calls, the six QA agents' transcripts and the ChatGPT review excerpts, with redactions marked.

## 10. Licenses and credits

- Chess Arena code: written for this assignment.
- [Stockfish](https://stockfishchess.org) and [Stockfish.js](https://github.com/nmrugg/stockfish.js) 19.0.2: GPL-3.0.
  The unmodified lite single-threaded build is in `frontend/public/engine/` with its license and a source link. It
  runs as a separate program in a Web Worker.
- [chesslib](https://github.com/bhlangonijr/chesslib) 1.3.7: Apache-2.0 (backend move generation).
- [chess.js](https://github.com/jhlywa/chess.js) 1.4.0: BSD-2-Clause (client-side move preview).
- [react-chessboard](https://github.com/Clariity/react-chessboard) 5.12.4: MIT. The piece shapes are the ones that
  ship with this package; the "ivory" and "contrast" piece styles only change their fill colours.
- Opening names: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), released to the public
  domain (CC0). The source TSVs and a note are in `frontend/data/openings/`.
- Fonts: Inter, Space Grotesk and JetBrains Mono via Fontsource, all under the SIL Open Font License 1.1.
- React, Vite, Spring Boot, Hibernate, Flyway, PostgreSQL JDBC, Testcontainers, Playwright, Vitest: under their
  own open-source licenses (MIT / Apache-2.0 / BSD / PostgreSQL License).
- Sounds are synthesized at runtime with the Web Audio API, so no audio files are bundled. The logo and favicon
  were drawn for this project, as were the mode illustrations and icons.

The design decisions and trade-offs are in [docs/DECISIONS.md](docs/DECISIONS.md).

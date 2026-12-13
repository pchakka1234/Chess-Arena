# Chess Arena

Chess Arena is a full-stack chess app. You can play pass-and-play on one device, play Stockfish at eight
strength levels, or play a friend in a private online room. The Java backend checks every move and saves it
to PostgreSQL. That means a game survives a refresh, a closed tab or a server restart, and a browser can't
put an illegal move into a game.

![Game in progress](docs/screenshots/game.png)

| Post-game review with engine analysis | Phone layout |
| --- | --- |
| ![Analysis](docs/screenshots/analysis.png) | ![Mobile](docs/screenshots/mobile-game.png) |

---

## 1. Quick start

You need Docker Desktop (or Docker Engine with the Compose plugin). Nothing else has to be installed.

```bash
docker compose up --build
```

Then open **http://localhost:3300**. The first build takes a few minutes because it downloads the Maven and npm
dependencies. Later starts take seconds.

To use a different port, or to override the default database password, copy `.env.example` to `.env` and edit it.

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

cd backend && DATABASE_URL=jdbc:postgresql://localhost:55432/chess_arena ./mvnw spring-boot:run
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
- Threefold repetition and the fifty-move rule as draws the player to move can claim.
- Fivefold repetition and the seventy-five-move rule as automatic draws.
- A flag fall is a draw when the opponent has no possible way to mate.

**Board.**

- Click-to-move and drag-and-drop.
- Highlights for the selected piece, legal moves (dots and capture rings), the last move and a king in check.
- Coordinates, flip board, and four board themes.
- A light or dark app theme.
- Sounds, with a mute toggle.

**Modes.**

- *Pass and play*: names, optional clocks, undo, draw offers the other side must accept, resignation.
- *Computer*: Stockfish 19 in a Web Worker. Eight levels change Skill Level, search depth and time. You can play
  White, Black or a random colour. The engine's moves go through the same server validation as a human's.
- *Online room*: a six-character code and a shareable link. Each seat is tied to one browser. A spectator or third
  browser is refused. Players reconnect automatically after a refresh or network loss and see whether their
  opponent is connected. Updates arrive over WebSocket.

**Clocks.** You can play untimed or with 1+0, 3+2, 5+0, 10+0 or 15+10. The server keeps the time and charges
thinking time on each move. The browser only displays the countdown. When a displayed clock reaches zero, the
browser asks the server to check for a flag fall.

**Review.**

- SAN move list and step-through with the buttons or the ←/→/Home/End keys.
- Captured pieces and the material balance.
- Post-game Stockfish analysis with three lines, an eval bar and a best-move arrow.
- PGN download.
- Game history with stats by mode.
- Unfinished games appear on the home page so you can resume them.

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
believes the game is at (`expectedPly`). The server then:

1. Loads the game in a transaction and checks the caller's token against the seat whose turn it is.
2. Checks for a flag fall before accepting the move.
3. Validates the move against the stored FEN with chesslib. It then computes SAN, the new FEN, the repetition key
   and the end-of-game status itself.
4. Saves the move and the game together. A `@Version` column and a unique `(game_id, ply)` constraint mean that
   two simultaneous moves can't both succeed. The loser gets `409 CONCURRENT_UPDATE`.
5. Only after the commit does it push the new state to WebSocket subscribers.

A stale client gets `409 STALE_STATE`. A retry of a move that already went through gets the current state back,
so a double click or a network retry is harmless. The frontend shows the move immediately with chess.js, then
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
| `GET /api/games/{id}` | Full game state (moves, clocks, seats, status, claimable draws) |
| `GET /api/games/{id}/legal-moves` | Legal moves in UCI |
| `POST /api/games/{id}/moves` | `{uci, expectedPly}` |
| `POST /api/games/{id}/undo` · `/resign` · `/flag` | Take back, resign, check for a flag fall |
| `POST /api/games/{id}/draw/offer` · `/accept` · `/decline` · `/claim` | Draws |
| `GET /api/games/{id}/pgn` | PGN export |
| `GET /api/rooms/{code}` · `POST /api/rooms/{code}/join` | Find and join an online room |
| `WS /ws/games/{id}` | Send `{"type":"hello","token"}`; receive `game` and `presence` messages |

Errors share one shape, `{status, code, message}`, with these statuses:

- `400`: malformed input.
- `401`: missing or invalid token.
- `403`: not your game, turn or pieces.
- `404`: no such game or room.
- `409`: stale state, a concurrent update or a full room.
- `422`: an illegal move or an action that isn't allowed now.

## 4. Database design

Flyway migration `V1__create_games_and_moves.sql`. Hibernate only validates the schema; it never changes it.

**games**: one row per game.

- Mode, status, result and termination (each with a CHECK constraint).
- Player names and seat token hashes.
- Computer colour and level.
- Room code (unique).
- `initial_fen` and `current_fen`, `ply_count`.
- Clock settings, both remaining times and `turn_started_at`.
- `draw_offered_by`.
- `version` for optimistic locking, and timestamps.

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
| `backend`: `GameApiIntegrationTest` (27) | Real PostgreSQL via Testcontainers: create/persist/reload, validation and error codes, 6 concurrent moves → exactly 1 succeeds, optimistic locking, idempotent retry, undo, draws, threefold from stored history, computer games, clocks with an injected clock (charging, increment, flag fall, timeout vs insufficient material), rooms (join, full, permissions), PGN, stats | pass |
| `frontend`: Vitest (15) | Move preview, promotion detection, material, clock formatting, UCI info parsing, move list component | pass |
| `frontend`: Playwright (8) | Against the running stack: Scholar's-mate game with refresh and keyboard review, click and drag moves, underpromotion picker, undo, draw agreement, Stockfish reply, **two separate browsers** in an online room (sync, colour permissions, reconnect, invalid code, full room, resignation), phone viewport without horizontal scroll | pass on Compose (`:3300`) and Kubernetes (`:30300`) |

```bash
cd backend && ./mvnw test                     # needs Docker for Testcontainers
cd frontend && npm test && npm run lint
cd frontend && npx playwright install chromium && npm run test:e2e   # stack must be running
E2E_BASE_URL=http://localhost:30300 npm run test:e2e                  # against Kubernetes
```

I also checked by hand that data survives restarts. After `docker compose down && docker compose up`, all games
were still there. After deleting every pod in the `chess-arena` namespace, the game count was the same before and
after. `.github/workflows/ci.yml` runs all three layers. It hasn't run on GitHub yet because the repository hasn't
been pushed.

## 6. Project layout

```
backend/    Spring Boot app (chess/, game/, realtime/, player/, stats/, common/), Flyway migration, tests
frontend/   React app (pages/, components/, hooks/, engine/, lib/, api/), nginx config, Vitest + Playwright tests
k8s/        Namespace, ConfigMap, PostgreSQL StatefulSet, backend and frontend Deployments and Services
scripts/    k8s-deploy.sh, k8s-teardown.sh
docs/       DECISIONS.md (trade-offs), DEVELOPMENT_LOG.md (timeline), screenshots/
transcripts/  How the AI development sessions are exported and redacted
```

## 7. Limitations and next steps

- **One backend replica.** Game state is safe with any number of replicas because PostgreSQL and optimistic
  locking enforce it. However, WebSocket subscribers are held in memory, so online games need every player on the
  same instance. Scaling out would need Postgres `LISTEN/NOTIFY` or Redis pub/sub to fan out events.
- **No accounts.** A player's identity is their browser's token. Clearing site data loses access to past games,
  and a game can't be moved to another device.
- **Online clocks stop being checked while both players are disconnected.** A flag is decided the next time anyone
  acts or loads the game, which is correct but delayed. A scheduled sweep would finish abandoned games.
- **The computer runs in the player's browser.** The server validates every engine move, but it can't prove that a
  move came from Stockfish and not from the player. For an unrated mode that seems fine; a rated mode would run the
  engine server-side.
- **Analysis is on demand.** It analyses the position you're looking at and doesn't classify every move as a
  blunder, mistake and so on.
- **No spectators**, no chat, no rematch handshake online, and no time-odds handicaps.

## 8. Troubleshooting

| Problem | Fix |
| --- | --- |
| Port 3300 is in use | Set `CHESS_ARENA_PORT` in `.env` |
| `backend` stays unhealthy | `docker compose logs backend`. It waits for Postgres and runs Flyway on start. |
| Backend tests fail with "Could not find a valid Docker environment" | Start Docker Desktop. Testcontainers needs it. |
| Kubernetes pods are `Pending` / `OOMKilled` | Stop the Compose stack first (`docker compose stop`). Both together are tight on a 4 GB VM. |
| `ErrImageNeverPulled` / old UI in Kubernetes | Run `./scripts/k8s-deploy.sh` without `--no-build`; it rebuilds the `:local` images and restarts. |
| Computer never moves | The engine is a ~1.8 MB WASM file under `/engine/`. Check the browser console for blocked workers or WASM. |
| Lost access to games | They're tied to this browser's localStorage token. A private window gets a new identity. |

## 9. Licenses and credits

- Chess Arena code: written for this assignment.
- [Stockfish](https://stockfishchess.org) and [Stockfish.js](https://github.com/nmrugg/stockfish.js) 19.0.2: GPL-3.0.
  The unmodified lite single-threaded build is in `frontend/public/engine/` with its license and a source link. It
  runs as a separate program in a Web Worker.
- [chesslib](https://github.com/bhlangonijr/chesslib) 1.3.7: Apache-2.0 (backend move generation).
- [chess.js](https://github.com/jhlywa/chess.js) 1.4.0: BSD-2-Clause (client-side move preview).
- [react-chessboard](https://github.com/Clariity/react-chessboard) 5.12.4: MIT. The piece images are the ones that
  ship with this package.
- React, Vite, Spring Boot, Hibernate, Flyway, PostgreSQL JDBC, Testcontainers, Playwright, Vitest: under their
  own open-source licenses (MIT / Apache-2.0 / BSD / PostgreSQL License).
- Sounds are synthesized at runtime with the Web Audio API, so no audio files are bundled. The logo and favicon
  were drawn for this project.

The design decisions and trade-offs are in [docs/DECISIONS.md](docs/DECISIONS.md).

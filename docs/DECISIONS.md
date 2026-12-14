# Design decisions and trade-offs

## Move validation: chesslib on the server, chess.js only for previews

The server has to be the only judge of legality, so the rules live in Java. I looked at the options on the JVM and
picked **chesslib 1.3.7** (Apache-2.0) for move generation. I checked it with perft node counts on five standard
positions (`PerftTest`); an off-by-one in castling or en passant would show up there immediately.

I didn't trust chesslib for everything:

- **Insufficient material.** Its check is too loose for the rules. It calls K+N vs K+N, K+N+N vs K and K+B vs K+N
  draws, but mate is possible in all three, so declaring a draw there would be wrong. `ChessRules.isDeadPosition`
  implements only the positions where no sequence of legal moves can mate: bare kings, a single minor piece, and
  bishops all standing on one colour.
- **SAN.** We generate it ourselves, including disambiguation that ignores pinned pieces, and the `+`/`#` suffixes.
- **Repetition keys.** We build them ourselves. FIDE counts an en-passant square only if the capture is actually
  legal, and a FEN with a dead ep square would hide a real threefold.
- **Draw rules.** Threefold and fifty-move are *claims* that the player to move must make, which is what the rules
  say. Fivefold, seventy-five-move, stalemate and dead positions end the game automatically. Checkmate on the move
  that would reach 75 moves still wins.

In the browser, chess.js does a quick local legality check so the piece moves without waiting for the network, and
it converts engine lines to SAN for the analysis panel. It never decides anything that's stored.

## Authoritative REST commands plus WebSocket push

Moves go over REST, not the socket. That gives every command a status code, a typed error, validation and the same
transaction path, and it makes them easy to test with MockMvc. The socket only pushes state. Events are published
inside the transaction and delivered with `@TransactionalEventListener(AFTER_COMMIT)`, so a client never sees a
state that then rolls back. Every message carries the full game state, not a diff, so a missed message is fixed by
the next one, and reconnecting needs no special sync.

I chose raw WebSocket over STOMP. The protocol needs two message types, and a broker abstraction would have added
code without adding any capability here.

## Concurrency

Two layers protect each game:

1. **`expectedPly` and `expectedVersion`.** The client says which position it thinks it's moving from, and the
   version of the game it last saw. Both are required. A mismatch is `409 STALE_STATE`, which catches a stale tab or a
   delayed request before any rules run, including a request from before an undo and a different move.
2. **`@Version` on `games` and `UNIQUE (game_id, ply)` on `moves`.** If two requests pass check 1 at the same moment,
   only one commit can win. The integration test fires six identical moves concurrently and asserts that exactly one
   is stored.

A retry of a move that already succeeded (same UCI, one ply behind) returns the current state instead of an error.
That makes double clicks and network retries idempotent. The caller's seat is checked first, and only the player
who made that move gets this answer, so the shortcut can't be used to read or confirm someone else's game.

## Identity without accounts

The brief didn't ask for accounts, and signup would slow down "send a link to a friend". Each browser makes a random
256-bit token. The server stores only its SHA-256 hash, so a leaked database doesn't reveal tokens that could be
replayed. The trade-off is that identity is tied to the browser, which the README lists under limitations.

## Clocks

The server keeps time; the client only displays it.

- Elapsed time is charged when a move commits: `now − turn_started_at`, then the increment is added.
- Each side's first move is free and the clock starts when both have moved. Online, this keeps the time someone
  spends sharing the link from being charged.
- A flag fall is decided lazily, by `POST /flag` and by any player action on that game (move, undo, resign, draw), which the client calls when its
  display reaches zero. A move that arrives after the flag fell gets back the finished game (lost on time). It is not
  rejected with an error, so the timeout is committed instead of being rolled back with the failed move.
- If the opponent of the player who ran out of time has no way to mate (for example, a lone king), the game is a
  draw and not a loss.
- `java.time.Clock` is injected, so the tests move time forward exactly instead of sleeping.

## Stockfish in the browser

Running the engine in the player's browser costs the server nothing and keeps the backend container small. Doing
it on the server would mean more CPU and memory than a 4 GB Docker Desktop VM can comfortably spare. I vendored only
the 1.8 MB lite single-threaded WASM build, not the 205 MB npm package. The single-threaded build doesn't need the
cross-origin isolation headers (COOP/COEP) that the multi-threaded build requires.

Engine moves are submitted to the server like any other move and validated the same way. The engine class runs one
search at a time. Starting a new search sends `stop` and waits for the previous `bestmove`. The computer-move hook
also checks that the game is still at the ply it searched from before submitting. Together these stop a late reply
from playing into a position that has changed after an undo, a resignation or the next game.

Difficulty levels use Stockfish's own `Skill Level` (0–20) with depth and time limits, so a low level really does
play weaker moves, not just faster ones.

## Analysis tree, kept apart from the game

The saved game and analysis are two different kinds of state, and the code keeps them apart:

- **Game state** comes from the server (`useGame`). The only way to change it is a REST command that the backend
  validates and stores.
- **Analysis state** is an immutable tree in the browser (`analysis/tree.ts`). Each node holds its FEN, SAN, UCI,
  parent and children; the first child is the main line. A reducer handles play, navigation, delete, collapse and
  promote, so every change is a pure function that is easy to unit test.

In a finished game the tree is built from the game's moves and marked `locked`: game moves can't be deleted or
reordered, and every move made on the board becomes a variation. Moving on the board in that state dispatches to
the reducer and never calls the API; a Playwright test records network traffic during analysis and asserts there
are no write requests. Playing a move that already exists from a node moves to that node instead of adding a
duplicate. Analysis is capped at 5,000 nodes so a runaway import can't freeze the tab.

The standalone board uses the same tree unlocked, so a move at the end of the main line extends it. PGN import
reads nested variations (RAV), comments, NAGs and a `FEN` header, rejects input over 200,000 characters, and
validates FENs with chess.js before anything reaches the engine. A tokenizer splits the text into games first, so
headers always belong to the game whose moves are imported, and the user picks a game when there are several.
Comments and NAGs are stored on the nodes and written back, and the tests check that exporting, importing and
exporting again three times gives identical text. Export writes the tree back as PGN with variations.

Lines played after a finished game's final move are not alternatives to any game move, so RAV has no honest place
for them in the game's PGN. They are exported as a separate PGN that starts from the final position (`SetUp`/`FEN`).
The regular Download PGN comes from the server and only ever contains the game as played.

## Engine scheduling: only the latest position matters

Stepping quickly through a game used to queue a search for every position. The engine wrapper now keeps at most one
running and one waiting search. A new request replaces the waiting one (which resolves to `null` without being
sent) and sends `stop` to the running one. Output from a cancelled search is ignored, and lines from a shallower
depth are dropped when a deeper one arrives, so the panel never mixes depths. This is tested with a fake worker.

Each engine has a watchdog. If the worker doesn't finish loading within 20 seconds, or a running search prints
nothing for 15 seconds (Stockfish normally prints `info` lines continuously), the worker is terminated, waiting
requests resolve to nothing, and the panel shows an error with a Restart button that creates a fresh worker. Workers
are terminated when the page that uses them unmounts.

The game review (eval graph and move quality) uses a **second** worker at depth 12, so it doesn't compete with the
interactive analysis. Each position's result is cached in memory and in session storage by FEN.

## Move classification

Each move is judged by how much it lowered the mover's chance of winning, using the logistic win-chance curve
from centipawns that Lichess publishes (`50 + 50 * (2 / (1 + e^(-0.00368208 * cp)) - 1)`, cp clamped to ±1000).
Loss in percentage points: below 2 or the engine's own choice is **best**, below 10 **good**, below 20
**inaccuracy**, below 30 **mistake**, 30 or more **blunder**. Win chances rather than raw centipawns mean that
dropping from +8 to +5 (still winning) isn't called a blunder, while +0.5 to −2 is. The thresholds are my choice;
they are in one constant (`QUALITY_THRESHOLDS`) and documented here.

## Openings

Opening names come from the Lichess `chess-openings` dataset, which is public domain (CC0), so it can be bundled.
A build script turns the TSVs into a 464 KB JSON file (62 KB gzipped) keyed by EPD, the FEN without move counters.
Looking positions up, not move sequences, means transpositions are named correctly, and the deepest named position
on the current path wins, so a line that leaves the book keeps its last opening name.

## Privacy of games

Before the second round, anyone with a game id could read the game and its PGN. Game ids are random UUIDs, but they
appear in URLs that get shared. Now reading a game, its legal moves, its PGN or its clock requires the player token
of one of its seats; other callers get 404, so they can't even confirm the game exists. The WebSocket sends nothing
until `hello` proves a seat, and a missing game and someone else's game are refused the same way. Each player's
socket updates carry their own seats.

A review in the final round found two more gaps, both now closed and tested: the move-retry shortcut answered before
checking the caller's seat, and `GET /rooms/{code}` returned the full game to anyone with the code. The room lookup
now returns a `RoomView` with only what a joiner needs (host name, open seat, clock), plus the game id for a caller
who already holds a seat. Every write endpoint was checked with a stranger's token in an integration test; each is
refused and the game's version is unchanged afterwards.

The last QA round found that resign, the draw actions and `/flag` still loaded the game before checking the seat.
A stranger could get 403 or 409 (revealing that a game exists and whether it has finished), and on a timed game whose
clock had run out, a stranger's `resign` committed the flag fall and returned the full game. All of them now check
the seat first, and the tests require exactly 404 for strangers on active, finished and timed-out games. Sockets that
never send a valid `hello` are closed after 10 seconds, and a hello with a malformed token closes the socket.

## Stale requests: ply plus version

`expectedPly` alone missed one case: Black's move is undone and a different move is played at the same ply. A
request prepared before the undo would then be accepted against a position the player never saw. Commands now also
send `expectedVersion` (the Hibernate `@Version`), and the server rejects a mismatch with 409. Live updates over
WebSocket are ordered by version too, instead of by timestamp.

## Online rematch

The first request records `rematchOfferedBy` on the finished game. The opponent's request (or Accept) creates a new
active game with colours swapped, the same time control and both players' seats, and links it with
`rematchGameId`, so both browsers move to it. The opponent can decline. All of this is checked on the server: only
players of a finished online game can ask, and asking twice is idempotent.

## Data model

There are two tables: `games` holds the current state for fast reads, and `moves` holds the full history. Storing
the FEN after every move costs a little space. In return, replay, undo and repetition detection never need to
replay the game from the start, and a corrupted current state could be rebuilt from the move rows. Flyway owns the
schema and Hibernate only validates it, so the database structure can't drift.

## Deployment

- **Compose:** host port 3300, with Postgres not published to the host. That avoids clashing with the other local
  stacks on 5432 and 8080. The project has its own network and volume names (prefix `chess-arena`).
- **Kubernetes:** its own `chess-arena` namespace and NodePort 30300. The database Secret is created by the deploy
  script with `openssl rand`, so no password is committed. An init container waits for Postgres, so the first boot
  doesn't crash-loop on Flyway.
- **Kubernetes bug found while deploying.** On Kubernetes, Spring Boot turns on `X-Forwarded-*` handling
  automatically. Tomcat then reported port 80 behind nginx, and Spring's same-origin CORS check rejected the app's own
  POSTs with 403. Compose didn't show this. The backend is only reached through its own nginx, so
  `server.forward-headers-strategy: none` is the right setting. This kind of bug only shows up by actually deploying.
- **Memory:** backend container limit 640 Mi with `MaxRAMPercentage=75`, Postgres 384 Mi, nginx 128 Mi.

## Things I chose not to build

- Accounts, ratings, matchmaking, chat and spectators: out of scope for the time budget.
- Server-side engine analysis: review runs in the browser at a modest depth. A server-side worker pool would give
  deeper and shareable reviews, at the cost of CPU on the server.
- Saving analysis on the server: it stays in the browser and can be exported as PGN.
- A multi-instance WebSocket fan-out (Redis or Postgres NOTIFY): one replica is enough here, and the README says so.

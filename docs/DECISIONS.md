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

1. **`expectedPly`.** The client says which position it thinks it's moving from. A mismatch is `409 STALE_STATE`,
   which catches a stale tab or a delayed request before any rules run.
2. **`@Version` on `games` and `UNIQUE (game_id, ply)` on `moves`.** If two requests pass check 1 at the same moment,
   only one commit can win. The integration test fires six identical moves concurrently and asserts that exactly one
   is stored.

A retry of a move that already succeeded (same UCI, one ply behind) returns the current state instead of an error.
That makes double clicks and network retries idempotent.

## Identity without accounts

The brief didn't ask for accounts, and signup would slow down "send a link to a friend". Each browser makes a random
256-bit token. The server stores only its SHA-256 hash, so a leaked database doesn't reveal tokens that could be
replayed. The trade-off is that identity is tied to the browser, which the README lists under limitations.

## Clocks

The server keeps time; the client only displays it.

- Elapsed time is charged when a move commits: `now − turn_started_at`, then the increment is added.
- Each side's first move is free and the clock starts when both have moved. Online, this keeps the time someone
  spends sharing the link from being charged.
- A flag fall is decided lazily on any request for that game, and by `POST /flag`, which the client calls when its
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
- Server-side engine analysis or per-move "blunder" classification: analysis is on demand in the browser.
- A multi-instance WebSocket fan-out (Redis or Postgres NOTIFY): one replica is enough here, and the README says so.

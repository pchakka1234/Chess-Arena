# Requirement review and technical walkthrough

## Requirement-by-requirement review

Status key: **Done** = built and verified by a test or a run I actually did. **Partial** = works, with a stated
gap. **Not done** = not built.

| Area | Requirement | Status | Evidence / notes |
| --- | --- | --- | --- |
| Stack | React + TypeScript frontend, Java 21 + Spring Boot backend, PostgreSQL | Done | Spring Boot 4.2.0, React 19.3, Postgres 17 |
| Stack | Pinned versions, reproducible builds, Maven Wrapper, Docker builds | Done | Exact npm versions + lockfile, `mvnw`; a clean clone builds both images |
| Rules | Castling, en passant, promotion picker, check/mate/stalemate | Done | `ChessRulesTest`, `PerftTest`, Playwright promotion test |
| Rules | Insufficient material, threefold, fifty-move, automatic vs claimable draws | Done | Claimable: threefold and 50-move. Automatic: fivefold, 75-move and dead position |
| Board | Drag and click moves, highlights for selection, legal moves, last move and check | Done | Playwright drag and click tests; screenshots |
| Board | Result dialog with reason, new game, review | Done | `local-game.spec.ts` |
| Local | Names, colours, flip, new game, resign, draw offer/accept, undo | Done | e2e + integration tests |
| Computer | Stockfish levels, colour choice, Web Worker, no stale or extra moves, server validates | Done | 8 levels via Skill Level, depth and time; ply guard; `computer-game.spec.ts` |
| Online | Room code and link, seat permissions, reconnect, invalid room, full room | Done | `online-game.spec.ts` with two separate browser contexts |
| Backend | Layered design, transactions, optimistic locking, status codes, clear errors | Done | `GameApiIntegrationTest` (43 tests, real Postgres) |
| Backend | Games private to their players (including move retries and room lookups); ply and version both required; online rematch | Done | `Privacy` tests try every endpoint with a stranger's token; undo-then-replay and missing-version tests; `Rematch` tests |
| Backend | WebSocket updates only after commit | Done | `@TransactionalEventListener(AFTER_COMMIT)` |
| Database | games and moves with FEN/SAN/UCI, Flyway, history for repetition, resume and replay | Done | `V1__create_games_and_moves.sql`, `V2__version_and_rematch.sql` (applied to databases with existing games) |
| Database | Persistent volumes | Done | Data survived `compose down`/`up` and deleting every k8s pod |
| Extras | SAN list and navigation, captured pieces, material, clocks (6 presets, server-authoritative) | Done | Clock tests use an injected clock |
| Extras | PGN export, history, stats, analysis with eval bar and PV, undo, sounds with mute, themes, keyboard | Done | |
| Analysis | Variation tree after a game, nested variations, keyboard navigation, no API writes | Done | `tree.test.ts`, `MoveTree.test.tsx`, `analysis.spec.ts` (asserts zero write requests) |
| Analysis | Clickable engine lines, 1/3/5 lines, depth presets, only the latest search runs | Done | `stockfish.test.ts` scheduling tests |
| Analysis | Evaluation graph and move classification | Done | `review.test.ts`; review runs at depth 12 in the browser (see limitations) |
| Analysis | Standalone board: FEN/PGN import and upload, PGN export with variations, openings, position editor | Done | `pgn` and `openings` tests, `analysis.spec.ts` |
| Analysis | PGN edge cases: multiple games, comments and NAGs kept, continuation export, Black to move, promotions | Done | Round-trip tests in `tree.test.ts` |
| Analysis | Engine timeouts, error and restart | Done | Fake-worker timeout tests in `stockfish.test.ts` |
| UI | Own identity (redesigned), responsive phone layout, accessible | Partial | Phone layout tested at Pixel 7 and iPhone 13 sizes; reduced motion respected. The board and dialogs use labels, native `<dialog>` and keyboard review. No formal screen-reader audit |
| Docker | One command, multi-stage builds, health checks, volume, no port conflicts, `.env.example` | Done | Port 3300; Postgres not published to the host |
| Kubernetes | Namespace, StatefulSet, PVC, Secret, ConfigMap, probes, limits, deploy script, verified | Done | 10 Playwright tests passed against NodePort 30300 (the screenshot script is skipped) |
| Testing | Unit, integration (Testcontainers), concurrency, frontend, e2e, persistence, multi-browser, screen sizes | Done | 101 backend + 65 frontend unit + 10 e2e tests; final QA round in `QA_REVIEW.md` (1 screenshot script skipped) |
| CI | GitHub Actions | Done | First run on GitHub passed all three jobs: backend, frontend, and Compose + Playwright (run 49170436405) |
| Docs | README, architecture, DB design, screenshots, limitations, troubleshooting, licenses, decisions | Done | `README.md`, `docs/DECISIONS.md` |
| Process | Time log from real records, transcripts | Done | `DEVELOPMENT_LOG.md` uses git and `date` only. `transcripts/` holds the Claude conversation, the full agent transcript with tool output, the six QA agents' transcripts and the ChatGPT review excerpts |

## Problems found by testing, and what fixed them

- **Postgres type mismatch:** `CHAR(64)` vs `VARCHAR`. The integration tests caught it on the first real-Postgres
  run. I changed the migration to `VARCHAR(64)`.
- **nginx `Host` header:** sending `$host` dropped the port. Spring's same-origin check then rejected the app's own
  POSTs with 403. Found in the manual browser check; fixed by sending `$http_host`.
- **Kubernetes forwarded headers:** Spring Boot turns them on automatically on Kubernetes, and the same CORS 403
  came back, only there. Fixed with `server.forward-headers-strategy: none`.
- **Kubernetes first boot:** the backend started before Postgres and restarted once. An init container now waits
  for Postgres.
- **Container health checks:** `localhost` resolved to IPv6 inside the Alpine image, so the frontend was reported
  unhealthy. The checks now use `127.0.0.1`.
- **Desktop layout:** the board column and side panel were far apart. Fixed by sizing the grid column to the
  viewport.
- **Second round (improvements):** the captured-pieces display counted material from the board, so a promoted
  queen hid a captured one; it now comes from the move history. Game reads were open to anyone with the id; they
  now need a seat. An undo followed by a different move at the same ply wasn't detected as stale; `expectedVersion`
  fixes it. Two of my own unit tests had wrong expected values (a material count and win-chance thresholds); the
  code was right.
- **Final round:** the move-retry path returned the game before checking the caller's seat, and the room lookup
  returned the whole game; both fixed with tests. `expectedVersion` became required. The PGN importer took headers
  from every game in a file; it now splits games first. A rematch could briefly show the wrong turn text because
  socket updates had no viewer seats; each socket update now carries the player's own view. Board arrows painted over
  the sticky header and the settings menu on narrow screens; the board now has its own stacking context.
- **CI runs #5 and #6 failed before any test ran:** the backend image downloaded Maven through the wrapper, and
  Maven Central answered `429 Too Many Requests` on the shared runner. The image now builds with a pinned official
  Maven image (no Maven download) and retries dependency downloads on 429 and 5xx. The wrapper is kept for local use.
- **Two of my own test FENs were wrong:** a rook gave an unintended check, and a queen gave check in a "stalemate".
  I fixed the test data; the code under test was correct.

## Technical walkthrough (for the interview)

1. **Following one move end to end** (`frontend/src/hooks/useGame.ts`):
   - The board click goes to `submitMove`, which applies an optimistic chess.js preview and sends
     `POST /api/games/{id}/moves {uci, expectedPly, expectedVersion}`.
   - `GameService.move` runs inside a transaction. It checks the token hash against the seat, checks the flag, then
     the stale/idempotent case, then `ChessRules.apply`. It computes the status with the position keys from history,
     saves the `GameMove` and updates the `Game` (`@Version`).
   - After commit, `GameSocketHandler` pushes the full view to sockets that proved a seat. The client accepts it
     only if its `version` is newer.
2. **Why the rules layer is split:** chesslib does move generation, checked by perft. Our code handles SAN, draws,
   repetition keys and dead positions, where chesslib is either wrong or too loose. See `DECISIONS.md`.
3. **Concurrency demo:** `GameApiIntegrationTest.StaleAndConcurrentRequests` fires six identical moves at once and
   asserts exactly one is stored.
4. **Clocks:** charged on commit, with flag falls decided lazily or via `POST /flag`. A timeout is committed, not
   rolled back. Tests use a `MutableClock`.
5. **The engine:** a Web Worker with one running and at most one waiting search; a newer request replaces the
   waiting one and stops the running one, so only the latest position is analysed. The ply guard drops stale
   computer moves, which still go through the server's validation. Review uses a second worker so it never blocks
   the interactive lines.
6. **The analysis tree** (`analysis/tree.ts`): an immutable node map with a reducer. Game state comes from the
   server; analysis state is only in the browser, and a finished game's tree is locked so its moves can't be
   deleted. Show the e2e test that records network traffic during analysis and finds no writes.
7. **Eval graph and classification** (`analysis/review.ts`): win chances from centipawns, loss in percentage
   points, thresholds in one constant. Explain why win chances beat raw centipawns.
8. **Deployment:** the same images run in Compose and Kubernetes. Show `k8s/`, the Secret created by the script, the
   init container, and the forwarded-header bug as an example of something only a real deployment reveals.
9. **What I'd do next:** WebSocket fan-out across replicas (Postgres NOTIFY), accounts, a scheduled sweep for
   abandoned timed games, server-side deep review, and saving analysis to an account.

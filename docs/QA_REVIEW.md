# Final QA round

Six independent review agents examined the finished app on 14 December, starting at 00:10 EST. They were not allowed
to change the source: they read the code, ran the test suites and drove the running stack in headless browsers. The
areas were chess rules, security and backend, UI/UX, analysis and review, infrastructure, and code quality and
documentation. Their findings were merged and deduplicated below. Each confirmed bug was fixed in order of severity,
with a regression test where one is practical. The agents' full transcripts are kept outside the repository; see
`transcripts/README.md`.

## Confirmed bugs (fixed)

| Id | Severity | Area | Problem | Fix | Test |
| --- | --- | --- | --- | --- | --- |
| C1 / SEC-1 / CHESS-5 | Medium | Backend | Resign, draw offer/accept/decline/claim and `/flag` loaded the game before checking the caller's seat. A stranger got 403 or 409, revealing that the game existed and whether it had finished; on a game whose clock had run out, a stranger's request committed the flag fall and `/flag` returned the full game. | Every action checks the seat first (`getForPlayer`). | `aFinishedGameAnswersStrangersWithTheSame404AsAMissingOne`, `aStrangerCannotTriggerOrReadAFlagFall`; the stranger test now requires exactly 404 |
| BUG-1 / BUG-2 | High | Analysis | FENs where the side not to move is in check, or with castling rights but no rook, were accepted. Stockfish crashed and stayed dead until restarted, and the king could "castle" with no rook. | `validateFen` drops impossible castling rights and rejects a side not to move in check. | Vitest: illegal positions from a FEN |
| CHESS-1 | Low–medium | Backend/UI | Online, the "Claim draw" button showed for the player not on move; the claim then failed with 403. | Claim flags are computed per viewer. | `onlyThePlayerToMoveSeesAndMayUseADrawClaim` |
| CHESS-2 | Low | Backend | In a computer game the human could claim a repetition draw on the engine's turn. | Claims are refused on the computer's turn. | `aDrawCannotBeClaimedOnTheComputersTurn` |
| CHESS-3 | Low | Backend | A draw offer was cancelled by the offerer's own next move, so the opponent never got to answer (FIDE 9.1.2). | Only the opponent's move clears an offer; the dialog text says so. | `aDrawOfferStandsUntilTheOpponentAnswersOrMoves` |
| SEC-3 | Low | Backend | A wrong `Content-Type` or `Accept` header gave 500. | 415 and 406 JSON errors. | `badInputGetsAClientErrorNotAServerError` |
| SEC-4 | Low | Backend | A NUL character in a player name gave 409 from the database; bidi control characters were stored. | Names reject control and format characters (400). | same test |
| SEC-6 / C5 | Low | Backend | A WebSocket that never sent `hello`, or sent a malformed token, stayed open. | Closed after 10 s without a valid hello, or at once on an invalid token. The client stops reconnecting on those close codes and shows "Offline". | Not automated (needs a socket test harness); checked by the online e2e test |
| C2 / C3 | Low | UI | When both clocks reported the flag, the slower request showed "changed by another request"; a failed flag report was never retried. | A concurrent-update answer to `/flag` reloads quietly; the flag is reported again every 3 s while the clock shows zero and the game is active. | e2e clocks unchanged; manual check |
| C6 | Low | UI | Accepting a rematch kept the previous game's page state, because the route did not remount. | The game page is keyed by game id. | online e2e (rematch) |
| C7 | Low | UI | The review engine stayed loaded after the review finished. | It is released when nothing is pending. | — |
| C8 | Low | UI | Arrow keys moved through the history while the promotion picker was open. | Board keys are ignored while a dialog is open. | e2e promotion |
| BUG-3 / BUG-5 | Medium | Analysis | The eval bar showed "0.0" on a checkmate, and mate labels lost their sign. | The bar uses the terminal result (`#`, `½`) and signed mate labels. | — |
| BUG-4 | Medium | Analysis | Importing a PGN and exporting it again lost its headers and result. | Imported headers and the result are kept for export and in the session restore. | — |
| BUG-6 | Low | Analysis | `e.p.` and `%` escape lines were rejected; a null move gave an error naming the wrong move. | Skipped, and null moves get their own message. | Vitest |
| CONCERN-1 | Low | Analysis | The engine refused to analyse after the fifty-move mark, which is a claim, not the end of the game. | Only checkmate, stalemate and insufficient material stop analysis. | — |
| UI-01 | Medium | UI | `danger` confirm buttons (Resign, Clear variations) had no style. | Added `.btn-danger`. | screenshot |
| UI-02 | Low–medium | UI | FEN errors read "Invalid FEN: Invalid FEN: …". | Prefix added once. | Vitest |
| UI-03 | Low–medium | UI | The result line broke "1-0" over two lines with long names. | Names truncate; the score never wraps. | — |
| UI-04 | Low | UI | Focus mode did nothing at 1024×768. | The side panel moves below the board in focus mode (board 554 → 618 px at 1024×768, limited by height). | manual check |
| UI-05 / UI-10 | Low | UI | The opening name stayed visible in the position editor; an empty online seat read "Offline". | Editor hint instead; "Not joined yet". | — |
| UI-09 / UI-12 | Low | UI | "High contrast" pieces looked like Classic; faint light-theme text was below 4.5:1. | Contrasting halo on pieces; darker faint text. | — |
| INF-1…INF-6 | Low | Infra | `.env.example` password applied only to a new volume; frontend nginx kept a stale backend address after a backend restart; README local-dev command lacked the password; wrong troubleshooting text and a broken doc link; no memory limit on the backend; readiness ignored the database. | Fixed in `.env.example`, `docker-compose.yml`, README, `k8s/10-config.yaml`, `application.yml`, `.dockerignore`. | Compose and Kubernetes e2e |
| D1–D8 | Low | Docs | README error shape and status codes, missing V2 columns, flag-decision wording, project layout. | Corrected. | — |

## Potential concerns (not changed)

- **CHESS-4:** the backend's FEN loader accepts castling and en-passant fields that contradict the board. It can't be
  reached today, because every game starts from the standard position. It would need checks before custom start
  positions are allowed.
- **SEC-7:** identical retries sent at the same instant can get 409 instead of the replayed state. The client
  reloads, so nothing is lost.
- **CONCERN-2:** the review engine has no restart button; reopening the game restarts it.
- **UI-06 / UI-07 / UI-08:** keyboard users tab through 32 unlabelled pieces (the board library's drag handles), the
  move list has one tab stop per move, and the analysis tabs lack `tabpanel` markup. These need a keyboard model for
  the board rather than a small fix.
- **UI-15:** the settings popover stays open when focus leaves it, and the default theme ignores the system setting.

## Optional improvements (not done)

Undo after a finished local game (CHESS-6), position-based dead-draw detection (CHESS-7), standard PGN
`Termination` values (CHESS-8), naming the player in draw-offer text (UI-11), home-page illustration overlap
(UI-13), centring the board on phones during play (UI-14), page titles per route (UI-16), EPD import, debounced
session save, malformed WebSocket `Origin` returning 400 (SEC-5), gzip and security headers, non-root nginx,
image digests and CI caching (INF-8), and a Compose-is-running warning in `k8s-deploy.sh` (INF-7).

## Verification after the fixes

- Backend `./mvnw verify`: 101 tests (53 rules, 5 perft, 43 API integration on PostgreSQL), all pass.
- Frontend: `tsc`, ESLint, 65 Vitest tests, all pass.
- Docker Compose rebuilt from this tree: 10/10 Playwright tests pass (1 screenshot script skipped).
- Kubernetes redeployed from this tree: 10/10 Playwright tests pass on NodePort 30300; then scaled back to 0 and
  Compose restarted.
- GitHub Actions: see the commit's CI run.

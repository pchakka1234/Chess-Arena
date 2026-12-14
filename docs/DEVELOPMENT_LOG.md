# Development log

This log lists only times I can back up. Commit times come from `git log`, and the other entries are times I
printed with `date -u` during the session. Local time is UTC−5. Anything I can't time exactly is marked
"not timed". I didn't estimate those.

| Time (local, 2026-12-13) | Event | Evidence |
| --- | --- | --- |
| 15:45 | Session started: requirements reviewed, environment checked (Docker, Compose, kubectl, Java, Node, Git) | session start |
| not timed | Blocked: the Mac's disk was full (0 bytes free). Pardhav freed about 20 GB. | thread messages |
| not timed | Blocked: Docker Desktop stopped responding after the disk-full event. Pardhav restarted it. | thread messages |
| 16:17:01 | Commit `5450833`: backend, chess rules, schema, rules and perft tests | git |
| 16:27:21 | Commit `0c46359`: React frontend, Dockerfiles, Compose. Full backend suite passing (85 tests, including Testcontainers) | git |
| 16:27:25 | `docker compose up --build` started. All services reported healthy within the same command. | `date` + compose output |
| 16:30:31 | Commit `d77ee4c`: nginx Host fix found during the manual browser check | git |
| 16:33:53 | Commit `1941904`: Vitest and Playwright tests (8/8 e2e passing against Compose) | git |
| 16:34:41 | Kubernetes deploy started | `date` |
| 16:37:34 | Commit `bca7d61`: Kubernetes manifests. Deployed and 8/8 e2e passing against Kubernetes. | git |
| 16:39:40 | Commit `661193a`: layout fix and screenshots | git |
| 16:41:33 | Commit `3cc8038`: README, decisions, dev log, transcript guide, CI workflow | git |
| 16:43:20 | Commit `4e0daf4`: health-check fix. Compose rebuilt and all three containers healthy, 8/8 e2e passing; clean-clone image build checked | git + command output |
| 16:43:33 | Final full backend suite: 85 tests, 0 failures | `date` + Maven output |
| 16:44:10 – 17:16:34 | Requirement review, licence and secret checks before publishing, push to GitHub, CI fixes (commits `b5c8c0d` to `5324552`); first CI run passed all three jobs | git |
| 17:30 | Second round started: Pardhav's list of improvements (redesign, analysis tree, engine lines, review, analysis board, code-review fixes) | thread message time |
| 17:52:24 | Frontend unit suite after the analysis tree, engine scheduler, review and openings work: 50 tests passing. Backend suite with privacy, version and rematch changes: 90 tests passing | Vitest output + Maven run |
| 17:55:58 | Analysis board page built; first browser screenshots of the redesign reviewed | `date` |
| 17:58:36 | Frontend unit suite: 55 tests passing; Playwright 10/10 against Compose (after one test fix; the screenshot script is skipped in normal runs) | Vitest output |
| 17:58:54 | Commits `b27b4c6` (backend) and `502a0f9` (frontend) | git |
| 18:00 – 18:02 | V2 migration checked on databases with existing games (Compose 67, Kubernetes 17); Kubernetes redeployed, 10/10 e2e passing on NodePort 30300; screenshots retaken | command output, `date` 18:02:45 |
| 18:04:31 – 18:08:25 | Pushed `97d81ea`; CI run #4 passed all three jobs | `date` + GitHub Actions API |
| 18:08 – 22:57 | Break (Pardhav studying for exams). No project work. | thread messages |
| 22:57:46 | Final round started: Pardhav's review of security, version checks, PGN, engine reliability, rules and UI | thread message time |
| 22:58:16 | Review of the reported issues against the code | `date` |
| 23:01 – 23:04 | Authorization fixes, required versions, room view; 95 backend tests passing. PGN tokenizer, game picker, comments and NAGs, continuation export | `date` 23:01:03, 23:03:44 |
| 23:04 – 23:09 | Engine timeouts and restart; rules review; 61 frontend unit tests passing; Compose rebuilt, a rematch race found by Playwright and fixed; 10/10 e2e | `date` 23:04:49, 23:09:09 |
| 23:09 – 23:12 | Browser review in light and dark mode, every board theme and piece style, at 1280, 1024, 768 and 390 px; arrow overlap fixed | `date` 23:12:23 |
| 23:12 – 23:15 | Commit `18d1ac5`; backend `verify` 95/95; persistence across a Compose restart (135 games before and after); Kubernetes redeployed with existing data (28 games), 10/10 e2e on NodePort 30300 (a first run right after the rollout had one failure in the phone-layout test; the rerun and three repeats of that test passed) | command output |
| 23:15 – 23:17 | Docs, licence check, redacted transcript export (kept outside the repo for Pardhav's review), commit `a21d7c0` pushed | `date` 23:16:40 |
| 23:17 – 23:19 | CI run #5: backend and frontend jobs passed; the Compose + Playwright job failed in "Start the stack" on all three attempts, before any test ran. The job log needs repository admin rights to download, so the cause isn't known | GitHub Actions API |
| 23:19 – 23:24 | Clean clone of `a21d7c0` built and started under a separate Compose project on port 3311 with a fresh volume; 10/10 e2e passed (1 skipped). That project and its volume were then removed | command output, `date` 23:23:46 |
| 23:24 – 23:28 | Summary posted; CI run #6 (`fd23666`) failed the same way | GitHub Actions API |
| 23:28 – 23:35 | Pardhav read the job log (admin only): Maven Central answered `429 Too Many Requests` when the Maven Wrapper downloaded `apache-maven-3.10.3-bin.zip` in the backend image build | Pardhav's message |
| 23:35 – 23:39 | Backend Dockerfile builds with the pinned `maven:3.10.2-eclipse-temurin-21-alpine` image instead of the wrapper (the wrapper stays for local use), with resolver retries on 429/5xx. Rebuilt; Compose 10/10 e2e (135 games kept); Kubernetes redeployed, 10/10 e2e on NodePort 30300; Kubernetes scaled back to 0 and Compose restarted | `date` 23:35:28, 23:39:22, command output |
| 23:39:42 | Docs updated; commit `b215ffc` pushed | `date` |
| 23:39 – 23:42:43 | CI run #7 on `b215ffc`: all three jobs passed, including Docker Compose + Playwright | GitHub Actions API |
| 23:43 | This correction: the two rows above first had end times written before they happened (23:41 and 23:45); they are replaced by the recorded ones | `date` 23:43:18 |

| 23:43 – 00:09 | Transcript exports and ChatGPT excerpts; commit `13b055d` pushed at 00:09:45 | git |
| 00:10:33 | Final QA round requested; six review agents started (read-only on the source) | `date` |
| 00:10 – 00:25 | Agent reports came in; confirmed issues fixed with regression tests; backend and frontend suites passing. Commit `1af0546` (local) at 00:25:22, when the session's usage limit stopped work | `date`, git |
| 00:25 – 07:11 | Paused (usage limit, then Pardhav resumed) | not counted |
| 07:11:27 – 07:18 | Flag retry and focus-mode fixes; `mvnw verify` 101/101; Compose rebuilt, 10/10 e2e; Kubernetes redeployed, 10/10 e2e, scaled back to 0, Compose restarted; agent transcripts exported; `QA_REVIEW.md` and docs; commit | `date` 07:16:59, 07:18 at commit, command output |
| 07:18 – 07:29 | CI run #10 failed at "Start the stack" (as #9 had); a clean clone started fine locally; commit `81097fb` (07:25:21) makes the failure reason visible as run annotations; CI run #11 passed at 07:29:09 | git, GitHub Actions API |
| 07:29 – 07:37 | Waiting for Pardhav | not counted |
| 07:37:22 – 07:43 | Pardhav asked for a king logo; new favicon/logo, Compose rebuilt, 10/10 e2e, commit `1d08267` (07:39:02); CI run #12 passed at 07:42:58 | Pardhav's message, git, GitHub Actions API |
| 07:43 – 07:48 | Waiting for Pardhav | not counted |
| 07:48:46 – 08:10 | Pardhav approved publishing the agent transcripts. Stronger redactions (computer name, git author address, home-folder paths, unrelated folder, other projects); full agent transcript and six QA agent transcripts rendered as .md/.pdf; commits `8e911b8` (07:50:54) and `9edb0c2` (07:56:39). CI run #14 failed; its new annotations showed Maven Central refusing downloads in the image build. Commit `14f2e41` (08:06:22) builds through Google's Maven Central mirror in CI only; CI run #15 passed at 08:09:59. Transcripts zip sent at 08:10 | Pardhav's message, git, GitHub Actions API |
| 08:11:13 – 08:11:48 | This update of the log and README; committed at 08:11:48 | `date` |

Later milestones are listed in git history (`git log --date=iso`).

## Time breakdown

Only from the records above. Wall-clock time includes waiting on builds and test runs.

| Phase | From – to (local) | Wall clock |
| --- | --- | --- |
| First build: backend, frontend, Docker, Kubernetes, tests, docs | 15:45 – 16:44 | about 1 h, including the disk-full and Docker restart blocks, which weren't timed separately |
| Review, publishing checks, GitHub push and CI | 16:44 – 17:17 | about 33 min |
| Second round of improvements up to verified commits | 17:30 – 17:59 | about 29 min |
| Kubernetes check, screenshots, docs, push and CI | 18:00 – 18:08 | about 8 min |
| Break | 18:08 – 22:57 | not counted |
| Final round: review, fixes, regression, docs, push, clean-checkout check | 22:58 – 23:28 | about 30 min |
| CI fix (Maven Central rate limit) and re-verification | 23:28 – 23:43 | about 15 min, including the 7 min Pardhav spent reading the job log |
| Transcripts and ChatGPT excerpts, push | 23:43 – 00:09 | about 26 min |
| Final QA round, first part | 00:10 – 00:25 | about 15 min (the review agents ran in parallel within it) |
| Pause after the usage limit | 00:25 – 07:11 | not counted |
| Final QA round, second part (to the docs commit) | 07:11 – 07:18 | about 6 min |
| CI diagnosis, king logo, publishing the agent transcripts, CI mirror fix | 07:18 – 07:29, 07:37 – 07:43, 07:48 – 08:10 | about 11 + 6 + 22 = 39 min (waits for Pardhav not counted) |
| Gap between the first push and the second round (no work) | 17:17 – 17:30 | not counted |

Total of the counted rows: about 1 h 32 min (15:45 – 17:17) + 38 min (17:30 – 18:08) + 45 min (22:58 – 23:43),
roughly **2 h 55 min** of wall-clock time up to 23:43. The transcript work and the final QA round add about
26 + 15 + 6 min, for roughly **3 h 42 min** up to 07:18. The follow-ups after the QA round add about 39 min, for
roughly **4 h 21 min** in all up to 08:10. Every end time is from git, `date` or the GitHub Actions API. The first row includes the
disk-full and Docker restart stalls, which weren't timed separately.

## Recorded timeline and estimated working time

The two numbers above and below measure different things, and both are given here.

- **Recorded session timeline: about 4 h 21 min.** This is the sum of the counted rows above. Every start and end
  time comes from git, `date`, the GitHub Actions API or a message timestamp, and none of them has been changed.
  Breaks and the waits marked "not counted" are already left out.
- **Pardhav's estimate of actual working time: about 3 h 40–50 min.** Some counted rows still include idle time:
  stretches where the work was already finished (a build, a test run, a CI run or Claude's reply) but Pardhav hadn't
  yet looked at the result or answered. Those moments weren't recorded separately, so they can't be subtracted
  row by row. This figure is Pardhav's own estimate, not a measurement.

The difference between the two, roughly 30–40 minutes, is that unrecorded idle time inside the counted rows.

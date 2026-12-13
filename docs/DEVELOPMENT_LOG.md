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

Later milestones are listed in git history (`git log --date=iso`).

## Time breakdown

Only from the records above. Wall-clock time includes waiting on builds and test runs.

| Phase | From – to (local) | Wall clock |
| --- | --- | --- |
| First build: backend, frontend, Docker, Kubernetes, tests, docs | 15:45 – 16:44 | about 1 h, including the disk-full and Docker restart blocks, which weren't timed separately |
| Review, publishing checks, GitHub push and CI | 16:44 – 17:17 | about 33 min |
| Second round of improvements up to verified commits | 17:30 – 17:59 | about 29 min |
| Kubernetes check, screenshots, docs and push | 18:00 – see final commit time | see git |

Pardhav will check this breakdown against their own records.

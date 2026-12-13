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

Later milestones are listed in git history (`git log --date=iso`). Pardhav will check the final time breakdown
against these records and their own.

# Development log

Milestones recorded while building Chess Arena, with timestamps taken from the machine clock and git commits
(times in UTC; the developer's local time is UTC−5). Durations are derived only from these recorded times.

| Time (UTC)           | Milestone | Source |
| -------------------- | --------- | ------ |
| 2026-12-13 20:45     | Session started; assignment and requirements reviewed | Claude session start |
| 2026-12-13 20:46     | Environment verified (Docker, Compose, kubectl, Java, Node, Git) | command output |
| 2026-12-13 20:47–20:51 | Blocked: Mac startup disk full; developer freed space | thread messages |
| 2026-12-13 20:52     | Backend scaffolded (Spring Boot 4.2 via start.spring.io) | `date` output |
| 2026-12-13 ~21:05    | Rules + perft tests passing (58 tests) | test run |
| 2026-12-13 ~21:08–21:24 | Blocked: Docker Desktop unresponsive after the disk-full event; developer restarted it | thread messages |
| 2026-12-13 21:17     | Commit: backend, schema, tests | git `5450833` |
| 2026-12-13 ~21:26    | Full backend suite incl. Testcontainers integration tests passing (85 tests) | test run |
| 2026-12-13 21:26     | Commit: React frontend, Dockerfiles, Compose | git `0c46359` |
| 2026-12-13 21:27     | `docker compose up --build` started; all three services healthy ~2 min later | `date` + compose output |
| 2026-12-13 21:30–21:36 | Manual browser check: local game, computer game, clocks, undo, resign, analysis | browser session |

# AI development transcripts

The full Chess Arena build was done with Claude (Claude Code) in a project thread. The transcripts in this folder
are exported from those real sessions. They aren't rewritten or reconstructed.

## How to export

1. **Claude Code sessions (desktop app or CLI).** Each session is stored locally as a JSONL file under
   `~/.claude/projects/<project-folder>/<session-id>.jsonl`. In the desktop app you can also export a session from
   the session menu. Copy the file(s) for the Chess Arena sessions here.
2. **Project chat on claude.ai.** Open the conversation and use the share/export option, or copy it into a Markdown
   file in this folder.
3. Run the redaction check below before committing anything.

## Redaction policy

Remove only secrets and unrelated personal content. Mark every removal in place so the record stays honest:

```
[REDACTED: <kind>, e.g. "email address" or "unrelated personal conversation"]
```

Never change technical content, mistakes, dead ends or timestamps.

Quick check for common secrets and personal data before committing:

```bash
grep -nEi '(api[_-]?key|secret|password|token|bearer|BEGIN [A-Z ]*PRIVATE KEY|@gmail\.com|ghp_[A-Za-z0-9]+)' transcripts/*
```

Hits for `password` and `token` are expected, because the app has a player token and a database password variable.
Check each hit, and redact only actual values.

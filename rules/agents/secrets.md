# Secrets

Rules for every personal project and every agent. Written for agents; each rule says why.

- **Never read any `.env*` file**, in this clone or another. The committed template (`.env.example`)
  holds placeholders only; real values stay where they live.
- **Never print, log or paste keys, tokens, passwords, cookies, connection URIs or token links**,
  not in output, reports, PRs, issues or commits.
- **Test that a variable is set without showing it**: `[ -n "${VAR:-}" ]`.
- If a task truly needs a credential, load only the one file the brief names, in-process; never
  `cat` it, and read no other credentials file.
- Never store secrets or logs in memory notes, reports or the repository; write `[REDACTED]`.

**Why.** Agents have printed a database URI and read a second credentials file because nothing told
them not to; once printed, a secret is in logs and transcripts for good.

**How to check.** Search your report and diff for token-shaped strings and URI schemes before
handing them over.

---
'@radandevist/conventions': minor
---

`conventions quality` reads a `baseBranch` key from `quality.config.json` (default `origin/develop`); a PR event's base wins, then `QUALITY_BASE`, then `baseBranch`. **Behaviour change:** `QUALITY_BASE` no longer overrides a PR / merge-queue event base; it is a local override only, so drop it from CI. The README also covers converting `^` catalog ranges to exact versions and why `.oxfmtrc.json` stays a local copy.

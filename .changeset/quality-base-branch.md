---
'@radandevist/conventions': minor
---

`conventions quality` reads a `baseBranch` key from `quality.config.json` (default `origin/develop`); a PR event's base still wins, then `QUALITY_BASE`, then `baseBranch`. The README also covers converting `^` catalog ranges to exact versions and why `.oxfmtrc.json` stays a local copy.

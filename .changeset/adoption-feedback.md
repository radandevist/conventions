---
"@radandevist/conventions": minor
---

`conventions quality` adoption feedback: the first baseline (no `quality.config.json` on the base branch) passes only with the owner label `quality-baseline-exception`, and the error now says so; the default test globs only match code files (`.ts .tsx .js .jsx .mjs .cjs .mts .cts .cs`), so `docker-compose.test.yml` and `traefik-dynamic.test.yml` count toward the PR size; an exception no longer covers a new function above the cap with the same name in the same file.

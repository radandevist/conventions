# Pull requests

Rules for every personal project. Written for agents; each rule says why.

- **Open the PR as a draft with the first commit.** Mark it ready only when the closure checks pass
  (green CI on the last commit, full local gate, clean review, see [reviews](reviews.md)).
- **One issue per PR.** The branch comes from an issue; the PR body says `Closes #N`. Follow-ups and
  decisions become their own issues.
- **PR title in English, Conventional Commits** (`feat: …`, `fix(scope): …`, `chore: …`).
- **Every PR, issue or commit number you show is a clickable Markdown link** with a few words, for
  example `[#12 — CI budgets](https://github.com/<owner>/<repo>/pull/12)`. Never a bare `#12`.
- **Never commit or push the default branch.** Work on a feature branch, end with a PR to the right base.
- **Merge only on the owner's go** (see [reviews](reviews.md)).

**Why.** A draft tells everyone the work is not reviewable yet; one issue per PR keeps the history
traceable and revertible; Conventional Commits drive changelogs and releases; a bare number forces
the reader to look it up, a link does not.

**How to check.** `gh pr view <n> --json isDraft,title,body`.

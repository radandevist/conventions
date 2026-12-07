# Reviews and merging

Rules for every personal project. Written for agents; each rule says why.

## Who reviews

- **The reviewer is a fresh session that did not write the code** (the same model is fine). It gets
  the diff and the issue, never the implementer's reasoning or report. An agent never reviews its
  own work.
- A verdict counts only with a written verdict file and the diff on disk. An empty or invented
  verdict is redone by another fresh session.

## Severity

Reviewers inflate severity; paste this into every review brief.

- **CRITICAL**: data loss or leak, security hole, app broken for everyone.
- **MAJOR**: a real user cannot do a normal task, or sees wrong information.
- **MEDIUM**: it works, but a real user will hit a visible problem (a wrong day shown, a control that
  does nothing in a common case).
- **MINOR**: everything else (style, test strength, theoretical cases, a few pixels, docs).
- **A quality-gate breach is never a MINOR**: it is a blocking QUALITY finding (see
  [quality](../quality.md)) and stops the merge like a MEDIUM or above.
- **No scenario, no severity.** A finding above MINOR states the concrete real-use scenario (who does
  what, what breaks). Without one it is MINOR.
- The author re-checks every MEDIUM-or-above finding at its file and line before fixing; if the
  scenario does not hold it is downgraded to MINOR and the downgrade is written down.
- A MINOR is dismissed with one line saying why. Open an issue only if a real user could hit it.
  Never open a catch-all "follow-ups from review" issue.
- When a round finds new holes in the mechanism the last fix added, stop adding mechanism: simplify,
  or fix the one wrong default behind them.

## Merge gate

- **No merge while a CRITICAL, MAJOR or MEDIUM finding stands.** Fix, then re-review the new commit.
- **Full verification green on the LAST commit** (the project's complete gate, plus CI if the project
  has it). Any new commit or rebase invalidates earlier reviews and runs.
- A blocking finding is never deferred to "later".
- **The owner approves each merge**, one PR at a time; a previous go never covers the next PR.
  Exception: a standing go written down by the project for a named class of PR.
- Merge with the method the repo allows (squash or rebase), after the final gate, then clean up (see
  [worktrees](worktrees-and-machine.md)).

**Why.** "Done" is a claim, not evidence: a merge without a full green gate on its last commit has
broken the default branch before, and unscoped severities either block everything or hide real bugs.

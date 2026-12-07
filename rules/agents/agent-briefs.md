# Briefing agents

Rules for the session that dispatches a subagent or an external agent. Written for agents; each rule
says why.

- **The brief is a file, never a shell string.** The dispatch prompt is only "Read <file> first, then
  do it." Pass it on stdin from a file (backticks and quotes in a shell string get executed or
  mangled).
- **Self-contained**: an agent with zero context must act correctly from the file alone. Required
  blocks: goal (the owner's decision quoted word for word), where (repo, branch, absolute worktree
  path), scope and what not to touch, acceptance (exact commands and expected output), Secrets,
  Writes, code navigation, report, time limit.
- **Examples are not scope.** List every instance of the thing to change; tell the agent to look
  beyond the literal ask. To mirror a flow, enumerate its steps or quote the region; never delegate
  the reading of what to copy.
- **Secrets block**: the rules of [secrets](secrets.md) in the brief itself.
- **Writes block**: no git command (the orchestrator commits), no memory or notes store, no writes to
  GitHub or other trackers, no install or dependency update (if dependencies look broken, stop and
  report), no write outside the worktree. Say who runs the heavy builds and browser suites.
- **Code navigation block**: explore with the code-graph tool first if the repo is indexed, grep and
  read only to complete it, and report how many calls were made. Prepare the index before dispatch.
- **Time limit and stop rule**: "do it once; if something fails twice the same way, write BLOCKED and
  stop."
- **Report**: written to a file in the worktree's ignored report folder, updated as work goes on;
  the final answer is only `STATUS: DONE|BLOCKED`, a one-line test summary and open problems.
- **Check the worktree is idle** before dispatching into it.
- **Verify "DONE" independently**: rerun the gate, read the diff, look at the effect (rendered
  screen, data row), check git status and the lockfile are untouched. Evidence against the claim
  means BLOCKED. Never quote an agent's report as fact.
- **Reviewer briefs** carry the severity rubric of [reviews](reviews.md) and the diff as a file, no
  hint of the author's reasoning.

**Why.** Each block exists because an agent broke the rule: a missing Secrets block printed a
database URI, a missing install ban broke typechecking repo-wide, a missing navigation block cost 70
grep calls, and "do not modify files" as the only write rule let an agent write to the notes store.

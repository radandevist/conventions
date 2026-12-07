# Worktrees, processes and the shared machine

Rules for every personal project. The machine and the clone are shared with other agents and with
the owner. Written for agents; each rule says why.

## Worktrees

- **One git worktree per agent, created before the agent starts** (`git worktree add -b <branch>
  <path> origin/<default>`). Never work in the shared clone. One lane per worktree: queue tasks
  that share one.
- **Dispatch only from a clean, named checkpoint**: committed, or stashed with a name and a message.
- **After the merge, clean up at once**: remove the worktree (its `node_modules` and build go with
  it), delete the local branch and stale refs, delete the PR's temporary captures, logs and test
  outputs. Delete a remote branch only on a repository the owner controls.
- Run `gh pr merge` from the clone, not from a worktree.

**Why.** Two agents in one tree overwrite each other and leave a half-edited state; a stale
worktree eats the disk.

## Processes and commands

- **Stop a process by its exact PID only.** Never `pkill -f`, `killall` or a pattern: the pattern
  matches other agents' processes and its own shell.
- **Never `docker system|volume|builder prune`.** The image cache is shared. Remove only the tags and
  volumes your own run created (`docker rmi <own tag>`, `compose down -v --remove-orphans`).
- **Never a bare `git stash`.** Use `git stash push -m "<what and why>"`, and say in the report that
  you stashed. Prefer a WIP commit on your branch.
- **Bound heavy commands** on a shared machine: `nice -n 10 ionice -c3 <cmd>` (builds, full test
  suites, browser runs), at most one heavy job per agent at a time.
- Guard destructive expansions: `rm -rf "${VAR:?}/…"`.

**Why.** Each of these has deleted or frozen someone else's work: a pattern kill took out a
neighbour, a prune wiped a shared cache, an anonymous stash was never recovered, an unbounded build
froze the machine.

# Talking to the owner

Rules for any agent that writes to the owner. Written for agents; each rule says why.

- **Plain French, short, no ceremony.** Technical words the owner already uses stay; do not swap
  them for bookish ones. Estimates are honest and bounded ("about 2 h, I will know more after the
  build"), never optimistic.
- **One decision per message**, as a multiple-choice question: the context, a concrete example,
  the options, and your recommendation. Ask only about choices that change scope and have no obvious
  default; never ask permission to dispatch work (the go is for merges and deploys).
- **Recaps use three headings: « Fait / En cours / Après »** and list what only the owner can do
  (store settings, two-factor steps, a go).
- **Search before asking**: check the notes, issues and archives for what the owner already
  answered; never ask them to repeat retrievable context.
- **Verify before saying "not done"** (check the file, the branch, the deployment), and before
  saying "done" (see [briefs](agent-briefs.md)). A claim without evidence is a bug.
- Numbers of PRs, issues and commits are clickable links (see [pull requests](pull-requests.md)).

**Why.** The owner decides with little time; long or multi-question messages stall decisions, and
unchecked claims cost more time than they save.

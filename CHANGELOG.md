# @radandevist/conventions

## 0.4.0

### Minor Changes

- fabbfb8: Add the first series of agents' working rules under `rules/agents/`, listed in `rules/index.md`: pull requests (draft, Conventional Commits, one issue per PR, clickable numbers), worktrees and shared-machine safety, annotated UI captures, reviews and the merge gate, secrets, agent briefs, and talking to the owner.
- b738794: Add the shared lint/format config: `oxlint` (framework-free TypeScript), `oxlint-react`, `oxfmt` and the
  `house` and `anti-slop` oxlint plugins, moved from `@radandevist/radan-ui`.

## 0.3.0

### Minor Changes

- b665390: Add `conventions quality` and `conventions catalog`.
  
  - `conventions quality`: the palier-1 ratchet (per-zone complexity/duplication per 1,000 SLOC, committed
    baseline + tolerance, per-function cognitive cap, PR size cap, owner-only labels and
    `ownerApproved`), with a strict project `quality.config.json`, generalized glob zones and the
    bundled `@coderot-ai/cli` (local mode only).
  - `conventions catalog`: PublyApp's pnpm catalog rule, including named catalogs and the override
    carve-out.
  - Rules `rules/quality.md` and `rules/catalog.md`, examples for PublyApp and a TypeScript-only
    project, and tests for zones, baseline, tolerance, owner controls, caps, fail-closed and catalog.

## 0.2.0

### Minor Changes

- aee4a65: Add a naming rule to the design patterns page: a class that plays a pattern ends with the pattern's name (`ZIndexNodeVisitor`, `RetryingEmailSenderDecorator`), the service stays the facade, ports keep `I` + role.

## 0.1.1

### Patch Changes

- cb57755: Update the PublyApp examples in the design patterns rule: the publish job now calls `SocialPublishService`, and e-mails are split by domain over one sending path.

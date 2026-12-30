# @radandevist/conventions

## 0.6.1

### Patch Changes

- e2c4bc7: The `house/no-array-reduce` message now points at the shared rule (`rules/lint.md` → "No Array.reduce") instead of an app-specific guide that consumers do not have. Same fix for the comments citing that guide. No rule behaviour change.

## 0.6.0

### Minor Changes

- d46321e: `house/no-console-in-source` takes an optional `{ logger: { from, import, methods? } }` option: when set, it autofixes `console.info/warn/error` to your logger and adds the import; without it, it only reports as before.
- d46321e: `conventions quality` reads a `baseBranch` key from `quality.config.json` (default `origin/develop`); a PR event's base wins, then `QUALITY_BASE`, then `baseBranch`. **Behaviour change:** `QUALITY_BASE` no longer overrides a PR / merge-queue event base; it is a local override only, so drop it from CI. The README also covers converting `^` catalog ranges to exact versions and why `.oxfmtrc.json` stays a local copy.

### Patch Changes

- d46321e: `house/no-boolean-prop-soup` now reports a props type reached through an alias even when a type parameter shares the shadowed name, and has tests for `React.FC`, `React.FunctionComponent` and `React.VoidFunctionComponent`.

## 0.5.0

### Minor Changes

- 68b1143: `conventions quality` adoption feedback: the first baseline (no `quality.config.json` on the base branch) passes only with the owner label `quality-baseline-exception`, and the error now says so; the default test globs only match code files (`.ts .tsx .js .jsx .mjs .cjs .mts .cts .cs`), so `docker-compose.test.yml` and `traefik-dynamic.test.yml` count toward the PR size; an exception no longer covers a new function above the cap with the same name in the same file.
- 46cce7f: `conventions quality`: a touched function already above the cap now passes when its cognitive complexity strictly decreases from the base (same file, git renames followed, same name); equal or higher still fails, and new or renamed functions are judged at the cap. The base is measured locally with the pinned coderot only when needed. `parseTouches` also decodes the octal-quoted paths git prints for non-ASCII names.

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

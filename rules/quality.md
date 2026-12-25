# Code quality — palier 1

Rules for every project that adopts this package. Never DigitalPrevention. Source: PublyApp's
« Code quality — palier 1 » (owner decision 2026-11-18), generalised by
[the design](../docs/design/2026-11-21-conventions-design.md).

The gate is an **owner-mandated exception** to any « bespoke guard admission » rule: it is the
shared check, maintained here, and a breach is a **blocking QUALITY finding**, never a MINOR one.

## 1. Scope: zones

A project declares its zones in `quality.config.json`. A zone is a name, globs (with an optional
zone-level `exclude`), a `priority`, and its two baseline values. The highest priority wins; a tie
keeps the declaration order. Zones are plain globs, so a TypeScript-only project needs no C# or
PublyApp concept.

Generated files, vendored code, migrations, build output and other agent worktrees are excluded by
default; a project adds its own `exclude` entries. Every language `@coderot-ai/cli` parses is
measured (C# and TypeScript at least); `extensions` can extend the default list.

PublyApp's zones are the reference:

| Zone | Paths | Precedence |
|---|---|---|
| `tooling` | `packages/scripts-ts`, `packages/scripts-cs`, `packages/lint-ts`, `packages/lint-cs`, `apps/front/scripts`, `apps/front/tools` | highest |
| `tests-api` | `*.Spec.cs` under `apps/api`, `apps/api/Lib/Testing/**`, `apps/api/Tests/**` | middle |
| `tests-front` | `*.test.*` / `*.spec.*` under `apps/front/src` and `packages/shared-ts`, `apps/front/e2e/**`, `apps/front/tests/**` | middle |
| `api` | `apps/api` | lowest |
| `front` | `apps/front/src`, `packages/shared-ts` | lowest |

## 2. The three rules

1. **Function cap.** Every function you add, or modify (the PR diff touches a line in its own body,
   not only in a nested function), has a cognitive complexity of **`functionCap` or less** (PublyApp:
   15). Split it otherwise. A function already above the cap at the base (same file, renames
   followed, same name) may be touched if its cognitive complexity goes **strictly down**; equal or
   higher fails, and a new or renamed function is judged at the cap. Why: a too-complex function
   can then be refactored step by step instead of in one risky PR.
2. **No zone may rise.** Complexity and duplicated lines per 1,000 source lines (SLOC) of each zone
   stay at or below the committed baseline, plus `tolerancePer1k` (PublyApp: 0.5). Reuse an existing
   helper instead of copying code, in tests too.
3. **PR size.** At most **`prSizeMaxLines` added lines** (PublyApp: 600); deleted lines do not count.
   Tests, generated files, migrations, lockfiles and snapshots never count. Larger work is split.
   Only the owner can allow more, with the `size-exception` label; an agent never sets it.

The numbers live in the project's `quality.config.json`, never in this package. A change of tier or
number is a config PR in the project. A change of the rule's meaning is a major version here.

## 3. Enforcement

- **Command.** `conventions quality` runs the bundled `@coderot-ai/cli` in local mode only
  (`coderot analyze`, **never** `coderot ci`; nothing is uploaded) and prints the measured zone
  values as JSON. The package pins the tool by version and one SHA-256 over every installed file;
  a different build is refused.
- **Baseline never rises.** The config at the PR's base SHA is the reference: a value, tolerance,
  size cap or new waiver may only go down. Only the owner can allow a raise: the
  `quality-baseline-exception` label on the PR, or an `ownerApproved` entry added by the PR
  (`<zone>.<metric>=<value>`, `functionCap=…`, `prSizeMaxLines=…`, `tolerancePer1k=…`, or
  `exception:<path>::<name>`), reviewed through CODEOWNERS. The merge queue has no labels; a raise
  lands there only through `ownerApproved`. Only approvals added by the PR count, never a stale one.
- **First baseline (bootstrap).** When the base branch has no `quality.config.json`, introducing it
  passes only with the owner label `quality-baseline-exception` on the PR; without it the check
  fails and says to add the label. The merge queue has no labels and lets an already-approved
  introduction through. After that merge the baseline rules above apply.
- **Exceptions cover existing functions only.** A waiver `<path>::<name>` never covers a new function
  above the cap: per (file, name) the count of functions above `functionCap` may not grow versus the
  base, even with a waiver.
- **Owner-only controls are constants.** The label names (`size-exception`,
  `quality-baseline-exception`) and the rule « only the owner raises a baseline or allows a large
  PR » are compiled into this package, never read from a file a PR can edit. Each project protects
  its `quality.config.json` with CODEOWNERS.
- **Scopes at the base SHA.** Zones and exclusions are read at the base revision, so a PR cannot stop
  judging a zone it is measured against. The measured values and thresholds use the head config;
  any unauthorized raise fails the baseline check. A PR that only lowers values is allowed and shows
  the new failures.
- **Fail closed.** An empty scan, a scan with no valid clone, an unparsed or invalid file, a missing
  blob, a judged tracked file absent from the scan, an unreadable base/tree/blob or a missing config
  fails the command. A partial clone scan that still returns valid clones is a known limit (only an
  empty or invalid one is detected).
- **Events.** `pull_request` reads the base/head SHAs and labels; `merge_group` has no labels and no
  size check; locally the base is the merge-base against `baseBranch` from the config (default `origin/develop`).
- **Local overrides.** `QUALITY_BASE=<rev>` changes the local diff base (a PR / merge-queue event base always wins); `QUALITY_SIZE_EXCEPTION=1` mimics
  the owner's `size-exception` label locally.

Known limits, stated honestly (same as PublyApp): a code line deleted right after a function flags
it; a function moved within its file counts as modified; C# overloads share one waiver.

## 4. Tightening

A dedicated PR lowers the values by hand from the figures `conventions quality` prints on the base
branch. The committed config is the single source of thresholds; never duplicate a number in CI.

# @radandevist/conventions

Shared rules and the tooling that enforces them, for Radan's own projects (PublyApp, ShopKartOS,
radan-ui, and future personal projects). Never DigitalPrevention.

The design is the reference document:
[docs/design/2026-11-21-conventions-design.md](docs/design/2026-11-21-conventions-design.md).

Rules:

- [Index of all rules](rules/index.md) — the single entry point projects link to.
- [Code quality](rules/quality.md) — palier 1: function cap, no zone may rise, PR size cap.
- [pnpm catalog](rules/catalog.md) — one declaration per shared dependency version.
- [CI rules](rules/ci.md) — fast, honest CI (two gates, budgets, how to make it fast).
- [Agents' working rules](rules/index.md) — pull requests, worktrees and machine, UI captures, reviews,
  secrets, briefs, talking to the owner (`rules/agents/`).
- [Lint and format](rules/lint.md) — shared oxlint/oxfmt config (`oxlint`, `oxlint-react`, `oxfmt`) and the `house` / `anti-slop` plugins.
- [Ports and adapters](rules/architecture/ports-and-adapters.md) — service → small ports (interface segregation) → `<Library><Function>Adapter`.

## Install

```sh
pnpm add -D @radandevist/conventions@<exact-version>
```

Pin an exact version. Node **>= 22.18** is required (TypeScript runs with Node's type stripping).
The package ships the compiled CLI in `dist/`, the rule texts in `rules/`, and the two example
configs in `examples/`. `@coderot-ai/cli` and its exact dependency closure are vendored into the
published tarball at pack time (`scripts/vendor-coderot.mjs`), so a consumer's lockfile cannot
resolve another version of the measurement tool.

## Lint and format config

```json
{ "extends": ["./node_modules/@radandevist/conventions/lint/oxlint-react.json"] }
```

Exports: `@radandevist/conventions/oxlint` (framework-free TypeScript), `/oxlint-react` (extends it with
React), `/oxfmt`. The `house` and `anti-slop` plugins are compiled into `dist/lint/plugins/` and loaded by
the configs; nothing else to install. See [rules/lint.md](rules/lint.md).

## CLI

```sh
pnpm exec conventions quality [--config quality.config.json]
pnpm exec conventions catalog
```

### `conventions quality`

The palier-1 ratchet, with the same behaviour as PublyApp's original script:

- runs the bundled `@coderot-ai/cli` in **local mode only** (`coderot analyze`, never `coderot ci`;
  nothing is uploaded);
- measures complexity and duplicated lines per 1,000 SLOC **per zone**;
- compares against the committed baseline (base revision) plus `tolerancePer1k`;
- enforces `functionCap` on every added or modified function;
- enforces `prSizeMaxLines` on added lines, excluding tests, generated files, migrations,
  lockfiles and snapshots;
- reads zones and exclusions at the PR's **base SHA**, so a PR cannot stop judging a zone it is
  measured against;
- reads `ownerApproved` additions at the **head SHA**;
- fails closed on an empty/invalid scan, a missing blob, a judged tracked file absent from the
  scan, an unreadable base, or a missing config;
- supports `pull_request` (labels included) and `merge_group` (no labels, no size check) events.

Owner-only controls are constants of the package: the labels `size-exception` and
`quality-baseline-exception`, and the rule that only the owner raises a baseline or allows a large
PR. Protect `quality.config.json` with CODEOWNERS.

First baseline: if the base branch has no `quality.config.json`, the PR that introduces it passes
only with the `quality-baseline-exception` label (the merge queue lets it through). Default test
globs match code files only (`.ts .tsx .js .jsx .mjs .cjs .mts .cts .cs`), so `*.test.yml` files
count toward the PR size; `tests` adds globs to these defaults (it does not replace them). An exception never covers a new function above the
cap sharing its name in the same file.

Diff base, in order: a PR or merge-queue event's base, then `QUALITY_BASE=<rev>` (local override only; an
event base always wins over it, so it has no effect on PR / merge-queue runs; push and scheduled runs still use it), then `baseBranch` from the config, then
`origin/develop`. `QUALITY_SIZE_EXCEPTION=1` mimics the `size-exception` label locally.

### `conventions catalog`

Adopting it: convert the `^` ranges of existing dependencies to the exact versions your lockfile
resolves (a catalog entry is one exact version). `.oxfmtrc.json` stays a local copy of
`@radandevist/conventions/oxfmt`, because oxfmt has no `extends`.

The pnpm catalog rule: a dependency declared in two or more workspace manifests goes through a
catalog (default `catalog:` or named `catalog:<name>`); an override-pinned dependency is in no
catalog and is exact-pinned in each manifest; a dependency used by one workspace stays local.
It reads `pnpm-workspace.yaml` and every manifest matched by its `packages` globs.

## Configuration

`quality.config.json` at the repo root (or `--config <path>`):

```json
{
  "zones": [
    {
      "name": "src",
      "priority": 10,
      "include": ["src/**"],
      "exclude": ["src/generated/**"],
      "baseline": { "complexityPer1k": 85.7, "duplicationPer1k": 82.4 }
    }
  ],
  "exclude": ["**/*.gen.ts"],
  "tests": ["**/*.test.ts", "**/*.spec.ts"],
  "extensions": [".ts", ".tsx"],
  "tolerancePer1k": 0.5,
  "functionCap": 15,
  "prSizeMaxLines": 600,
  "exceptions": [{ "path": "src/legacy.ts", "name": "big", "reason": "legacy" }],
  "ownerApproved": ["src.complexityPer1k=85.7"]
}
```

| Field | Meaning |
|---|---|
| `zones[].name` | Unique, `[A-Za-z0-9_-]+` (used in `ownerApproved` keys). |
| `zones[].include` | Non-empty globs, relative to the repo root. |
| `zones[].exclude` | Optional globs that keep a path out of this zone only. |
| `zones[].priority` | Highest wins; a tie keeps declaration order (default 0). |
| `zones[].baseline` | `complexityPer1k` and `duplicationPer1k` for the zone. |
| `baseBranch` | Optional diff base outside PR events, e.g. `"origin/main"` (default `origin/develop`). |
| `exclude` | Extra paths no check looks at (added to the defaults). |
| `tests` | Extra test globs (added to the defaults); test lines never count toward PR size. |
| `extensions` | Extra source extensions (defaults: C#, TypeScript/JavaScript, Python, Go, Rust). |
| `tolerancePer1k` | Allowed rise per zone metric (PublyApp: 0.5). |
| `functionCap` | Maximum cognitive complexity of an added/modified function (PublyApp: 15). |
| `prSizeMaxLines` | Maximum added lines in a PR (PublyApp: 600). |
| `exceptions` | Named waivers `{ path, name, reason }`; `<anonymous>` is refused. |
| `ownerApproved` | Owner-approved raises added by this PR (`<zone>.<metric>=<value>`, `functionCap=…`, `prSizeMaxLines=…`, `tolerancePer1k=…`, `exception:<path>::<name>`). |

The config is validated strictly: an unknown key, quoted number, missing zone or bad type fails with
a clear message instead of silently disabling a check.

Examples:

- [PublyApp's config](examples/publyapp.quality.config.json) — the same numbers and zones as its
  current baseline.
- [A TypeScript-only config](examples/shopkartos.quality.config.json) — no C# or PublyApp concept.

## CI

```yaml
- uses: actions/checkout@v5
  with: { fetch-depth: 0 } # the base SHA and the diff need history
- run: pnpm install --frozen-lockfile
- run: pnpm exec conventions quality
- run: pnpm exec conventions catalog
```

## Development

```sh
pnpm install
pnpm build   # tsc -> dist/
pnpm test    # node --test test/*.test.ts (type stripping, no test framework)
```

Sources run with Node's type stripping; only `dist/` is published.

## Releasing

Versions are released from CI with [changesets](https://github.com/changesets/changesets) and npm Trusted
Publishing (no token). 0.1.0 was published by hand once.

1. In a PR, run `pnpm changeset` and commit the file (never an empty changeset).
2. Merge the PR. The release workflow opens or updates a `chore: version packages` PR.
3. Close and reopen that PR so CI runs (PRs from the Actions bot do not trigger it), then merge it.
4. The workflow publishes to npm, tags `vX.Y.Z` and creates the GitHub release.

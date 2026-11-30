# @radandevist/conventions

Shared rules and the tooling that enforces them, for Radan's own projects (PublyApp, ShopKartOS,
radan-ui, and future personal projects).

The design is the reference document:
[docs/design/2026-11-21-conventions-design.md](docs/design/2026-11-21-conventions-design.md).

Rules:

- [Index of all rules](rules/index.md) — the single entry point projects link to.
- [CI rules](rules/ci.md) — fast, honest CI (two gates, budgets, how to make it fast).
- [Ports and adapters](rules/architecture/ports-and-adapters.md) — service → small ports (interface segregation) → `<Library><Function>Adapter`.

## Install

```sh
pnpm add -D @radandevist/conventions@<exact-version>
```

Pin an exact version. The package currently ships the rule texts only (`rules/`). The ratchet CLI and the
catalog check come in 0.2.0.

## Releasing

Versions are released from CI with [changesets](https://github.com/changesets/changesets) and npm Trusted
Publishing (no token). 0.1.0 was published by hand once.

1. In a PR, run `pnpm changeset` and commit the file (never an empty changeset).
2. Merge the PR. The release workflow opens or updates a `chore: version packages` PR.
3. Close and reopen that PR so CI runs (PRs from the Actions bot do not trigger it), then merge it.
4. The workflow publishes to npm, tags `vX.Y.Z` and creates the GitHub release.

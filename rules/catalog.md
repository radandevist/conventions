# pnpm catalog rule

Rule for every project whose dependencies are managed by a pnpm workspace. Never DigitalPrevention.
Source: PublyApp's owner rule of 2026-11-19 (issue #2447), implemented by its
`dependency-health-pin-location.test.ts` and now by `conventions catalog`.

**One declaration per shared version.** A dependency declared in **two or more workspace
manifests** (`dependencies`, `devDependencies`, `optionalDependencies` or `peerDependencies`)
goes through a pnpm catalog in `pnpm-workspace.yaml`: declared once, at its exact version, and
every consuming workspace writes `"<name>": "catalog:"` (never a repeated specifier). A bump is
then one line.

**Named catalogs for platform variants.** When versions must differ by platform (for example
`react` on web vs mobile), use `catalogs.web` / `catalogs.mobile` and write
`"<name>": "catalog:web"` / `"catalog:mobile"`. Every catalog entry is one exact version.

**Overrides win, so they stay exact and outside catalogs.** A dependency pinned by
`pnpm.overrides` (root `package.json` or `pnpm-workspace.yaml`) is not in any catalog (default or
named); it is written as its exact version directly in each manifest that uses it. pnpm applies
the override over the catalog, so a catalog entry would be dead or misleading.

**A dependency used by a single workspace stays local.** The rule exists to avoid two declarations
of one shared version, not to centralise everything.

**Check.** Run `conventions catalog` at the workspace root (CI and locally). It reads
`pnpm-workspace.yaml` and every manifest matched by its `packages` globs, then fails on a shared
dependency with a repeated specifier, an overridden dependency that appears in a catalog, an
overridden dependency that is not exact-pinned, or a catalog entry that is not one exact version.

**Why not pnpm itself.** pnpm's `catalogMode` only acts on `pnpm add` (it reports a version
mismatch against the catalog). pnpm 10 has no install-time mode that requires shared dependencies
to be catalogued, so the check is a command until such a mode exists.

**Maintenance cost.** One command reading the manifests and one YAML file. Retire it when pnpm
enforces the same invariant at install time.

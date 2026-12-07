# Rules index

Every shared rule for Radan's personal projects. Projects link this file from their `AGENTS.md`
through a versioned GitHub URL. Never DigitalPrevention.

- [Code quality](quality.md) — palier 1: function cap, no zone may rise, PR size cap; the ratchet CLI
  and its owner-only controls.
- [pnpm catalog](catalog.md) — one declaration per shared dependency version; overrides stay exact and
  outside catalogs; named catalogs.
- [CI](ci.md) — fast, honest CI: two gates, time budgets, how to make it fast.
- [Lint and format](lint.md) — the shared oxlint/oxfmt config and the `house` / `anti-slop` plugins; how a
  project extends them.
- [Ports and adapters](architecture/ports-and-adapters.md) — service → small ports (interface segregation) →
  `<Library><Function>Adapter`; file names; TypeScript and .NET.
- [SOLID](architecture/solid.md) — the five principles: the rule, the sign of a violation, why.
- [Design patterns](architecture/design-patterns.md) — problem → pattern: sign, shape, when not; all 23
  Gang of Four patterns named.

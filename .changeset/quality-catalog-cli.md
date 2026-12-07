---
"@radandevist/conventions": minor
---

Add `conventions quality` and `conventions catalog`.

- `conventions quality`: the palier-1 ratchet (per-zone complexity/duplication per 1,000 SLOC, committed
  baseline + tolerance, per-function cognitive cap, PR size cap, owner-only labels and
  `ownerApproved`), with a strict project `quality.config.json`, generalized glob zones and the
  bundled `@coderot-ai/cli` (local mode only).
- `conventions catalog`: PublyApp's pnpm catalog rule, including named catalogs and the override
  carve-out.
- Rules `rules/quality.md` and `rules/catalog.md`, examples for PublyApp and a TypeScript-only
  project, and tests for zones, baseline, tolerance, owner controls, caps, fail-closed and catalog.

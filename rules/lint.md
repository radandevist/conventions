# Lint and format

One shared oxlint/oxfmt config for every personal project, shipped by this package so the rules and
the check never drift apart. Each project extends it and keeps only its own additions.

## Exports

| Export | For |
|---|---|
| `@radandevist/conventions/oxlint` | framework-free TypeScript (APIs, scripts, libraries) |
| `@radandevist/conventions/oxlint-react` | React projects: extends `oxlint` + React plugin, settings and rules |
| `@radandevist/conventions/oxfmt` | formatter settings (tabs, single quotes, sorted imports) |

Both oxlint configs load two JS plugins from the package: `house` (arrow-function components,
no `Array.reduce`, no boolean-prop soup, no `console` in source, no IIFE, no `as never`/`as any`
casts, early return) and `anti-slop` (type-assertion and `unknown` hygiene, no module mocking, …).
Nothing to install for them.

## No Array.reduce

`house/no-array-reduce` bans `.reduce()` and `.reduceRight()`. Use `find`, `filter` + `map`,
`for...of`, or `Object.groupBy` instead. The rule ships in the `house` plugin of both configs.

## Use it

`.oxlintrc.json`, for a React project:

```json
{
	"extends": ["./node_modules/@radandevist/conventions/lint/oxlint-react.json"],
	"jsPlugins": [{ "name": "shop", "specifier": "./tools/oxlint/shop/index.ts" }],
	"rules": { "shop/no-db-write-in-loop": "error" }
}
```

Use `lint/oxlint.json` instead for framework-free TypeScript. oxlint resolves `extends` as a file
path, so the path goes through `node_modules`; the package exports are the same files.

Formatter: `oxfmt -c node_modules/@radandevist/conventions/lint/oxfmt.json`, or copy the file to
`.oxfmtrc.json` if the project needs to diverge.

## What a project may add

Its own plugins, rules, `ignorePatterns` and `overrides` (e.g. a higher `complexity` cap for
`scripts/**`). It does not copy the shared rules: a rule change is a new package version and one
bump PR per project.

## Coming from radan-ui

`@radandevist/radan-ui/oxlint.json` and `/oxfmt.json` are deprecated and re-export this config for
one minor, then are removed. Switch the `extends` to `oxlint-react` (React) or `oxlint`.

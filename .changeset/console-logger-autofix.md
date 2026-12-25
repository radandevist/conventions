---
'@radandevist/conventions': minor
---

`house/no-console-in-source` takes an optional `{ logger: { from, import, methods? } }` option: when set, it autofixes `console.info/warn/error` to your logger and adds the import; without it, it only reports as before.

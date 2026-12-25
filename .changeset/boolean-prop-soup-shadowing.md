---
'@radandevist/conventions': patch
---

`house/no-boolean-prop-soup` now reports a props type reached through an alias even when a type parameter shares the shadowed name, and has tests for `React.FC`, `React.FunctionComponent` and `React.VoidFunctionComponent`.

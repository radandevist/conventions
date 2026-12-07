---
"@radandevist/conventions": minor
---

`conventions quality`: a touched function already above the cap now passes when its cognitive complexity strictly decreases from the base (same file, git renames followed, same name); equal or higher still fails, and new or renamed functions are judged at the cap. The base is measured locally with the pinned coderot only when needed. `parseTouches` also decodes the octal-quoted paths git prints for non-ASCII names.

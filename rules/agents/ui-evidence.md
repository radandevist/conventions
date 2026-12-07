# UI pull requests: annotated captures

Applies to every PR that changes something visible. Written for agents; each rule says why.

- **Capture every changed screen and scenario**: the states touched (loading, empty, error, data),
  light and dark when colour changes, desktop and a 390 px mobile width when layout changes.
- **Interface in the project's language** (the language the users see), not the developer's.
- **Annotate**: red frames, red arrows and red numbered circles on what changed, plus a one-line
  caption per image.
- **Open and look at every image yourself** before posting it, and again before asking for the
  merge. A tool saying "captured" proves nothing: check that the right screen, state and language
  are in the image.
- **Post the batch on the PR as a comment as soon as it is shot and checked**, never held until the
  reviews end. A later visual change gets a new comment.
- **Start the capture work when the PR opens** (say so in the PR body). A UI PR without its captures
  is not ready for the merge request.
- **A redesign screen is judged on the screen, not on a score.** If a score is used, it must compare
  content (a placeholder where the design shows data fails), and you still look at the side-by-side
  captures before believing it.
- Visual and composition rules are not repeated here: they live in radan-ui, see
  [UI rules](https://github.com/radandevist/radan-ui/tree/main/docs/rules) (visual consistency,
  composition and compound components).

**Why.** Code reviews read code, not the screen: four approved reviews once shipped a screen the
owner found far off, and a placeholder of the right size once scored as the chart it replaced.

**How to check.** Open the PR comment and look at each image.

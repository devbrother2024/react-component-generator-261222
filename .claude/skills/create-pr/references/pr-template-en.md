# PR Body Template (English)

Use this structure as-is. Replace each `<...>` placeholder.

```markdown
## Summary

<What this PR changes, in 1-3 sentences. Lead with the user-facing change.>

## Motivation

<Why this change is needed. Link related issues, e.g. `Closes #123`.>

## Changes

- <Change 1: what is different and how>
- <Change 2>

## Testing

- [ ] <Automated tests run, e.g. the project's test command>
- [ ] <Lint / build / type check, if the project has them>
- [ ] <Manual verification steps>

<Check only what you actually ran. Leave unrun items unchecked and add a one-line reason.>

## Notes

<Anything reviewers should know: caveats, follow-up work, screenshots. Write "N/A" if none.>
```

The testing commands differ per project. Read them from the project's `package.json`, `Makefile`, `README`, or `AGENTS.md` instead of guessing.

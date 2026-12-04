---
name: speckit-gw-roadmap-sync
description: Roll program child-spec status up into gw-docs specs/roadmap.md and report drift between the program roadmap and the child specs
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: General Wisdom
  source: gw:commands/speckit.gw.roadmap-sync.md
---

# GW Roadmap Sync: program roll-up

Keep the program roadmap (`gw-docs/specs/roadmap.md`, roadmap extension format) in step with child specs under every component repository's `.specify/specs/`, including gw-docs component children. Registered after `/speckit-implement` with intended priority after `/speckit-roadmap-debrief`; metadata does not establish runtime dispatch ordering. The same script runs standalone, for example in gw-docs CI: `roadmap-sync.sh --check` exits 1 on drift. Nested worktrees are scanned; ambiguous copies block roll-up.

## User Input

```text
$ARGUMENTS
```

Optional: `--worktrees` is always passed here; add `--check` to report without writing.

## Steps

1. Self-gate. Resolve the feature with `.specify/scripts/bash/check-prerequisites.sh --json --paths-only` (read `FEATURE_SPEC`). Continue when this repository is the program home (`.specify/extensions/gw/scripts/bash/program-home.sh home` equals the origin repository name) or `spec-frontmatter.sh get "$FEATURE_SPEC" parent` prints a value. Otherwise report "standalone spec, no program roll-up" and stop. This replaces a hook condition: Spec Kit 1.3.2 agents skip hooks that carry a `condition`.
2. Run the helper:
   - In the program home (a gw-docs worktree): `.specify/extensions/gw/scripts/bash/roadmap-sync.sh --write --worktrees`. It updates `[status: ...]` on each program entry from its children.
   - In a component repository: `.specify/extensions/gw/scripts/bash/roadmap-sync.sh --check --worktrees`. Never edit the gw-docs checkout from here; the roadmap changes through a gw-docs worktree and PR.
3. Read the `DRIFT` lines and act on each:
   - `missing-child entry=NNN repo=R`: the program expects repository R and no child spec names the entry. Create it with `speckit.gw.split` in the program home, or remove R from the entry's `Repos` and the coordination file when the scope changed.
   - `status entry=NNN roadmap=S children=T`: the entry's status lags its children (for example every child implemented and the entry still in-progress). Run `--write` in a gw-docs worktree.
   - `unknown-entry` / `unknown-parent`: a child spec names a roadmap entry or program dir that does not exist. Fix the child's frontmatter (`spec-frontmatter.sh set`) or add the entry with `/speckit-roadmap-write` in gw-docs.

## Completion

Report the final `PASS|FAIL roadmap-sync` line, every `WROTE` and `DRIFT` line, and, when the roadmap was written, remind the user to commit `specs/roadmap.md` in the gw-docs worktree.
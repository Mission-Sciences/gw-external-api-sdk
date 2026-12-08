---
name: speckit-gw-worktree-start
description: Start the calling Spec Kit command in its own git worktree under $PROJECT_ROOT/worktrees/ (created from a fresh origin default branch, reused when it exists)
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: General Wisdom
  source: gw:commands/speckit.gw.worktree-start.md
---

# GW Worktree Start: one worktree per artifact-producing command

Registered for writers with intended hook priority 1. Priority metadata does not prove runtime dispatch order or that Companion's mint and START capture wait for this hook. Verify the active worktree before dispatching any writer; do not claim this hook retroactively protects earlier writes.

## User Input

```text
$ARGUMENTS
```

Optional: `<kind> <name>`. When empty, derive both from the command that triggered this hook:

| Calling command | kind | name |
|-----------------|------|------|
| `/speckit-specify` | `feat` | the feature description the user typed |
| `/speckit-clarify`, `/speckit-plan`, `/speckit-checklist`, `/speckit-tasks`, `/speckit-implement`, `/speckit-converge` | `feat` | the basename of explicit `feature_directory` in `.specify/feature.json`: component `.specify/specs/<NNN-name>`, or program `specs/<NNN-name>` only in gw-docs |
| `/speckit-constitution` | `gov` | `constitution` |
| `/speckit-gw-bug-intake`, `/speckit-bug-assess`, `/speckit-bug-fix` | `bug` | the bug signal the user typed |
| `/speckit-assess-intake` (and the later assess steps) | `assess` | the assessment topic |
| `/speckit-roadmap-write`, `/speckit-roadmap-debrief`, `/speckit-roadmap-sync` | `roadmap` | `roadmap` |

## Steps

1. Run `.specify/extensions/gw/scripts/bash/worktree-start.sh <kind> "<name>"` from the repository root. It creates `$PROJECT_ROOT/worktrees/<repo>/<branch>` from a freshly fetched `origin/<default branch>` (`feat/<short-name>`, `bug/<slug>`, `assess/<slug>`, `chore/constitution`, `chore/roadmap`), reuses the worktree when it exists, and changes nothing when the session is already on a non-default branch inside `$PROJECT_ROOT/worktrees/`. The only stdout line is the absolute worktree path; call it `WORKTREE`.
2. Switch the session into `WORKTREE`:
   - **Claude Code:** call the `EnterWorktree` tool with `path` set to `WORKTREE`. Skip it when the session's working directory already is `WORKTREE`.
    - **Other hosts (including opencode):** switch the session when supported; otherwise use only absolute paths under `WORKTREE` for every file read and write, and run every shell command in `WORKTREE`.
3. Every later step of the calling command, including its remaining hooks, works in `WORKTREE`. Do not write to the checkout you started in.

If the script fails, report its message and stop; the calling command must not continue in a shared checkout.

## Completion

Report `WORKTREE` and its branch.
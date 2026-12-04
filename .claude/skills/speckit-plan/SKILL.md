---
name: speckit-plan
description: 'GW routing: delegates to the companion extension''s plan command'
argument-hint: "Optional guidance for the planning phase"
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: github-spec-kit
  source: preset:gw
user-invocable: true
disable-model-invocation: false
---

# Speckit Plan Skill

<!-- gw-routing: plan -->
For `specify`, require an explicit target feature directory before delegating. Components use `.specify/specs/<NNN-name>/` in every repo (including gw-docs). Only cross-repo program parents use `gw-docs/specs/<NNN-name>/` logically, or `specs/<NNN-name>/` in the gw-docs worktree. Preserve that target in the input below. If no target is supplied, stop and report `BLOCKED automatic mint: Companion 0.28.0 defaults to root specs/; GW-owned mint adaptation required`. Do not mint, write feature.json or run capture/hooks here. This is a command-level guard, not proof of runtime dispatch enforcement. Verify the intended worktree before dispatch; hook priority metadata does not guarantee mint/START occurs after worktree setup.

Run `/speckit-companion-plan` with exactly this input:

```text
$ARGUMENTS
```

Do this and nothing else. Do not run the Spec Kit extension hooks (`hooks.before_plan` and `hooks.after_plan` in `.specify/extensions.yml`) from this command: `/speckit-companion-plan` runs that single before/after pass itself. Report its result unchanged.

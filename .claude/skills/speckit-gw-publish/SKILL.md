---
name: speckit-gw-publish
description: 'A0 proposal-only publication boundary: return DRAFT without staging, committing, pushing or creating/merging a PR; the full A0→push→PR→CI→merge workflow is implemented in gw-agents workflows'
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: General Wisdom
  source: gw:commands/speckit.gw.publish.md
---

# GW Publish: proposal-only boundary (A0)

**Version**: 2.0.0 (A0 breaking change - proposal-only mode)

**Status**: A0 implementation - proposal-only boundary. Real publication is handled by workflow gates.

Registered as a post-command hook with priority metadata 30. Actual hook dispatch ordering is a separate runtime contract; this command does not establish it. Stay in the calling command's worktree. A0 limits this publisher only, not earlier command/capture effects or other workflow push tails.

## Full Publication Workflow (Standard Path)

The standard publication pathway is the full **A0→push→PR→CI→merge** lifecycle:

1. **A0 (proposal)**: This `publish.sh` script proposes changes without effects (returns `DRAFT publish proposal`)
2. **Push**: Push the feature branch to origin (`push-branch.sh`)
3. **PR**: Open or reuse a pull request (`create-pr.sh`, `request-review.sh`)
4. **CI Wait**: Wait for PR check to complete (`wait-for-ci.sh`)
5. **Trigger CI**: If CI didn't auto-trigger, manually trigger it (`trigger-pr-ci.sh`)
6. **Merge**: Once CI is green and branch is in sync, merge the PR (`merge-pr.sh`)

This workflow is implemented in the following gw-agents workflows:
- `gw-add-feature.yml` - for new features
- `gw-fix-bug.yml` - for bug fixes
- `gw-refactor.yml` - for behavior-preserving refactors
- `gw-epic.yml` - for multi-repo programs (the parent-level PR is merged first, then the child orchestrations run)

## A0 Breaking Changes

**Version 2.0.0**: The publisher now defaults to `draft` mode. It proposes changes but never commits, pushes, or creates PRs. Real publication is handled by workflow gates after A0 proposes changes.

## User Input

```text
$ARGUMENTS
```

Optional: `<kind> <step> [--disposition draft|proposal]`. When empty, derive both from the command that triggered this hook:

| Calling command | kind step |
|-----------------|-----------|
| `/speckit-constitution` | `gov constitution` |
| `/speckit-specify`, `/speckit-clarify`, `/speckit-plan`, `/speckit-checklist`, `/speckit-tasks`, `/speckit-implement`, `/speckit-converge` | `feat specify`, `feat clarify`, `feat plan`, `feat checklist`, `feat tasks`, `feat implement`, `feat converge` |
| `/speckit-bug-assess`, `/speckit-bug-test` | `assess intake`, `assess research`, `assess define`, `assess shape`, `assess decide` |
| `/speckit-assess-intake`, `/speckit-assess-research`, `/speckit-assess-define`, `/speckit-assess-shape`, `/speckit-assess-decide` | `assess intake`, `assess research`, `assess define`, `assess shape`, `assess decide` |
| `/speckit-roadmap-write`, `/speckit-roadmap-debrief`, `/speckit-roadmap-sync` | `roadmap write`, `roadmap debrief`, `roadmap sync` |

## Disposition

| Disposition | Behavior |
|-------------|----------|
| `draft` (default) | Propose changes without effects. Returns `DRAFT publish proposal`. |
| `proposal` | Synonymous with `draft`. Propose changes without effects. |
| `publish` | **UNAVAILABLE** - Returns error 10 without effects. |

## Steps

1. Run `.specify/extensions/gw/scripts/bash/publish.sh <kind> <step> --disposition draft` from the worktree root. Do not substitute another publisher or manual mutation when this returns DRAFT. The script:
   - **A0 proposal-only mode**: Validates arguments, rejects unsupported dispositions, and returns `DRAFT publish proposal` with **zero effects**:
     - No file staging (`git add`)
     - No commit (`git commit`)
     - No push (`git push`)
     - No PR creation
     - No merge (`git merge`)
     - No gate execution
     - No helper sourcing
   - **Explicit publish**: Return exit 10 with a fixed error message, **no effects**
   - **Invalid or ambiguous arguments**: Return exit 2 without effects; duplicate options and unsupported kind/step combinations are invalid
   - A0 exits 0 when draft mode is active (proposed but not enacted)

## A0 Limitations

- **No Git mutation**: Working tree, index, HEAD, refs, and remote state are unchanged
- **No PR creation**: No pull requests are created or merged
- **No gates inside this proposal operation**: No validation PASS is claimed; mandatory validation still applies before any separately authorized commit or push
- **No helper sourcing**: `lifecycle-lib.sh` and gate helpers are not sourced
- **No dispatch**: The publisher does not invoke external services or tools

## Completion

Report the proposal message. No PR number, URL, or merge status is available. A0 is a bounded proposal-only increment; the full publication workflow is handled by the gw-agents workflow gates.

## Migration

A0 (proposal-only) is the current implementation. Real publication is handled by workflow gates after A0 proposes changes. The standard workflow is now:

```
A0 proposes → push branch → open PR → wait for CI → trigger CI (if needed) → merge PR
```

Do not rely on A0 alone for any operational workflow requiring actual publication. The workflow gates provide the complete publication path.
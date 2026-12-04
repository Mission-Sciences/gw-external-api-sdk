---
name: speckit-roadmap-debrief
description: Read-only post-implementation review — check the implemented spec against
  its roadmap entry's outcome and scope, classify any drift, and propose marking the
  entry verified.
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: github-spec-kit
  source: preset:gw
user-invocable: true
disable-model-invocation: false
---

# Speckit Roadmap Debrief Skill

<!-- gw-hook-shim: speckit.roadmap.debrief -->
## Pre-Execution Checks

<!-- gw-hook-shim: before_roadmap_debrief -->
**Check for extension hooks (before speckit.roadmap.debrief)**:
- Check if `.specify/extensions.yml` exists in the project root.
- If it exists, read it and look for entries under the `hooks.before_roadmap_debrief` key.
- If the YAML cannot be parsed or is invalid, do not skip silently: tell the user that `.specify/extensions.yml` could not be read (include the parser error) and that no hooks were checked, then continue normally.
- Filter out hooks where `enabled` is explicitly `false`. Treat hooks without an `enabled` field as enabled by default.
- Run the remaining hooks in ascending `priority` order (default 10). Do **not** interpret hook `condition` expressions: a hook with no `condition`, or a null/empty one, is executable; a hook with a non-empty `condition` is skipped.
- When constructing command invocations from hook command names, replace dots (`.`) with hyphens (`-`). For example, `speckit.git.commit` → `/speckit-git-commit`.
- For each executable hook, output the following based on its `optional` flag:
  - **Optional hook** (`optional: true`):
    ```
    ## Extension Hooks

    **Optional Pre-Hook**: {extension}
    Command: `/{command}`
    Description: {description}

    Prompt: {prompt}
    To execute: `/{command}`
    ```
  - **Mandatory hook** (`optional: false`):
    ```
    ## Extension Hooks

    **Automatic Pre-Hook**: {extension}
    Executing: `/{command}`
    EXECUTE_COMMAND: {command}

    Wait for the result of the hook command before proceeding to Execution.
    ```
    After emitting the block above you MUST actually invoke the hook and wait for it to finish before continuing. Run it the same way you would run the command yourself in this agent/session (the invocation may differ from the literal `{command}` id shown above, e.g. a skills-mode agent runs it as `/skill:speckit-...` or `$speckit-...`). Emitting the block alone does not run the hook.
- If no hooks are registered or `.specify/extensions.yml` does not exist, skip silently.
- A `speckit.gw.worktree-start` hook moves the session into a worktree: everything after it, including the command below and the post-execution hooks, works there.

## Execution


## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding (if not empty).

## Goal

After implementing a spec, check whether what was built matches what the roadmap said it
should deliver — its **outcome** and **scope** — classify any drift, and propose the next
status. Catch divergence at the moment it happens, and distinguish "the implementation is
wrong" from "the roadmap is stale."

## Operating Constraints

- **STRICTLY READ-ONLY.** Do not modify the roadmap, the spec, or implementation files. The
  only output is a review report that **proposes** changes; never apply them.
- **Constitution authority.** A `governed-by` constraint/ADR violation is automatically a
  🎯 Must-Address finding.
- **No new judgment in scripts.** Reuses the already-tested `load-config` and core
  `check-prerequisites`; adds no deterministic logic of its own.

## Outline

1. Run `.specify/extensions/roadmap/scripts/bash/load-config.sh` from the repo root (the loader substitutes the correct platform-specific
   `load-config` path from this command's `scripts:` frontmatter); parse `roadmap_path`,
   `roadmap_exists`, `adr_dir`, `adr_present`. Resolve the active feature via the core
   `.specify/scripts/bash/check-prerequisites.sh --json --paths-only` script.

2. **Graceful preconditions:**
   - If `roadmap_exists` is false → report that and suggest `/speckit.roadmap.write`. Stop.
   - If no active feature resolves → ask which spec to debrief (do not guess).

3. **Match the implemented spec to its ledger entry** (spec-dir → title → number,
   tolerating numbering drift). If none matches → report the spec is not on the roadmap and
   suggest adding it; stop. If the match is **ambiguous** → list candidates and ask.

4. **Read the inputs to compare**: the matched entry (outcome, scope in/out, `governed-by`),
   `spec.md`, and the **implemented artifacts referenced by the spec's scope/tasks** (keep
   the review bounded — do not scan the whole repository).

5. **Classify drift** (each finding gets a severity 🎯/💡/🤔):
   - **outcome-miss** — the implementation does not deliver the entry's stated outcome. A
     *partial* implementation is an outcome-miss; name the unmet portion.
   - **scope-creep** — built into `scope (out)` or beyond `scope (in)`.
   - **constraint-violation** — breaks a `governed-by` constraint/ADR → always 🎯 Must-Address.
   - **roadmap-stale** — the implementation is correct but the entry no longer reflects what
     was actually decided; the **roadmap** is wrong, not the spec. Classify it this way and
     propose amending the roadmap via `/speckit.roadmap.write`; do NOT report the
     implementation as defective.

6. **Write the report** to `FEATURE_DIR/roadmap-reviews/debrief-{timestamp}.md` using
   `.specify/extensions/roadmap/templates/review-report-template.md` (kind =
   "Post-Implementation Debrief"): Surfaced Context, classified Findings table, Findings
   Summary (capped at the configured `max_findings`; aggregate overflow), a verdict
   (✅ PROCEED / ⚠️ PROCEED WITH UPDATES / 🛑 RETHINK), and Recommended Actions. Create
   `roadmap-reviews/` if needed; never overwrite a prior report.

7. **Propose the status transition** in Recommended Actions: propose `verified` **only when
   the outcome is met AND there are no 🎯 Must-Address findings**; otherwise do not propose
   verified (note a lesser status or none). Instruction only — applied via
   `/speckit.roadmap.write`.

8. **Report** the verdict and the report path to the user.


## Mandatory Post-Execution Hooks

<!-- gw-hook-shim: after_roadmap_debrief -->
Only enter this section after the command above wrote its output in this run. **You MUST complete it before reporting completion to the user.**

Check if `.specify/extensions.yml` exists in the project root.
- If it does not exist, or no hooks are registered under `hooks.after_roadmap_debrief`, skip to the completion report.
- If it exists, read it and look for entries under the `hooks.after_roadmap_debrief` key.
- If the YAML cannot be parsed or is invalid, do not skip silently: tell the user that `.specify/extensions.yml` could not be read (include the parser error) and that no hooks were checked, then continue to the completion report.
- Filter out hooks where `enabled` is explicitly `false`. Treat hooks without an `enabled` field as enabled by default.
- Run the remaining hooks in ascending `priority` order (default 10). Do **not** interpret hook `condition` expressions: a hook with no `condition`, or a null/empty one, is executable; a hook with a non-empty `condition` is skipped.
- When constructing command invocations from hook command names, replace dots (`.`) with hyphens (`-`). For example, `speckit.git.commit` → `/speckit-git-commit`.
- For each executable hook, output the following based on its `optional` flag:
  - **Optional hook** (`optional: true`):
    ```
    ## Extension Hooks

    **Optional Hook**: {extension}
    Command: `/{command}`
    Description: {description}

    Prompt: {prompt}
    To execute: `/{command}`
    ```
  - **Mandatory hook** (`optional: false`):
    ```
    ## Extension Hooks

    **Automatic Hook**: {extension}
    Executing: `/{command}`
    EXECUTE_COMMAND: {command}
    ```
    After emitting the block above you MUST actually invoke the hook and wait for it to finish, the same way you would run the command yourself in this agent/session. Emitting the block alone does not run the hook.

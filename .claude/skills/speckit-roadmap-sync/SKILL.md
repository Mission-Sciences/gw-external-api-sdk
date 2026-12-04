---
name: speckit-roadmap-sync
description: Read-only reconciliation — detect drift between the roadmap ledger and
  the specs on disk (orphans, phantom entries, status drift, dependency contradictions,
  superseded ADRs).
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: github-spec-kit
  source: preset:gw
user-invocable: true
disable-model-invocation: false
---

# Speckit Roadmap Sync Skill

<!-- gw-hook-shim: speckit.roadmap.sync -->
## Pre-Execution Checks

<!-- gw-hook-shim: before_roadmap_sync -->
**Check for extension hooks (before speckit.roadmap.sync)**:
- Check if `.specify/extensions.yml` exists in the project root.
- If it exists, read it and look for entries under the `hooks.before_roadmap_sync` key.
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

Reconcile the whole roadmap ledger against reality — the `specs/` directories on disk and,
when present, the ADRs — to keep the roadmap honest across all specs. This is a manual,
on-demand, project-wide check (unlike the per-spec brief/debrief hooks).

## Operating Constraints

- **STRICTLY READ-ONLY.** The only output is a reconciliation report that **proposes** fixes;
  never apply them.
- **No new judgment in scripts.** Reuses the already-tested `load-config`; enumerates `specs/`
  by plain directory listing (no new script, no brittle parsing).

## Outline

1. Run `.specify/extensions/roadmap/scripts/bash/load-config.sh` from the repo root (the loader substitutes the correct platform-specific
   `load-config` path from this command's `scripts:` frontmatter); parse `roadmap_path`,
   `roadmap_exists`, `adr_dir`, `adr_present`.

2. **Graceful preconditions:** if `roadmap_exists` is false → report that and suggest
   `/speckit.roadmap.write`; stop. If `specs/` is empty or absent → note "no specs on disk"
   (pre-commitment entries are still fine) and continue.

3. Read the roadmap ledger. Enumerate the spec directories on disk by listing `specs/*/`.

4. **Reconcile the WHOLE ledger, with STATUS as the pivot** for disk-existence expectations:
   - `undecided` / `needs-info` / `planned` (pre-commitment) → **no** spec dir expected. If a
     dir exists → **status-lagging** (suggest advancing to `specced` / `in-progress`).
   - `specced` / `in-progress` / `implemented` / `verified` (lifecycle) → a non-empty spec dir
     expected. If the dir is absent OR effectively empty → **phantom-entry**. "Effectively
     empty" = a cheap signal: `spec.md` missing or still the unfilled template (do NOT deep-scan
     content — this avoids false-flagging a freshly created spec dir). **Exception:** an entry
     with NO `spec dir:` pointer is a *process/bootstrap entry* (work not delivered as a
     numbered spec) — report it as an informational "process entry", NOT a phantom.
   - `deferred` / `abandoned` (off-ramp) → dir optional; if present with recent activity →
     **abandoned-but-active** (flag for review).
   - **orphan-spec** — a `specs/NNN-*/` dir with no matching ledger entry → suggest adding it.
   - **dependency-contradiction** — an entry `depends-on` a reference that, resolved against
     the ledger's own entries, is missing or `abandoned`.
   - **superseded-ADR** — an entry `governed-by` an ADR marked superseded (only when
     `adr_present`).

5. **Write the report** to `.specify/memory/roadmap-sync-{timestamp}.md` (roadmap-level, not
   per-feature) using `.specify/extensions/roadmap/templates/review-report-template.md`
   (kind = "Roadmap Sync"). Group findings by divergence type, with a per-type count summary
   at the top, capped at the configured `max_findings` (aggregate any overflow). Include a
   verdict and Recommended Actions. Never overwrite a prior report.

6. **Propose** reconciling actions (add orphan to roadmap, advance status, investigate
   phantom, resolve dependency, supersede entry) as instructions only — apply via
   `/speckit.roadmap.write`. Report the verdict and report path to the user.


## Mandatory Post-Execution Hooks

<!-- gw-hook-shim: after_roadmap_sync -->
Only enter this section after the command above wrote its output in this run. **You MUST complete it before reporting completion to the user.**

Check if `.specify/extensions.yml` exists in the project root.
- If it does not exist, or no hooks are registered under `hooks.after_roadmap_sync`, skip to the completion report.
- If it exists, read it and look for entries under the `hooks.after_roadmap_sync` key.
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

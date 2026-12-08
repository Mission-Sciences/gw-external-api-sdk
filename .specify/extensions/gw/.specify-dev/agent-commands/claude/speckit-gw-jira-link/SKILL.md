---
name: speckit-gw-jira-link
description: Parent a program child spec's Jira Epic under the program Objective and add Blocks links between sibling Epics from coordination.json
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: General Wisdom
  source: gw:commands/speckit.gw.jira-link.md
---

# GW Jira Link: program hierarchy

Connect a child spec's Jira issues to its program. Registered after `/speckit-tasks` with intended priority after `speckit.jira.specstoissues`; metadata is not proof of runtime order. Child and sibling mappings live in `<repo>/.specify/specs/<NNN-name>/`, including gw-docs component children; only the program parent mapping uses `gw-docs/specs/`. The jira extension (v3.0.0) records what it created in `<feature dir>/jira-mapping.json`; the spec issue's key is `.epic.key` whatever its issue type. Hierarchy: the program spec in gw-docs is an **Objective**, each child spec is an **Epic** under it (relationship `Parent`), phases are Stories and tasks are Sub-tasks. All of it lives in the company-managed `GWC` Jira project, where Objective is hierarchy level 2, above Epic.

## User Input

```text
$ARGUMENTS
```

Optional: `--dry-run` to only print the planned calls.

## Steps

1. Resolve the feature with `.specify/scripts/bash/check-prerequisites.sh --json --paths-only` and read `FEATURE_DIR`.
2. Plan: `.specify/extensions/gw/scripts/bash/jira-link.sh --feature-dir "$FEATURE_DIR" --dry-run`. It prints `SKIP` and exits 0 for a standalone spec (no `parent:` frontmatter) or when `jira-mapping.json` does not exist yet (the jira hook was declined); stop there. This replaces a hook condition: Spec Kit 1.3.2 agents skip hooks that carry a `condition`.
3. Apply: run the same command without `--dry-run`. It reads the child Epic first (`get_issue` fields `parent,issuelinks,labels`) and writes only what is missing, so a rerun is a no-op:
   - `update_issue` `parent` = the program Objective (from the program dir's `jira-mapping.json`, else `coordination.json` `jira_parent`), and adds the `multi-repo-split` label to the full label set.
   - `add_issue_link` `Blocks` for each `depends_on` edge touching this child: inward = the dependency (blocker), outward = the dependent. A sibling without an Epic yet is reported `PENDING` and linked when that sibling runs this command.
   - Records the child Epic key in `coordination.json`, and writes `program_epic: <Objective>` into this spec's frontmatter.
   Jira calls go through the REST skills from `PROJECT_ROOT` (`cd "$PROJECT_ROOT" && npx tsx .claude/skills/jira/<skill>.ts '<json>'`).
4. Verify each created link once with `cd "$PROJECT_ROOT" && npx tsx .claude/skills/jira/get_issue.ts '{"issue_key": "<child Epic>", "fields": "parent,issuelinks"}' 2>/dev/null | jq '{parent: .fields.parent.key, links: [.fields.issuelinks[] | {type: .type.name, inward: .inwardIssue.key, outward: .outwardIssue.key}]}'`: for a Blocks link the `inwardIssue` blocks the `outwardIssue`.

## Completion

Report the final `PASS jira-link` line and every `CALL`, `OK` and `PENDING` line. Remind the user to commit the updated spec frontmatter here and `coordination.json` in the gw-docs worktree.
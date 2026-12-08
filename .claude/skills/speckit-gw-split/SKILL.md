---
name: speckit-gw-split
description: For a multi-repo (program) feature in gw-docs, write its coordination.json and create one child spec per repository in that repository's worktree
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: General Wisdom
  source: gw:commands/speckit.gw.split.md
---

# GW Split: program coordination

Turn a program feature into one child per repository, in dependency order, so `gw-epic` can run `gw-add-feature` in each repository one PR at a time. Runs automatically after `/speckit-tasks`. For a single-repository feature it does nothing.

The parent spec and `coordination.json` live in the program home, `gw-docs/specs/<NNN-name>/`. Child specs live in their component repositories, at `.specify/specs/<branch>/spec.md` in the worktree `$PROJECT_ROOT/worktrees/<repo>/<branch>`, including a gw-docs component child, with this frontmatter:

```yaml
---
parent: "gw-docs/specs/<NNN-name>"   # the program dir
roadmap_entry: "<NNN>"               # the entry in gw-docs specs/roadmap.md
program_epic: ""                     # the program Objective key, filled by speckit.gw.jira-link
---
```

## User Input

```text
$ARGUMENTS
```

Optional: the program Objective's Jira key (for example `GW-1234`) when it already exists.

## Steps

1. Resolve the feature: run `.specify/scripts/bash/check-prerequisites.sh --json --paths-only` from the repository root and read `FEATURE_DIR`.
2. Read `$FEATURE_DIR/affected-repos.json` (written by `/speckit-gw-impact`). If it is missing, run `/speckit-gw-impact` first. If `multi_repo` is not `true`, report "single repository, nothing to split" and stop. If `program` is not `true`, the parent spec is not in the program home: run `/speckit-gw-impact` (it moves the draft to gw-docs) and stop. These checks replace a hook condition: Spec Kit 1.3.2 agents skip hooks that carry a `condition`, so this hook has none and gates itself here.
3. Write the coordination file:

   ```bash
   .specify/extensions/gw/scripts/bash/coordination.sh write \
     --affected "$FEATURE_DIR/affected-repos.json" --feature-dir "$FEATURE_DIR" [--jira-parent <KEY>]
   ```

   Schema of `$FEATURE_DIR/coordination.json`: `{schema_version, feature, program_dir, roadmap_entry, primary_repo, jira_parent, children: [{repo, branch, spec_path, depends_on: [repo], order, jira_key}]}`. `spec_path` is logical (`<repo>/.specify/specs/<branch>/spec.md`, relative to `PROJECT_ROOT`); `.specify/extensions/gw/scripts/bash/program-home.sh resolve <spec_path>` gives a unique worktree match (including nested `feat/foo` branches), then the checkout fallback. Ambiguous worktree matches block resolution.
4. Check the run order: `.specify/extensions/gw/scripts/bash/coordination.sh queue --feature-dir "$FEATURE_DIR"` must exit 0 and list libraries first and Pact consumers before producers.
5. Create the child specs: `.specify/extensions/gw/scripts/bash/child-specs.sh --feature-dir "$FEATURE_DIR"`. It creates (or reuses) each child's worktree, creates `.specify/specs/<branch>/spec.md` there when missing, and sets the frontmatter above. It prints `{repo, branch, worktree, spec}` per child; a branch differs from the program name only when that repository's component scope already used the number (`program-home.sh numbers --repo <repo> --component`, even for gw-docs).
6. For each child, write the body of its `spec` (keep the frontmatter): a self-contained feature description for that repository only, following `mx-skills/skills/_shared/multi-repo-issue-split.md`:
   - Only that repository's slice of the work: the user stories, requirements and `tasks.md` entries that touch it. Name the repository explicitly.
   - What it depends on (`depends_on`) and what must already be merged or published, for example "`@gw/ui` 3.2.0 published" or "consumer pact for `GET /v1/x` on the broker".
   - Its sync obligations: Go JSON tags camelCase matching the TypeScript field names, Pact consumer contracts in the consumer's `pact/consumers/` before the producer implements, and `gw-e2e` `api/**` and `tests/integration/flows/**` updates after a route change.
   - A link back to the parent spec (`gw-docs/specs/<NNN-name>/spec.md`).
7. Make sure `gw-docs/specs/roadmap.md` has the program entry `### <NNN> — <title>  [status: specced]` with `- **Spec dir:** specs/<NNN-name>/` and `- **Repos:** <children, comma separated>` (roadmap extension format; use `/speckit-roadmap-write` when the entry is missing).
8. Jira: the program spec becomes an **Objective** (gw-docs' jira config) when `speckit.jira.specstoissues` runs next; each child spec becomes an **Epic** in its own repository's run, and `speckit.gw.jira-link` there parents it under the Objective and adds the Blocks links. Never create Jira issues here or outside the jira extension; the multi-repo-issue-guard hook blocks out-of-band multi-repo issues.

## Completion

Report the children in run order with their worktrees and spec paths, and tell the user to commit the program dir and roadmap entry in the gw-docs worktree, then run the `gw-epic` workflow. The parent specs are published and merged before the children run: `gw-epic` does this after its children gate. When the children are started by hand instead, push the gw-docs branch and merge its PR first, then run `gw-add-feature` in each child worktree, in this order. Acceptance evidence and the delivered roadmap status land afterwards as a second gw-docs change from a fresh worktree.
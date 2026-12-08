---
name: speckit-gw-impact
description: Fill in the spec's Affected repositories section from the GW repository graph and record whether the feature spans several repos
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: General Wisdom
  source: gw:commands/speckit.gw.impact.md
---

# GW Impact: affected repositories

Decide which GW repositories the current feature changes, in which order the work must land, and why. Fill in the spec's **Affected repositories** section and save the result next to the spec so `/speckit-gw-split` can act on it. Runs automatically after `/speckit-specify`.

**Program home.** Multi-repo features are programs. Their parent spec, its `coordination.json` and the program roadmap (`specs/roadmap.md`) live in the program home, `$PROJECT_ROOT/gw-docs/specs/` (`.specify/extensions/gw/scripts/bash/program-home.sh home` prints the home repository). Every repository's standalone and child component specs use `.specify/specs/`, including gw-docs. A child spec's frontmatter names its program with `parent:`. Use explicit feature directories: Companion 0.28.0 still mints root `specs/` by default; relocation does not enforce the component creation default.

## User Input

```text
$ARGUMENTS
```

Optional: extra repository names (comma separated), or `route-change` when a producer route is renamed, split, merged or removed.

## Inputs and rules

- `PROJECT_ROOT` is the GW workspace that holds every repository (it contains `.claude/repositories.json` and `gw-agents/`). Use the environment variable when set; otherwise the nearest ancestor directory of this repository that contains `.claude/repositories.json`.
- Repository metadata: `$PROJECT_ROOT/.claude/repositories.json`, a JSON **array** of objects (`name`, `category`, `deprecated`, `replacedBy`, `is_api_repo`, `pact_role`). Dependency graph: `$PROJECT_ROOT/gw-agents/config/repository-graph.json`, a JSON **object** `{version, edges: [{from, to, type, label}]}`. Never assume the graph is an array.
- Repository detection reuses mx-skills' `skills/_shared/multi-repo-detect.ts` (the same keyword mapping the multi-repo-issue-guard hook uses). Never copy or re-implement that mapping.
- Ordering rules come from `${GW_DOCS_PATH}/reference/cross-repo-sync.md` and `mx-skills/skills/_shared/multi-repo-issue-split.md`: libraries publish first (`gw-ui`, `gw-go-common`, `gw-sdk` block their consumers), Pact consumer contracts land before the producer implements them, and a producer route change is followed by the `gw-e2e` route-helper sync.
- The helper script below applies all of this deterministically. Do not reorder its result by hand; if the order looks wrong, fix the inputs (repository names, `--route-change`) and run it again.

## Steps

1. Resolve the feature: run `.specify/scripts/bash/check-prerequisites.sh --json --paths-only` from the repository root and read `FEATURE_DIR` and `FEATURE_SPEC`. Stop with an error if `FEATURE_SPEC` does not exist.
   - **Child spec.** If `.specify/extensions/gw/scripts/bash/spec-frontmatter.sh get "$FEATURE_SPEC" parent` prints a value, this is a program child: it covers this repository only. Skip steps 2 to 6, set `**Multi-repo**:` to `no (child of <parent>)` and report the parent. If the spec has no `parent:` but `program-home.sh child-of --repo <this repo> --branch "$(git branch --show-current)"` finds one, restore the frontmatter from its output with `spec-frontmatter.sh set "$FEATURE_SPEC" parent <parent> roadmap_entry <roadmap_entry> program_epic <program_epic>` (re-specifying a child can drop it) and treat the spec as a child.
2. Read the spec. List any repositories the spec changes that are named only implicitly (for example "the admin dashboard" means `gw-admin-dashboard`; all `/admin/*` pages live there; user-facing pages live in `gw-next`). Check every name against `repositories.json`; never guess a repository's scope.
3. Decide whether a producer HTTP route is renamed, split, merged or removed. If so, pass `--route-change`.
4. Run the helper from the repository root:

   ```bash
   .specify/extensions/gw/scripts/bash/affected-repos.sh \
     --detect-file "$FEATURE_SPEC" \
     --repos "<implicit repos from step 2, comma separated>" \
     [--route-change] > "$FEATURE_DIR/affected-repos.json"
   ```

   It exits 1 on an unknown or deprecated repository (use the `replacedBy` it names) or a dependency cycle; fix the input and rerun. The output is `{multi_repo, primary_repo, detected, repos: [{order, repo, category, role, depends_on, reasons}]}`.
5. Replace the table under `## Affected repositories` in `FEATURE_SPEC` with one row per entry of `repos`, in `order`: Order, Repository, Role, Depends on (comma separated or `-`), Reason (the `reasons`, joined with `; `, plus one short sentence on what changes in that repository). Set the `**Multi-repo**:` line to `yes` or `no` from `multi_repo`. If the spec has no such section, add it at the end.
6. Keep `$FEATURE_DIR/affected-repos.json`; it is the multi-repo flag `/speckit-gw-split` reads after tasks are generated. Its `program` field is `true` when this repository is the program home (the home is then not a child unless `--repos` names it).
7. **Move a multi-repo draft to the program home.** When `multi_repo` is `true` and `program` is `false`, the spec was drafted in a component repository. Run `.specify/extensions/gw/scripts/bash/program-home.sh relocate --feature-dir "$FEATURE_DIR"`: it creates the gw-docs worktree `$PROJECT_ROOT/worktrees/gw-docs/<NNN-name>` (NNN = the next free number in gw-docs `specs/`) and moves the feature directory there. Then rerun this command from that worktree so `affected-repos.json` is recomputed with `program: true`, and **stop**: clarify, plan and tasks continue in the gw-docs worktree (or start `gw-epic` there). Tell the user the draft branch in this repository can be deleted. In a running workflow, reject its next gate.

## Completion

Report the ordered repository list and whether the feature is multi-repo. For a multi-repo feature, report the program dir (`gw-docs/specs/<NNN-name>`), remind the user that one PR is open per repository at a time, and that `gw-epic` (run from gw-docs) runs the children in this order.
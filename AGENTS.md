# gw-external-api-sdk - agent guidance

<!-- speckit:begin -->
<!-- Rendered by gw-agents scripts/speckit-sync.sh from templates/repo/AGENTS.md.tpl. Edit the template, not this block; text outside the block belongs to this repository. -->
## Spec Kit in gw-external-api-sdk

`gw-external-api-sdk` is a `library` repository. Changes here are specified, planned, tasked and implemented with [Spec Kit](https://github.com/github/spec-kit), installed from the gw-agents manifest `config/speckit-extensions.json`; `gw-agents/scripts/speckit-sync.sh --status gw-external-api-sdk` reports drift. Read `.specify/memory/constitution.md` before acting: its rules apply to every change.

When a defect is found — in any file, pre-existing or new — record it with `speckit.gw.bug-intake` and resolve it through the `speckit.bug.*` lifecycle before continuing. Never suppress or skip to work around it.

Command names: opencode runs `/speckit.<name>`; Claude Code runs the skill `/speckit-<name>` (dots become hyphens, so `speckit.gw.bug-intake` is `/speckit-gw-bug-intake`). Core commands: `constitution`, `specify`, `clarify`, `plan`, `tasks`, `analyze`, `checklist`, `implement`, `converge`.

### Workflows

Start work with a workflow, from a worktree of this repository:

```bash
specify workflow run <workflow> -i spec="<description>"   # gw-fix-bug: -i signal=<source>
# gw-epic also requires -i feature_directory="specs/<NNN-name>" in a gw-docs worktree.
```

| Workflow | Use when | Inputs |
|----------|----------|--------|
| `gw-add-feature` | A new feature or behavior change in this repository | `spec` (required), `integration` (default `auto`) |
| `gw-fix-bug` | A bug, starting from its signal (see Bug intake); reproduction comes before the fix | `signal` (required), `integration` (default `auto`) |
| `gw-refactor` | A behavior-preserving restructuring; the description states the behavior that must not change | `spec` (required), `integration` (default `auto`) |
| `gw-epic` | A change that spans several repositories; run it from a gw-docs worktree (the program home): parent spec in gw-docs specs/<NNN-name>/, published and merged before the children run, then one child spec and one PR per repository in dependency order, then a closing gw-docs change for evidence and roadmap status | `spec` (required), `feature_directory` (required), `integration` (default `auto`) |
| `gw-sync-branch` | The working branch is behind its target: merge or rebase, re-run the local gate, push | `sync_mode` (default `merge`), `target_branch` (default `origin/main`) |
| `gw-add-repository` | Add a new repository to the registry | `repo` (required), `category` (default `core`), `description` (required) |
| `gw-deprecate-repository` | Deprecate an existing repository | `repo` (required), `note`, `replacedBy` |
| `gw-catalog-maintain` | Add or update a repository's Backstage catalog-info.yaml | `repo` (required) |

Review gates pause for `approve` or `reject`; reject stops the run.

### Bug intake

`gw-fix-bug` (and `speckit.gw.bug-intake <signal>`) accepts these signals:

| Signal | Source |
|--------|--------|
| `sentry:<issue-id or url>` | Sentry issue: stack trace, breadcrumbs, release, environment, event count |
| `jira:<KEY>` | User-reported Jira bug |
| `feedback:<id>` | gw-feedback-api report |
| `recording:<KEY>[:<attachment-id>]` | Page-recorder session |
| free text | A description with reproduction steps |

The intake writes `.specify/bugs/<slug>/signal.md` with PII redacted at capture, then hands off to `speckit.bug.assess` (reproduction first, ranked hypotheses), `speckit.bug.fix` and `speckit.bug.test`.

### Extensions

| Extension | Version | Commands |
|-----------|---------|----------|
| `companion` | 0.30.0 | `speckit.companion.before-step`, `speckit.companion.after-specify`, `speckit.companion.after-plan`, `speckit.companion.after-tasks`, `speckit.companion.after-implement`, `speckit.companion.before-converge`, `speckit.companion.after-converge`, `speckit.companion.before-bug`, `speckit.companion.after-bug`, `speckit.companion.status`, `speckit.companion.resume`, `speckit.companion.amend`, `speckit.companion.specify`, `speckit.companion.plan`, `speckit.companion.tasks`, `speckit.companion.implement`, `speckit.companion.classify`, `speckit.companion.mark-complete`, `speckit.companion.auto`, `speckit.companion.doctor`, `speckit.companion.on-prompt`, `speckit.companion.on-stop` |
| `gw` | 2.1.2 | `speckit.gw.impact`, `speckit.gw.split`, `speckit.gw.roadmap-sync`, `speckit.gw.jira-link`, `speckit.gw.bug-intake`, `speckit.gw.worktree-start`, `speckit.gw.publish`, `speckit.gw.cleanup` |
| `roadmap` | 0.1.1 | `speckit.roadmap.write`, `speckit.roadmap.brief`, `speckit.roadmap.debrief`, `speckit.roadmap.sync` |
| `assess` | 1.0.2 | `speckit.assess.intake`, `speckit.assess.research`, `speckit.assess.define`, `speckit.assess.shape`, `speckit.assess.decide` |
| `bug` | 1.0.2 | `speckit.bug.assess`, `speckit.bug.fix`, `speckit.bug.test` |
| `jira` | 3.0.0 | `speckit.jira.specstoissues`, `speckit.jira.discover-fields`, `speckit.jira.sync-status` |

### Hooks

The configured hooks and intended priority order are listed below. Registration metadata is not a runtime ordering guarantee:

| Event | Command | Extension | Runs |
|-------|---------|-----------|------|
| `after_constitution` | `speckit.roadmap.write` | `roadmap` | offered (optional) |
| `after_constitution` | `speckit.gw.publish` | `gw` | automatically |
| `after_constitution` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_specify` | `speckit.gw.worktree-start` | `gw` | automatically |
| `before_specify` | `speckit.companion.before-step` | `companion` | automatically |
| `after_specify` | `speckit.companion.after-specify` | `companion` | automatically |
| `after_specify` | `speckit.gw.impact` | `gw` | automatically |
| `after_specify` | `speckit.gw.publish` | `gw` | automatically |
| `after_specify` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_plan` | `speckit.gw.worktree-start` | `gw` | automatically |
| `before_plan` | `speckit.companion.before-step` | `companion` | automatically |
| `after_plan` | `speckit.companion.after-plan` | `companion` | automatically |
| `after_plan` | `speckit.gw.publish` | `gw` | automatically |
| `after_plan` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_tasks` | `speckit.gw.worktree-start` | `gw` | automatically |
| `before_tasks` | `speckit.companion.before-step` | `companion` | automatically |
| `after_tasks` | `speckit.companion.after-tasks` | `companion` | automatically |
| `after_tasks` | `speckit.gw.split` | `gw` | automatically |
| `after_tasks` | `speckit.jira.specstoissues` | `jira` | offered (optional) |
| `after_tasks` | `speckit.gw.jira-link` | `gw` | automatically |
| `after_tasks` | `speckit.gw.publish` | `gw` | automatically |
| `after_tasks` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_implement` | `speckit.gw.worktree-start` | `gw` | automatically |
| `before_implement` | `speckit.companion.before-step` | `companion` | automatically |
| `before_implement` | `speckit.roadmap.brief` | `roadmap` | offered (optional) |
| `after_implement` | `speckit.companion.after-implement` | `companion` | automatically |
| `after_implement` | `speckit.roadmap.debrief` | `roadmap` | offered (optional) |
| `after_implement` | `speckit.gw.roadmap-sync` | `gw` | automatically |
| `after_implement` | `speckit.gw.publish` | `gw` | automatically |
| `after_implement` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_converge` | `speckit.gw.worktree-start` | `gw` | automatically |
| `before_converge` | `speckit.companion.before-converge` | `companion` | automatically |
| `after_converge` | `speckit.companion.after-converge` | `companion` | automatically |
| `after_converge` | `speckit.gw.publish` | `gw` | automatically |
| `after_converge` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_constitution` | `speckit.gw.worktree-start` | `gw` | automatically |
| `before_clarify` | `speckit.gw.worktree-start` | `gw` | automatically |
| `after_clarify` | `speckit.gw.publish` | `gw` | automatically |
| `after_clarify` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_checklist` | `speckit.gw.worktree-start` | `gw` | automatically |
| `after_checklist` | `speckit.gw.publish` | `gw` | automatically |
| `after_checklist` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_bug_intake` | `speckit.gw.worktree-start` | `gw` | automatically |
| `before_bug_assess` | `speckit.gw.worktree-start` | `gw` | automatically |
| `before_bug_assess` | `speckit.companion.before-bug` | `companion` | automatically |
| `after_bug_assess` | `speckit.companion.after-bug` | `companion` | automatically |
| `after_bug_assess` | `speckit.gw.publish` | `gw` | automatically |
| `after_bug_assess` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_bug_fix` | `speckit.gw.worktree-start` | `gw` | automatically |
| `before_bug_fix` | `speckit.companion.before-bug` | `companion` | automatically |
| `after_bug_test` | `speckit.companion.after-bug` | `companion` | automatically |
| `after_bug_test` | `speckit.gw.publish` | `gw` | automatically |
| `after_bug_test` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_assess_intake` | `speckit.gw.worktree-start` | `gw` | automatically |
| `after_assess_intake` | `speckit.gw.publish` | `gw` | automatically |
| `after_assess_intake` | `speckit.gw.cleanup` | `gw` | automatically |
| `after_assess_research` | `speckit.gw.publish` | `gw` | automatically |
| `after_assess_research` | `speckit.gw.cleanup` | `gw` | automatically |
| `after_assess_define` | `speckit.gw.publish` | `gw` | automatically |
| `after_assess_define` | `speckit.gw.cleanup` | `gw` | automatically |
| `after_assess_shape` | `speckit.gw.publish` | `gw` | automatically |
| `after_assess_shape` | `speckit.gw.cleanup` | `gw` | automatically |
| `after_assess_decide` | `speckit.gw.publish` | `gw` | automatically |
| `after_assess_decide` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_roadmap_write` | `speckit.gw.worktree-start` | `gw` | automatically |
| `after_roadmap_write` | `speckit.gw.publish` | `gw` | automatically |
| `after_roadmap_write` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_roadmap_debrief` | `speckit.gw.worktree-start` | `gw` | automatically |
| `after_roadmap_debrief` | `speckit.gw.publish` | `gw` | automatically |
| `after_roadmap_debrief` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_roadmap_sync` | `speckit.gw.worktree-start` | `gw` | automatically |
| `after_roadmap_sync` | `speckit.gw.publish` | `gw` | automatically |
| `after_roadmap_sync` | `speckit.gw.cleanup` | `gw` | automatically |
| `before_bug_test` | `speckit.companion.before-bug` | `companion` | automatically |
| `after_bug_fix` | `speckit.companion.after-bug` | `companion` | automatically |

### Per-command worktree and publish

Run every writer in a verified worktree under `${PROJECT_ROOT}/worktrees/gw-external-api-sdk/<branch>` (`feat/<short-name>`, `bug/<slug>`, `assess/<slug>`, `chore/constitution`). The `speckit.gw.worktree-start` hook carries the intended earlier priority; metadata alone does not prove it runs before Companion's directory mint or START capture. Verify the active worktree before dispatching a writer. In opencode use absolute paths under that worktree and run shell commands there. `specify`, `plan`, `tasks` and `implement` delegate to Companion for its single hook/capture pass; wrappers must not duplicate it.

Component specifications live in `.specify/specs/<NNN-name>/` in every repository, including gw-docs' own features and program children owned by gw-docs. Only cross-repository program parents and the program roadmap use gw-docs root `specs/`. Supply the feature directory explicitly: pinned Companion 0.28.0's mint script still defaults to root `specs/`, and `specify init` has no spec-root option. Automatic component minting is blocked until a GW-owned, tested adaptation exists; moving existing folders does not enforce this default. Bash prerequisite scripts honor `SPECIFY_FEATURE_DIRECTORY` or `.specify/feature.json`'s `feature_directory` key.

The A0 publisher (GW 2.0.0) returns a proposal only; it does not stage, commit, push, create or merge PRs. Source specification lifecycle changes still require separately authorized commits after the full validation gate; a proposal is not publication. Do not leave root component drafts or claim automatic publication from A0.

### Validation gate

From `.specify/memory/constitution.md`. Every command must exit 0 before each commit and before each push; run exactly these, never a narrower substitute:

```bash
npm run lint
npm run typecheck
npm test
```

### Push gates

The workflows run these from `~/.claude/speckit/gates/` after implementation; each prints one `PASS|FAIL <gate> <detail>` line:

| Gate | Check |
|------|-------|
| `push-branch.sh` | Push the current branch to origin with upstream tracking. |
| `open-pr-check.sh` | One PR at a time. FAILs while the author has an OPEN PR in this repo. |
| `local-gate.sh` | Run the repo's own validation commands from its constitution. |
| `resync-check.sh` | The working branch must contain the latest origin/main. |
| `create-pr.sh` | Open (or reuse) the Bitbucket PR for the current branch and record it in .specify/run/pr.json for request-review.sh and wait-for-ci.sh. |
| `request-review.sh` | Ask for a code-review skill review on the PR. |
| `wait-for-ci.sh` | Wait for the PR check of the pushed commit to finish. |
| `trigger-pr-ci.sh` |  |
| `merge-pr.sh` |  |

- One PR at a time: `open-pr-check.sh` fails while you have an open PR in this repository. Finish it (CI green, review, merge) first.
- Work in a worktree created from a fresh `origin/main` (`git fetch origin main` first), never in the main checkout.
- Re-sync before every push: `git fetch origin main && git rev-list --count HEAD..origin/main` must print `0`; otherwise merge or rebase and re-run the validation gate (`resync-check.sh`).

### Cross-repo changes

- A change that spans repositories is a program. Its parent spec lives in gw-docs `specs/<NNN-name>/` with `coordination.json`; run `gw-epic` from a gw-docs worktree. `speckit.gw.impact` fills the spec's Affected repositories and moves a multi-repo draft to gw-docs.
- Child specs at `<repo>/.specify/specs/<NNN-name>/spec.md` carry frontmatter `parent: gw-docs/specs/<NNN-name>` and `program_epic: <Objective key>`; `speckit.gw.split` creates them, including when the component is gw-docs itself.
- Pact consumer first: update the consumer contracts (`pact/consumers/`) before the provider change, then run `npm run test:pact` in the consumer and in gw-e2e.
- Library first: publish the `@gw/*` library change, then `npm install @gw/<pkg>@latest` in each consumer and commit its `package-lock.json`.
- Renaming or removing an HTTP route: sync gw-e2e `api/**` helpers and `tests/integration/flows/**` before merging.
- Full protocol: `${GW_DOCS_PATH}/reference/cross-repo-sync.md`.

### Jira

- `speckit.jira.specstoissues` (offered after `tasks`) creates the issues through the Atlassian MCP server: a component spec is an Epic, each phase a Story, each task a Sub-task (`Parent` links, labels `speckit` and `repo-gw-external-api-sdk`, statuses To Do, In Progress, Done).
- A program spec in gw-docs is an Objective; `speckit.gw.jira-link` parents each child Epic under it and adds Blocks links between sibling Epics.
- Change issues only through the `jira` command, with flow-allowed transitions.

### Task commands

User-level commands (Claude Code skill and opencode command of the same name) that wrap the GW REST skills and MCP servers. REST skills run from `${PROJECT_ROOT}`.

| Command | Purpose |
|---------|---------|
| `/agentdb` | Store and retrieve progress, episodes and patterns in agentdb under namespace gw |
| `/aws` | AWS work through the AWS MCP server with GW profile and secret-safety rules |
| `/bitbucket` | Bitbucket pull requests, comments and pipelines through the GW REST skills |
| `/ci-wait` | Wait for a Concourse build or PR check to reach a terminal state with commit-anchored identity |
| `/gw-test-data` | Obtain credentials, user ids and fixtures from the gw-test-data MCP server instead of inventing them |
| `/jira` | Jira issues, comments, links and flow-allowed transitions through the GW REST skills |
| `/local-gate` | Run the repository's own validation gate from its constitution and require every command to exit 0 before push |
| `/pact` | Pact contract workflow with the Pact broker skills and local consumer verification |
| `/pipelines` | Concourse pipeline status, build logs, diagnosis and safe pipeline-change testing through the GW REST skills |
| `/sentry` | Sentry issues, traces and logs through the Sentry MCP server with the GW environment vocabulary |
| `/worktree` | Create and maintain git worktrees from a fresh origin/main and keep them in sync before every push |

Credentials, user ids and fixtures come from `/gw-test-data`; never invent them.
<!-- speckit:end -->

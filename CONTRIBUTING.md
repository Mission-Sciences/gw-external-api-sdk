# Contributing to gw-external-api-sdk

<!-- speckit:begin -->
<!-- Rendered by gw-agents scripts/speckit-sync.sh from templates/repo/CONTRIBUTING.md.tpl. Edit the template, not this block; text outside the block belongs to this repository. -->
## Contributing to gw-external-api-sdk with Spec Kit

Every change goes through a spec, a plan and tasks before code, using [Spec Kit](https://github.com/github/spec-kit). Agent guidance is in AGENTS.md.

### Start work

1. Create a worktree from a fresh `origin/main`, then install dependencies in it:

   ```bash
   git fetch origin main
   git worktree add -b <branch> "${PROJECT_ROOT}/worktrees/gw-external-api-sdk/<branch>" origin/main
   ```

2. Run the workflow that fits, from the worktree:

   ```bash
   specify workflow run gw-add-feature -i spec="<what and why>"
   specify workflow run gw-fix-bug -i signal="<sentry:ID | jira:KEY | feedback:ID | recording:KEY | description with reproduction steps>"
   specify workflow run gw-refactor -i spec="<the change and the behavior that must not change>"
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

The workflows pause at review gates for your `approve` or `reject`, then run the validation gate, push, open the PR, request review and wait for CI.

Spec Kit commands that write files start their own worktree (`speckit.gw.worktree-start`) and publish through `speckit.gw.publish`: docs and spec steps are pushed and merged automatically; code steps run the validation gate and open a PR for review.

### Validation gate

Every command must exit 0 before each commit and each push:

```bash
npm run lint
npm run typecheck
npm test
```

### Pull requests

- One open PR per author in this repository at a time; finish it (CI green, review, merge) before starting the next.
- Before every push, run the validation gate, then `git fetch origin main && git rev-list --count HEAD..origin/main` must print `0`. When it does not, merge or rebase `origin/main` and run the gate again.
- Changes that span repositories follow `${GW_DOCS_PATH}/reference/cross-repo-sync.md` and start from gw-docs with `gw-epic`.

### Commits

- No `Co-Authored-By` trailers.
- Never bypass hooks (`--no-verify`).
- No suppressions (`@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `#nosec`), no skipped or commented-out tests, no TODO without a Jira key.
- Remove debug output before committing.
<!-- speckit:end -->

# gw-external-api-sdk Constitution

Category: library. Rendered from the gw-agents Spec Kit templates by
`scripts/speckit-constitutions.sh`. Amend through `/speckit-constitution`, never by hand-editing
the generated sections without recording the change in the version line.

## Principles

### I. Worktrees For Every Change
Work MUST happen in a git worktree created from a freshly fetched `origin/main`, never inside the
primary checkout. The local copy of the repository MUST be clean and current before work starts
and after it finishes. Before every push, `git fetch origin main` MUST be run and any behind-count
resolved, then the validation gate re-run.

### II. Documentation Placement
Evergreen documentation, plans and designs live in `gw-docs`, not in this repository's root or
ad hoc directories. Documents MUST be portable (no machine-specific paths) and MUST NOT be
progress reports or implementation logs; those belong in git history and agentdb.

### III. Defects Are Intaked and Resolved, Never Deferred
Every defect found in any file — whether in a file being changed or discovered during
investigation — MUST be recorded with `speckit.gw.bug-intake <signal>` and carried through
the full bug lifecycle: `speckit.bug.assess` (reproduce and rank causes), `speckit.bug.fix`
(implement the fix), `speckit.bug.test` (verify resolution). "Pre-existing", "out of scope" and
"not caused by me" are not accepted reasons to leave a defect unrecorded or unresolved.

A defect discovered during implementation that cannot be fixed atomically in the same commit
MUST be intaked immediately before work continues. A merged PR with a known unrecorded defect
is incomplete delivery. The bug record and its resolution are required evidence.

### IV. No Suppressions
Linters, type checkers and scanners MUST NOT be silenced with suppression comments, disable
directives, or configuration exclusions added to avoid a failure. Tests MUST NOT be skipped,
disabled, or commented out. Gate commands MUST NOT be removed from the Makefile or CI to avoid
failures. The root cause is fixed via the bug lifecycle (Principle III) instead.

### V. No Co-Authored-By Trailers
Commit messages MUST NOT carry `Co-Authored-By` trailers of any kind. Pre-commit hooks MUST NOT
be bypassed (`--no-verify`).

### VI. Spec Kit Flow
Features follow the Spec Kit sequence: specify, clarify, plan, tasks, analyze, implement, with
the feature specification as the source of truth. Work is complete only when the validation gate
below passes and its output has been examined.

## Language and toolchain

TypeScript (Node.js)

Toolchain: node, npm

## Validation gate

Source: package.json scripts. Every command MUST exit 0 before a push or pull request.

```bash
npm run lint
npm run typecheck
npm test
```

## Category rules

- Publish-then-consume: the library change is merged and published (tagged) first, then each
  consumer bumps the dependency and commits the updated lockfile: `package-lock.json` via
  `npm install` for npm packages (CI uses `npm ci`), `go.mod`/`go.sum` via
  `go get <module>@<version>` and `go mod tidy` for Go modules.
- Public types are changed in lockstep with every consumer; search all repositories for the type
  name before modifying it.
- Lockfile edits are surgical: change only the entries the update requires.

## THE Shared GW Constitution

**This constitution imports the shared GW constitution first** — the canonical eight-step change
procedure below — so every repository follows an identical, mandatory workflow. Each rule below
is the operational expansion of the worktree and Spec Kit flow principles above; cross-reference
them rather than restate them.

### I. THE Shared Change Procedure

1. **Worktree first**: Every change is made in a git worktree under `$PROJECT_ROOT/worktrees/`
   created from a freshly fetched `origin/main`. Work only in that worktree; never in the
   primary checkout.
2. **RED**: Write failing tests, run them to confirm they fail, then commit.
3. **GREEN then REFACTOR**: Write code until tests pass, refactor as needed, then commit.
4. **Rebase and gate**: Rebase on `origin/main`, run the local gate, fix any issues,
   commit, and push. The branch MUST be current with `origin/main` before each push.
5. **Open PR**: Open a pull request using the Bitbucket skills with a terse,
   context-rich summary.
6. **Code review**: Run a code review in a reviewer subagent and post the review feedback to
   the PR.
7. **Fix critical issues**: Address any critical review issues, then commit.
8. **Merge with lease**: Before merge, if step 7 changed code or `origin/main` moved, rebase
   on `origin/main`, run the local gate, fix issues, and push with
   `--force-with-lease`. At merge, the branch MUST be zero commits behind `origin/main`.

**This procedure is the source of truth for every repository**. Repository-specific
constitutions MUST NOT repeat or contradict it; they MAY supplement it with category-specific
rules.

## Repo-specific rules

### Post-release validation gate

After every version tag is pushed and the GitHub Actions publish workflow completes (confirming
`@mission_sciences/external-sdk@<version>` is live on npmjs.org), the evaluation harness MUST be
run against the published version. This is a required step — not optional — because the harness
measures whether the published documentation is sufficient for an AI agent to implement a full
integration unassisted, which is the primary delivery promise of this SDK.

**How to run:**

```bash
cd /path/to/gw-external-api-sdk

# Obtain credentials — the e2e service account from SSM (ghostdog-dev AWS profile)
export GW_CLIENT_ID=$(aws --profile ghostdog-dev ssm get-parameter \
  --name "/gw/dev/external-api/service-accounts" --region us-east-1 \
  --query "Parameter.Value" --output text | \
  node -e "process.stdin.resume();let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(Object.keys(JSON.parse(d))[0]))")
export GW_CLIENT_SECRET=$(aws --profile ghostdog-dev ssm get-parameter \
  --name "/gw/dev/external-api/service-accounts/e2e-test/client-secret" \
  --with-decryption --region us-east-1 --query "Parameter.Value" --output text)

npm run eval
```

**Completion criteria:**

1. `eval-output/eval-output.html` exists and contains all 7 `<section id="op-*">` elements plus
   `<section id="critique">`.
2. `eval-output/eval-report.md` contains exactly 6 findings rows (one per dimension), each with a
   severity rating and a concrete recommended change.
3. No credential values appear in either output file (the harness asserts this automatically).
4. The report (or a link to it) is recorded as a comment on the release PR or the release tag
   description so the evaluation is permanently associated with the version it assessed.
5. Any finding rated 1 or 2 (very poor / poor) with severity `high` MUST be filed as a Jira bug
   before the next release cycle begins. It does not block the release that triggered it, but it
   MUST NOT be deferred past the next release.

**Consecutive runs:** The harness compares ratings against the previous run and writes a delta
table. A regression (any dimension score dropping by 2 or more) MUST be treated as a P1 defect.

### Version

**Version**: 1.0.2 | **Ratified**: 2026-11-10 | **Last Amended**: 2026-12-08

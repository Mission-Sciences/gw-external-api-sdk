---
name: speckit-gw-cleanup
description: 'Post-merge cleanup: sync the default branch, remove the worktree and delete the local branch once the PR has merged'
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: General Wisdom
  source: gw:commands/speckit.gw.cleanup.md
---

# speckit.gw.cleanup

Runs automatically after `converge` (priority 40, after `publish` at 30). Also invocable directly.

## What it does

1. Reads `.specify/run/pr.json` for the current branch's PR ID.
2. Checks whether that PR has merged on Bitbucket.
3. **If merged**: syncs `origin/main` into the main checkout, removes this worktree with `git worktree remove --force`, deletes the local branch with `git branch -D`, and prunes stale worktree refs.
4. **If not yet merged**: prints `DEFERRED cleanup: run speckit.gw.cleanup after your PR merges` and exits 0 (non-blocking, does not fail the lifecycle).

## Direct invocation

```bash
# Check now — cleans up immediately if PR is already merged
bash .specify/extensions/gw/scripts/bash/cleanup.sh

# Block until merged (up to 60 minutes by default)
bash .specify/extensions/gw/scripts/bash/cleanup.sh --wait

# Override timeout
CLEANUP_TIMEOUT_MINUTES=30 bash .specify/extensions/gw/scripts/bash/cleanup.sh --wait
```

## Exit codes

| Code | Meaning |
|------|---------|
| 0 | Cleanup complete, or deferred because PR is not yet merged |
| 1 | Unrecoverable error (cannot determine branch, repo or PROJECT_ROOT) |

The hook exits 0 in both the "done" and "deferred" cases so it never blocks the lifecycle when a human reviewer has not yet merged the PR.
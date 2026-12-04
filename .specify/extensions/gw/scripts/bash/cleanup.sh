#!/usr/bin/env bash
# speckit.gw.cleanup — post-merge: sync default branch, remove worktree, delete local branch.
#
# Behaviour:
#   - If the PR for the current branch is merged: sync main checkout, git worktree remove, git branch -D.
#   - If the PR is not yet merged (or no pr.json exists): print a reminder and exit 0 (non-blocking).
#   - If called with --wait: poll up to CLEANUP_TIMEOUT_MINUTES (default 60) for the PR to merge.
#   - Idempotent: safe to run after the worktree is already removed.
#
# Exit codes: 0 success or deferred, 1 unrecoverable error.
#
# Usage: cleanup.sh [--wait] [--pr-id <N>] [--repo <slug>]
set -Eeuo pipefail
[ "${DEBUG:-}" = "true" ] && set -x

WAIT=false
PR_ID=""
REPO_SLUG=""
TIMEOUT_MINUTES="${CLEANUP_TIMEOUT_MINUTES:-60}"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --wait) WAIT=true; shift ;;
    --pr-id) PR_ID="$2"; shift 2 ;;
    --repo)  REPO_SLUG="$2"; shift 2 ;;
    *) printf 'cleanup.sh: unknown option: %s\n' "$1" >&2; exit 1 ;;
  esac
done

# --- locate pr.json -----------------------------------------------------------
PR_JSON="${PWD}/.specify/run/pr.json"
if [ -z "${PR_ID}" ] && [ -f "${PR_JSON}" ]; then
  PR_ID=$(jq -r '.id // empty' "${PR_JSON}" 2>/dev/null || true)
fi

if [ -z "${PR_ID}" ]; then
  printf 'DEFERRED cleanup: no PR record found (.specify/run/pr.json absent or missing id). Run speckit.gw.cleanup after your PR merges.\n'
  exit 0
fi

# --- resolve repo slug --------------------------------------------------------
if [ -z "${REPO_SLUG}" ]; then
  REPO_SLUG=$(git remote get-url origin 2>/dev/null | sed 's|.*[:/]\([^/]*\)\.git$|\1|' || true)
fi
[ -n "${REPO_SLUG}" ] || { printf 'cleanup.sh: cannot determine repo slug\n' >&2; exit 1; }

# --- resolve PROJECT_ROOT and default branch ----------------------------------
BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || true)
[ -n "${BRANCH}" ] || { printf 'cleanup.sh: cannot determine current branch\n' >&2; exit 1; }

# Walk up to PROJECT_ROOT (contains config/repositories.json or .claude/repositories.json)
_dir="${PWD}"
PROJECT_ROOT=""
while [ "${_dir}" != "/" ]; do
  if [ -f "${_dir}/config/repositories.json" ] || [ -f "${_dir}/.claude/repositories.json" ]; then
    PROJECT_ROOT="${_dir}"; break
  fi
  _dir="$(dirname "${_dir}")"
done
[ -n "${PROJECT_ROOT}" ] || { printf 'cleanup.sh: cannot locate PROJECT_ROOT\n' >&2; exit 1; }

MAIN_CHECKOUT="${PROJECT_ROOT}/${REPO_SLUG}"
GIT_DIR_SRC="${MAIN_CHECKOUT}"
[ -d "${GIT_DIR_SRC}/.git" ] || [ -f "${GIT_DIR_SRC}/.git" ] || GIT_DIR_SRC=""

# --- check PR merged ----------------------------------------------------------
check_merged() {
  local result state
  result=$(npx tsx ~/.claude/skills/bitbucket/list_pull_requests.ts \
    "{\"repo\": \"${REPO_SLUG}\", \"state\": \"MERGED\", \"source_branch\": \"${BRANCH}\", \"all\": false, \"fields\": \"values.id,values.merge_commit\"}" 2>/dev/null || true)
  state=$(printf '%s' "${result}" | python3 -c "
import sys, json
try:
  d = json.load(sys.stdin)
  print('merged' if d else 'open')
except Exception:
  print('unknown')
" 2>/dev/null || printf 'unknown')
  printf '%s' "${state}"
}

STATUS=$(check_merged)

if [ "${STATUS}" != "merged" ] && [ "${WAIT}" = "true" ]; then
  printf 'WAITING cleanup: PR #%s not yet merged; polling every 60s up to %s minutes...\n' "${PR_ID}" "${TIMEOUT_MINUTES}"
  deadline=$(( $(date +%s) + TIMEOUT_MINUTES * 60 ))
  while [ "$(date +%s)" -lt "${deadline}" ]; do
    sleep 60
    STATUS=$(check_merged)
    [ "${STATUS}" = "merged" ] && break
    printf '  still waiting...\n'
  done
fi

if [ "${STATUS}" != "merged" ]; then
  printf 'DEFERRED cleanup: PR #%s for branch %s is not yet merged. Run speckit.gw.cleanup --wait after your PR merges.\n' "${PR_ID}" "${BRANCH}"
  exit 0
fi

printf 'PASS cleanup: PR #%s merged — syncing default branch, removing worktree, deleting branch...\n' "${PR_ID}"

# --- 1. sync main checkout ----------------------------------------------------
if [ -n "${GIT_DIR_SRC}" ]; then
  cd "${GIT_DIR_SRC}"
  DEFAULT=$(git symbolic-ref refs/remotes/origin/HEAD 2>/dev/null | sed 's|refs/remotes/origin/||' || printf 'main')
  git fetch origin "${DEFAULT}" --quiet 2>/dev/null || true
  git checkout "${DEFAULT}" --quiet 2>/dev/null || true
  git merge "origin/${DEFAULT}" --ff-only --quiet 2>/dev/null || git pull origin "${DEFAULT}" --quiet 2>/dev/null || true
  printf 'PASS cleanup: %s synced to %s\n' "${REPO_SLUG}" "$(git rev-parse --short HEAD 2>/dev/null)"
  cd - >/dev/null
fi

# --- 2. remove worktree -------------------------------------------------------
WORKTREE_DIR="${PWD}"
# If we are still inside the worktree, switch to the main checkout first
if [ -n "${GIT_DIR_SRC}" ] && [ "${WORKTREE_DIR}" != "${GIT_DIR_SRC}" ]; then
  cd "${GIT_DIR_SRC}"
  git worktree remove --force "${WORKTREE_DIR}" 2>/dev/null && \
    printf 'PASS cleanup: worktree %s removed\n' "${WORKTREE_DIR}" || \
    printf 'INFO cleanup: worktree remove failed (may already be gone): %s\n' "${WORKTREE_DIR}"
  git worktree prune 2>/dev/null || true
  # Clean up empty parent dirs
  _p="$(dirname "${WORKTREE_DIR}")"
  rmdir "${_p}" 2>/dev/null || true
  rmdir "$(dirname "${_p}")" 2>/dev/null || true
elif [ -n "${GIT_DIR_SRC}" ]; then
  printf 'INFO cleanup: worktree dir is main checkout; skip worktree remove\n'
else
  printf 'INFO cleanup: no main checkout found; cannot remove worktree safely\n'
fi

# --- 3. delete local branch ---------------------------------------------------
if [ -n "${GIT_DIR_SRC}" ]; then
  cd "${GIT_DIR_SRC}" 2>/dev/null || true
  git branch -D "${BRANCH}" 2>/dev/null && \
    printf 'PASS cleanup: local branch %s deleted\n' "${BRANCH}" || \
    printf 'INFO cleanup: local branch already gone or could not delete: %s\n' "${BRANCH}"
fi

printf 'PASS speckit.gw.cleanup complete\n'

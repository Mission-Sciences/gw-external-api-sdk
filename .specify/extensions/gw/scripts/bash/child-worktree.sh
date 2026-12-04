#!/usr/bin/env bash
set -Eeuo pipefail
[ "${DEBUG:-}" == "true" ] && set -x
#
# child-worktree.sh - create (or reuse) the worktree a gw-epic child runs in.
#
# Usage: child-worktree.sh <repo> <branch>
#
# Worktree: $PROJECT_ROOT/worktrees/<repo>/<branch>, created from a fresh origin/<default branch>
# of the checkout $PROJECT_ROOT/<repo> (git fetch first). An existing worktree is reused as is;
# an existing local branch is checked out instead of created. Dependencies are installed when
# package.json is present and node_modules is not (npm ci with a lockfile, else npm install), and
# submodules are initialised. The child repo must already carry the gw-add-feature workflow
# (gw-agents scripts/speckit-sync.sh --apply <repo>).
#
# PROJECT_ROOT defaults to the nearest ancestor of the current directory that contains
# .claude/repositories.json. Prints {"repo", "branch", "worktree"}; diagnostics go to stderr.
# Exit: 0 ok, 1 failure, 2 usage.

[ $# -eq 2 ] || { echo "usage: child-worktree.sh <repo> <branch>" >&2; exit 2; }
REPO="$1"
BRANCH="$2"
fail() { echo "child-worktree: $*" >&2; exit 1; }

[[ "${REPO}" =~ ^[a-z0-9][a-z0-9._-]*$ ]] || fail "invalid repo name: ${REPO}"
git check-ref-format --branch "${BRANCH}" >/dev/null 2>&1 || fail "invalid branch name: ${BRANCH}"

if [ -z "${PROJECT_ROOT:-}" ]; then
  dir="${PWD}"
  while [ "${dir}" != "/" ]; do
    if [ -f "${dir}/.claude/repositories.json" ]; then PROJECT_ROOT="${dir}"; break; fi
    dir="$(dirname "${dir}")"
  done
fi
[ -n "${PROJECT_ROOT:-}" ] || fail "PROJECT_ROOT not set and no ancestor contains .claude/repositories.json"

src="${PROJECT_ROOT}/${REPO}"
wt="${PROJECT_ROOT}/worktrees/${REPO}/${BRANCH}"
if [ ! -e "${wt}" ]; then
  [ -e "${src}/.git" ] || fail "no checkout at ${src}; clone ${REPO} there first"
  git -C "${src}" fetch --quiet origin >&2 || fail "git fetch origin failed in ${src}"
  def="$(git -C "${src}" symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null || echo origin/main)"
  mkdir -p "$(dirname "${wt}")"
  if git -C "${src}" show-ref --verify --quiet "refs/heads/${BRANCH}"; then
    git -C "${src}" worktree add "${wt}" "${BRANCH}" >&2 || fail "git worktree add ${wt} ${BRANCH} failed"
  else
    git -C "${src}" worktree add -b "${BRANCH}" "${wt}" "${def}" >&2 || fail "git worktree add -b ${BRANCH} ${wt} ${def} failed"
  fi
  if [ -f "${wt}/.gitmodules" ]; then git -C "${wt}" submodule update --init --recursive >&2 || fail "submodule init failed in ${wt}"; fi
  if [ -f "${wt}/package.json" ] && [ ! -d "${wt}/node_modules" ]; then
    if [ -f "${wt}/package-lock.json" ]; then (cd "${wt}" && npm ci >&2) || fail "npm ci failed in ${wt}"
    else (cd "${wt}" && npm install >&2) || fail "npm install failed in ${wt}"; fi
  fi
fi
[ -f "${wt}/.specify/workflows/gw-add-feature/workflow.yml" ] \
  || fail "${REPO} has no gw-add-feature workflow; run gw-agents scripts/speckit-sync.sh --apply ${REPO} and merge it first"
jq -cn --arg r "${REPO}" --arg b "${BRANCH}" --arg w "${wt}" '{repo: $r, branch: $b, worktree: $w}'

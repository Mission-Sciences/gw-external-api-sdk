#!/usr/bin/env bash
set -Eeuo pipefail
[ "${DEBUG:-}" == "true" ] && set -x
#
# worktree-start.sh - give an artifact-producing Spec Kit command its own git worktree.
#
# Usage: worktree-start.sh <kind> <name>
#   kind  feat     spec work; branch feat/<short-name> (short name derived as core `specify` does)
#         bug      bug flow; branch bug/<slug> (slug from bug-slug.sh)
#         assess   assessment; branch assess/<slug>
#         gov      constitution; branch chore/constitution (name ignored)
#         roadmap  roadmap writers; branch chore/roadmap (name ignored)
#   name  feature description or short name, bug signal, or assessment topic
#
# Creates $PROJECT_ROOT/worktrees/<repo>/<branch> from a freshly fetched origin/<default branch>,
# reuses it when it exists, and does nothing when the current directory is already on a
# non-default branch inside $PROJECT_ROOT/worktrees/. Prints the absolute worktree path as the
# only line on stdout; progress goes to stderr. Exit: 0 ok, 1 failure, 2 usage.

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lifecycle-lib.sh
source "${HERE}/lifecycle-lib.sh"

usage() { echo "usage: worktree-start.sh <feat|bug|assess|gov|roadmap> <name>" >&2; exit 2; }
die() { echo "worktree-start: $*" >&2; exit 1; }

KIND="${1:-}"
NAME="${2:-}"
[ $# -le 2 ] && [ -n "${KIND}" ] || usage
case "${KIND}" in feat|bug|assess|gov|roadmap) ;; *) usage ;; esac
if [ "${KIND}" == "feat" ] || [ "${KIND}" == "bug" ] || [ "${KIND}" == "assess" ]; then
  [ -n "${NAME}" ] || usage
fi

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "not inside a git work tree"

if lc_in_managed_worktree; then
  git rev-parse --show-toplevel
  exit 0
fi

case "${KIND}" in
  feat)
    short="$(lc_short_name "${NAME}")"
    [ -n "${short}" ] || die "cannot derive a short name from '${NAME}'"
    branch="feat/${short}"
    ;;
  bug)
    slug="$("${HERE}/bug-slug.sh" "${NAME}" | jq -r '.slug')"
    [ -n "${slug}" ] || die "cannot derive a bug slug from '${NAME}'"
    branch="bug/${slug}"
    ;;
  assess)
    slug="$(printf '%s' "${NAME}" | lc_kebab | cut -c1-48 | sed -E 's/-+$//')"
    [ -n "${slug}" ] || die "cannot derive an assessment slug from '${NAME}'"
    branch="assess/${slug}"
    ;;
  gov) branch="chore/constitution" ;;
  roadmap) branch="chore/roadmap" ;;
esac

repo="$(lc_repo_slug)" || die "no origin remote"
root="$(lc_project_root)"
default="$(lc_default_branch)"
dest="${root}/worktrees/${repo}/${branch}"

git fetch -q origin "${default}" || die "git fetch origin ${default} failed"

if [ -e "${dest}" ]; then
  git -C "${dest}" rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "${dest} exists and is not a git worktree"
  [ "$(git -C "${dest}" rev-parse --abbrev-ref HEAD)" == "${branch}" ] || die "${dest} exists on a different branch; remove it first"
  echo "worktree-start: reusing ${dest}" >&2
elif git show-ref --verify --quiet "refs/heads/${branch}"; then
  git worktree add -q "${dest}" "${branch}" >&2
  echo "worktree-start: attached existing branch ${branch} at ${dest}" >&2
else
  mkdir -p "$(dirname "${dest}")"
  git worktree add -q -b "${branch}" "${dest}" "origin/${default}" >&2
  echo "worktree-start: created ${branch} from origin/${default} at ${dest}" >&2
fi
# Initialize submodules in the worktree (idempotent; no-op when none declared).
# protocol.file.allow=always is required for worktrees: git re-clones from the
# submodule URL rather than reusing the parent repo's .git/modules/ objects.
# For SSH-URL submodules (the real case) this flag is a no-op.
if [ -f "${dest}/.gitmodules" ]; then
  git -C "${dest}" -c protocol.file.allow=always submodule update --init >&2 \
    || die "submodule update --init failed in ${dest}"
fi
(cd "${dest}" && pwd -P)

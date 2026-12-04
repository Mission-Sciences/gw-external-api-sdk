#!/usr/bin/env bash
set -Eeuo pipefail
[ "${DEBUG:-}" == "true" ] && set -x
#
# child-specs.sh - create the child spec of every program child in its component repo worktree.
#
# Usage: child-specs.sh --feature-dir <program feature dir> [--dry-run]
#
# Reads <feature-dir>/coordination.json (coordination.sh write). For each child, in run order:
#   1. Branch: the child's recorded branch (default: the program feature name, so a feature is
#      042-x in every repo). When the repo already uses that number for another spec, the next
#      free number in that repo is taken and recorded (coordination.sh set-branch).
#   2. Worktree: child-worktree.sh <repo> <branch> ($PROJECT_ROOT/worktrees/<repo>/<branch>).
#   3. Spec: <worktree>/.specify/specs/<branch>/spec.md, created with a title when missing, and its
#      frontmatter set: parent (the program dir, e.g. gw-docs/specs/042-x), roadmap_entry (the
#      program roadmap entry id) and program_epic (the program Objective key, "" until known).
#      An existing spec body is never changed.
# Prints one JSON line per child: {"repo", "branch", "worktree", "spec"}. --dry-run prints the
# same lines (worktree and spec as they would be) and changes nothing.
# Exit: 0 ok, 1 failure, 2 usage.

usage() { awk 'NR > 4 && /^#/ { sub(/^# ?/, ""); print; next } NR > 4 { exit }' "${BASH_SOURCE[0]}" >&2; exit 2; }
fail() { echo "child-specs: $*" >&2; exit 1; }

BIN="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FEATURE_DIR=""
DRY_RUN=false
while [ $# -gt 0 ]; do
  case "$1" in
    --feature-dir) [ $# -ge 2 ] || usage; FEATURE_DIR="${2%/}"; shift ;;
    --dry-run) DRY_RUN=true ;;
    *) usage ;;
  esac
  shift
done
[ -n "${FEATURE_DIR}" ] || usage
COORD="${FEATURE_DIR}/coordination.json"
[ -f "${COORD}" ] || fail "${COORD} not found; run coordination.sh write first"

feature="$(jq -r '.feature' "${COORD}")"
parent="$(jq -r '.program_dir' "${COORD}")"
entry="$(jq -r '.roadmap_entry' "${COORD}")"
epic="$(jq -r '.jira_parent // ""' "${COORD}")"
slug="${feature#*-}"
queue="$(bash "${BIN}/coordination.sh" queue --out "${COORD}")"

while IFS= read -r child; do
  repo="$(jq -r '.repo' <<< "${child}")"
  branch="$(jq -r '.branch' <<< "${child}")"
  num="${branch%%-*}"
  # The number is taken when the repo has a different spec dir with the same prefix.
  names="$(bash "${BIN}/program-home.sh" numbers --repo "${repo}" --component)" || fail "cannot inspect component numbers for ${repo}"
  if awk -v num="${num}" -v branch="${branch}" 'index($0, num "-") == 1 && $0 != branch { taken = 1 } END { exit !taken }' <<< "${names}"; then
    branch="$(bash "${BIN}/program-home.sh" next-number --repo "${repo}" --component)-${slug}"
    if [ "${DRY_RUN}" == "false" ]; then bash "${BIN}/coordination.sh" set-branch --repo "${repo}" --branch "${branch}" --out "${COORD}" >&2; fi
  fi
  if [ "${DRY_RUN}" == "true" ]; then
    wt="${PROJECT_ROOT:-\$PROJECT_ROOT}/worktrees/${repo}/${branch}"
  else
    wt="$(bash "${BIN}/child-worktree.sh" "${repo}" "${branch}" | jq -r '.worktree')"
    spec="${wt}/.specify/specs/${branch}/spec.md"
    mkdir -p "$(dirname "${spec}")"
    if [ ! -f "${spec}" ]; then
      printf '# Feature Specification: %s (%s)\n\n' "${slug//-/ }" "${repo}" > "${spec}"
    fi
    bash "${BIN}/spec-frontmatter.sh" set "${spec}" parent "${parent}" roadmap_entry "${entry}" program_epic "${epic}"
  fi
  jq -cn --arg r "${repo}" --arg b "${branch}" --arg w "${wt}" --arg s "${wt}/.specify/specs/${branch}/spec.md" \
    '{repo: $r, branch: $b, worktree: $w, spec: $s}'
done < <(jq -c '.[]' <<< "${queue}")

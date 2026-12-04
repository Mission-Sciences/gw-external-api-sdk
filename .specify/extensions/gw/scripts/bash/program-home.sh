#!/usr/bin/env bash
set -Eeuo pipefail
[ "${DEBUG:-}" == "true" ] && set -x
#
# program-home.sh - the program home for multi-repo features: parent specs, their
# coordination.json and the program roadmap live in $PROJECT_ROOT/<home>/specs/ (home: gw-docs).
#
# Usage:
#   program-home.sh home
#   program-home.sh next-number [--repo <repo>] [--component]
#   program-home.sh numbers [--repo <repo>] [--component]
#   program-home.sh roots [--repo <repo>] [--component]
#   program-home.sh resolve <home>/specs/<NNN-name>[/<file>]
#   program-home.sh resolve <repo>/.specify/specs/<NNN-name>[/<file>] [--optional]
#   program-home.sh relocate --feature-dir <specs/NNN-name>
#   program-home.sh child-of --repo <repo> --branch <branch>
#
# home         Prints the program home repository (SPECKIT_GW_PROGRAM_HOME_REPO, default gw-docs).
# next-number  Next free 3-digit number over the checkout, nested worktrees and origin's
#              default branch. Default home scope is program specs/; other repos use
#              .specify/specs/. --component selects .specify/specs/ even for the home.
# numbers      Every spec dir name in <repo> over the same places, one per line, sorted.
# roots        Physical spec roots in the selected scope, including nested feat/foo worktrees.
# resolve      A unique worktree copy wins over the checkout. Ambiguous worktree matches fail.
#              Root specs/ paths are accepted only for the program home.
#              --optional returns no path for an absent file, but still fails on ambiguity.
# relocate     Moves a multi-repo feature drafted in a component repo to the program home: creates
#              (or reuses) the worktree <home>/<NNN-name> with child-worktree.sh, NNN = next-number
#              of the home, and moves the feature directory's files to specs/<NNN-name>/ there.
#              Prints {"program_dir", "path", "worktree", "branch"}.
# child-of     Finds the program child for <repo> on <branch> in every coordination.json under the
#              home's specs/ (worktrees first). Prints {"parent", "roadmap_entry", "program_epic",
#              "spec_path"} or exits 1 when there is none.
#
# PROJECT_ROOT defaults to the nearest ancestor of the current directory that contains
# config/repositories.json (legacy .claude/repositories.json is also accepted).
# Exit: 0 ok, 1 failure, 2 usage.

usage() { awk 'NR > 4 && /^#/ { sub(/^# ?/, ""); print; next } NR > 4 { exit }' "${BASH_SOURCE[0]}" >&2; exit 2; }
fail() { echo "program-home: $*" >&2; exit 1; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOME_REPO="${SPECKIT_GW_PROGRAM_HOME_REPO:-gw-docs}"
REPO_RE='^[a-z0-9][a-z0-9._-]*$'

find_project_root() {
  local dir="${PWD}"
  while [ "${dir}" != "/" ]; do
    if [ -f "${dir}/config/repositories.json" ] || [ -f "${dir}/.claude/repositories.json" ]; then printf '%s\n' "${dir}"; return 0; fi
    dir="$(dirname "${dir}")"
  done
  return 1
}
if [ -z "${PROJECT_ROOT:-}" ]; then PROJECT_ROOT="$(find_project_root || true)"; fi

need_root() { [ -n "${PROJECT_ROOT:-}" ] || fail "PROJECT_ROOT not set and no ancestor contains config/repositories.json"; }

spec_layout() {
  if [ "$1" == "${HOME_REPO}" ] && [ "${COMPONENT}" == "false" ]; then printf 'specs'; else printf '.specify/specs'; fi
}

# Discover roots by layout, not branch basename: worktrees can be feat/foo, not just NNN-name.
spec_roots() {
  local repo="$1" layout="$2" base="${PROJECT_ROOT}/worktrees/$1"
  [ ! -d "${PROJECT_ROOT}/${repo}/${layout}" ] || printf '%s\n' "${PROJECT_ROOT}/${repo}/${layout}"
  if [ -d "${base}" ]; then
    if [ "${layout}" == "specs" ]; then
      find "${base}" -type d -name .specify -prune -o -type d -path '*/specs' -print -prune | sort
    else
      find "${base}" -type d -path "*/${layout}" -prune | sort
    fi
  fi
}

# spec_names <repo>: every numbered spec dir name the repo uses, one per line.
spec_names() {
  local repo="$1" src="${PROJECT_ROOT}/$1" def d layout
  layout="$(spec_layout "${repo}")"
  {
    while IFS= read -r d; do
      [ -d "${d}" ] && find "${d}" -mindepth 1 -maxdepth 1 -type d -exec basename {} \;
    done < <(spec_roots "${repo}" "${layout}")
    if [ -e "${src}/.git" ]; then
      def="$(git -C "${src}" symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null || echo origin/main)"
      git -C "${src}" ls-tree --name-only "${def}:${layout}" 2>/dev/null || true
    fi
  } | grep -E '^[0-9]{3,}-' | sort -u || true
}

next_number() {
  local max
  max="$(spec_names "$1" | awk '{ n = $0 + 0; if (n > m) m = n } END { print m + 0 }')"
  printf '%03d\n' "$((max + 1))"
}

# resolve_path <home>/specs/<name>[/rest] or <repo>/.specify/specs/<name>[/rest]
resolve_path() {
  local logical="$1" repo name rest layout co root candidate match="" count=0
  [[ "${logical}" =~ ^([a-z0-9][a-z0-9._-]*)/(\.specify/specs|specs)/([0-9]{3,}-[a-z0-9][a-z0-9-]*)(/.*)?$ ]] || fail "not a logical spec path: ${logical}"
  repo="${BASH_REMATCH[1]}"
  layout="${BASH_REMATCH[2]}"
  name="${BASH_REMATCH[3]}"
  rest="${BASH_REMATCH[4]:-}"
  [ "${layout}" != "specs" ] || [ "${repo}" == "${HOME_REPO}" ] || fail "root specs/ is reserved for ${HOME_REPO} programs"
  case "${rest}/" in *'/../'*|*'/./'*|*'//'*) fail "invalid logical path: ${logical}" ;; esac
  co="${PROJECT_ROOT}/${repo}/${layout}/${name}${rest}"
  while IFS= read -r root; do
    [ "${root}" != "${PROJECT_ROOT}/${repo}/${layout}" ] || continue
    candidate="${root}/${name}${rest}"
    if [ -e "${candidate}" ]; then count=$((count + 1)); match="${candidate}"; fi
  done < <(spec_roots "${repo}" "${layout}")
  [ "${count}" -le 1 ] || fail "ambiguous worktree matches for ${logical}"
  if [ -n "${match}" ]; then printf '%s\n' "${match}"
  elif [ -e "${co}" ]; then printf '%s\n' "${co}"
  else return 1; fi
}

[ $# -ge 1 ] || usage
CMD="$1"
shift
REPO=""
COMPONENT=false
OPTIONAL=false
BRANCH=""
FEATURE_DIR=""
ARG=""
while [ $# -gt 0 ]; do
  case "$1" in
    --repo) [ $# -ge 2 ] || usage; REPO="$2"; shift ;;
    --component) COMPONENT=true ;;
    --optional) OPTIONAL=true ;;
    --branch) [ $# -ge 2 ] || usage; BRANCH="$2"; shift ;;
    --feature-dir) [ $# -ge 2 ] || usage; FEATURE_DIR="${2%/}"; shift ;;
    -h|--help) usage ;;
    -*) usage ;;
    *) [ -z "${ARG}" ] || usage; ARG="$1" ;;
  esac
  shift
done

case "${CMD}" in
  home) printf '%s\n' "${HOME_REPO}" ;;
  next-number)
    need_root
    REPO="${REPO:-${HOME_REPO}}"
    [[ "${REPO}" =~ ${REPO_RE} ]] || fail "invalid repo name: ${REPO}"
    next_number "${REPO}"
    ;;
  numbers)
    need_root
    REPO="${REPO:-${HOME_REPO}}"
    [[ "${REPO}" =~ ${REPO_RE} ]] || fail "invalid repo name: ${REPO}"
    spec_names "${REPO}"
    ;;
  roots)
    need_root
    REPO="${REPO:-${HOME_REPO}}"
    [[ "${REPO}" =~ ${REPO_RE} ]] || fail "invalid repo name: ${REPO}"
    spec_roots "${REPO}" "$(spec_layout "${REPO}")"
    ;;
  resolve)
    need_root
    [ -n "${ARG}" ] || usage
    if ! resolve_path "${ARG}"; then
      [ "${OPTIONAL}" == "true" ] || fail "no worktree or checkout holds ${ARG}"
    fi
    ;;
  relocate)
    need_root
    [ -n "${FEATURE_DIR}" ] || usage
    [ -f "${FEATURE_DIR}/spec.md" ] || fail "no spec.md in ${FEATURE_DIR}"
    slug="$(basename "${FEATURE_DIR}" | sed -E 's/^[0-9]+-//')"
    [[ "${slug}" =~ ^[a-z0-9][a-z0-9-]*$ ]] || fail "cannot derive a feature slug from ${FEATURE_DIR}"
    COMPONENT=false
    name="$(next_number "${HOME_REPO}")-${slug}"
    wt="$(bash "${SCRIPT_DIR}/child-worktree.sh" "${HOME_REPO}" "${name}" | jq -r '.worktree')"
    dest="${wt}/specs/${name}"
    [ ! -e "${dest}" ] || fail "${dest} already exists"
    mkdir -p "${dest}"
    cp -R "${FEATURE_DIR}/." "${dest}/"
    rm -rf "${FEATURE_DIR}"
    jq -cn --arg p "${HOME_REPO}/specs/${name}" --arg d "${dest}" --arg w "${wt}" --arg b "${name}" \
      '{program_dir: $p, path: $d, worktree: $w, branch: $b}'
    ;;
  child-of)
    need_root
    [ -n "${REPO}" ] && [ -n "${BRANCH}" ] || usage
    matches='[]'
    while IFS= read -r root; do
      for f in "${root}"/*/coordination.json; do
        [ -f "${f}" ] || continue
        found="$(jq -c --arg r "${REPO}" --arg b "${BRANCH}" '
        . as $c | first(.children[] | select(.repo == $r and .branch == $b)
          | {parent: $c.program_dir, roadmap_entry: $c.roadmap_entry, program_epic: ($c.jira_parent // ""), spec_path}) // empty' "${f}")"
        if [ -n "${found}" ]; then matches="$(jq -c --argjson f "${found}" '. + [$f] | unique' <<< "${matches}")"; fi
      done
    done < <(spec_roots "${HOME_REPO}" specs)
    [ "$(jq 'length' <<< "${matches}")" -gt 0 ] || fail "no program child for ${REPO} on ${BRANCH}"
    [ "$(jq 'length' <<< "${matches}")" -eq 1 ] || fail "ambiguous program children for ${REPO} on ${BRANCH}"
    jq -c '.[0]' <<< "${matches}"
    ;;
  *) usage ;;
esac

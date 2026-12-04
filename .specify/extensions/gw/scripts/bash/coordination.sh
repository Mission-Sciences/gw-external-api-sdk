#!/usr/bin/env bash
set -Eeuo pipefail
[ "${DEBUG:-}" == "true" ] && set -x
#
# coordination.sh - deterministic part of speckit.gw.split: write or update the program
# coordination.json (beside the parent spec in the program home, gw-docs/specs/<NNN-name>/) from
# the affected-repos.json that speckit.gw.impact saved.
#
# Usage:
#   coordination.sh write --affected <affected-repos.json> --feature-dir <specs/NNN-name>
#                         [--out <path>] [--jira-parent <KEY>]
#   coordination.sh set-jira --repo <repo> --key <KEY> (--feature-dir <dir> | --out <path>)
#   coordination.sh set-parent --key <KEY> (--feature-dir <dir> | --out <path>)
#   coordination.sh set-branch --repo <repo> --branch <NNN-name> (--feature-dir <dir> | --out <path>)
#   coordination.sh queue (--feature-dir <dir> | --out <path>)
#
# write       Single-repo features (multi_repo false) print `SKIP single repository` and write
#             nothing. A multi-repo feature outside the program home (program false) fails: the
#             parent spec moves there first (program-home.sh relocate). Otherwise writes:
#               {"schema_version": "2.0", "feature": "<NNN-name>",
#                "program_dir": "<home>/specs/<NNN-name>", "roadmap_entry": "<NNN>",
#                "primary_repo": "<repo>", "jira_parent": "<KEY>"|null,
#                "children": [{"repo", "branch": "<NNN-name>",
#                              "spec_path": "<repo>/.specify/specs/<branch>/spec.md",
#                              "depends_on": [repo], "order": n, "jira_key": null}]}
#             sorted by order. Branches and jira keys already recorded for the same feature are
#             kept. spec_path is logical (relative to PROJECT_ROOT; program-home.sh resolve).
# set-jira    Records a child's Jira Epic key (^[A-Z][A-Z0-9]+-[0-9]+$).
# set-parent  Records the program Objective's Jira key (jira_parent).
# set-branch  Records a child's branch (= its spec dir name) and updates its spec_path.
# queue       Prints the children as a JSON array in run order: every child after all of its
#             depends_on; fails on a dependency that is not a child or on a cycle.
#
# --out defaults to <feature-dir>/coordination.json. Exit: 0 ok, 1 invalid input, 2 usage.

usage() { awk 'NR > 4 && /^#/ { sub(/^# ?/, ""); print; next } NR > 4 { exit }' "${BASH_SOURCE[0]}" >&2; exit 2; }
fail() { echo "coordination: $*" >&2; exit 1; }

[ $# -ge 1 ] || usage
CMD="$1"
shift
AFFECTED=""
FEATURE_DIR=""
OUT=""
JIRA_PARENT=""
REPO=""
KEY=""
BRANCH=""
while [ $# -gt 0 ]; do
  case "$1" in
    --affected) [ $# -ge 2 ] || usage; AFFECTED="$2"; shift ;;
    --feature-dir) [ $# -ge 2 ] || usage; FEATURE_DIR="${2%/}"; shift ;;
    --out) [ $# -ge 2 ] || usage; OUT="$2"; shift ;;
    --jira-parent) [ $# -ge 2 ] || usage; JIRA_PARENT="$2"; shift ;;
    --repo) [ $# -ge 2 ] || usage; REPO="$2"; shift ;;
    --key) [ $# -ge 2 ] || usage; KEY="$2"; shift ;;
    --branch) [ $# -ge 2 ] || usage; BRANCH="$2"; shift ;;
    -h|--help) usage ;;
    *) usage ;;
  esac
  shift
done

command -v jq >/dev/null || fail "jq not found"
KEY_RE='^[A-Z][A-Z0-9]+-[0-9]+$'
if [ -z "${OUT}" ]; then
  [ -n "${FEATURE_DIR}" ] || usage
  OUT="${FEATURE_DIR}/coordination.json"
fi
need_out() { [ -f "${OUT}" ] || fail "${OUT} not found; run write first"; }
child_exists() { jq -e --arg r "$1" 'any(.children[]; .repo == $r)' "${OUT}" >/dev/null || fail "$1 is not a child in ${OUT}"; }
save() { mv "${OUT}.tmp" "${OUT}"; }

case "${CMD}" in
  write)
    [ -n "${AFFECTED}" ] && [ -n "${FEATURE_DIR}" ] || usage
    [ -f "${AFFECTED}" ] || fail "affected file not found: ${AFFECTED}"
    if [ -n "${JIRA_PARENT}" ] && ! [[ "${JIRA_PARENT}" =~ ${KEY_RE} ]]; then fail "invalid Jira key: ${JIRA_PARENT}"; fi
    if [ "$(jq -r '.multi_repo' "${AFFECTED}")" != "true" ]; then
      echo "SKIP single repository; no coordination file written"
      exit 0
    fi
    if [ "$(jq -r '.program // false' "${AFFECTED}")" != "true" ]; then
      fail "multi-repo parent specs live in the program home ($(jq -r '.program_home // "gw-docs"' "${AFFECTED}")/specs/); run program-home.sh relocate --feature-dir ${FEATURE_DIR} and continue there"
    fi
    case "${FEATURE_DIR%/*}" in
      .specify/specs|*/.specify/specs) fail "component .specify/specs/ is not a program parent; relocate to the program home's root specs/ first" ;;
      specs|*/specs) ;;
      *) fail "program parent feature directory must be under root specs/" ;;
    esac
    feature="$(basename "${FEATURE_DIR}")"
    [[ "${feature}" =~ ^([0-9]{3,})-[a-z0-9][a-z0-9-]*$ ]] || fail "feature dir name must be NNN-name: ${feature}"
    entry="${BASH_REMATCH[1]}"
    prev='{}'
    if [ -f "${OUT}" ]; then prev="$(jq -c --arg f "${feature}" 'if .feature == $f then . else {} end' "${OUT}")"; fi
    mkdir -p "$(dirname "${OUT}")"
    jq --arg feature "${feature}" --arg entry "${entry}" --arg parent "${JIRA_PARENT}" --argjson prev "${prev}" '
      (($prev.children // []) | map({key: .repo, value: .}) | from_entries) as $old
      | {schema_version: "2.0",
         feature: $feature,
         program_dir: "\(.program_home // "gw-docs")/specs/\($feature)",
         roadmap_entry: $entry,
         primary_repo: .primary_repo,
         jira_parent: (if $parent != "" then $parent else ($prev.jira_parent // null) end),
         children: [.repos | sort_by(.order)[]
           | (($old[.repo].branch) // $feature) as $b
           | {repo, branch: $b, spec_path: "\(.repo)/.specify/specs/\($b)/spec.md",
              depends_on, order, jira_key: ($old[.repo].jira_key // null)}]}
    ' "${AFFECTED}" > "${OUT}.tmp"
    mv "${OUT}.tmp" "${OUT}"
    echo "PASS wrote ${OUT} with $(jq '.children | length' "${OUT}") children"
    ;;
  set-jira)
    [ -n "${REPO}" ] && [ -n "${KEY}" ] || usage
    [[ "${KEY}" =~ ${KEY_RE} ]] || fail "invalid Jira key: ${KEY}"
    need_out
    child_exists "${REPO}"
    jq --arg r "${REPO}" --arg k "${KEY}" '(.children[] | select(.repo == $r) | .jira_key) = $k' "${OUT}" > "${OUT}.tmp"
    save
    echo "PASS ${REPO} jira_key ${KEY}"
    ;;
  set-parent)
    [ -n "${KEY}" ] || usage
    [[ "${KEY}" =~ ${KEY_RE} ]] || fail "invalid Jira key: ${KEY}"
    need_out
    jq --arg k "${KEY}" '.jira_parent = $k' "${OUT}" > "${OUT}.tmp"
    save
    echo "PASS jira_parent ${KEY}"
    ;;
  set-branch)
    [ -n "${REPO}" ] && [ -n "${BRANCH}" ] || usage
    [[ "${BRANCH}" =~ ^[0-9]{3,}-[a-z0-9][a-z0-9-]*$ ]] || fail "branch must be NNN-name: ${BRANCH}"
    need_out
    child_exists "${REPO}"
    jq --arg r "${REPO}" --arg b "${BRANCH}" '(.children[] | select(.repo == $r)) |= (.branch = $b | .spec_path = "\($r)/.specify/specs/\($b)/spec.md")' "${OUT}" > "${OUT}.tmp"
    save
    echo "PASS ${REPO} branch ${BRANCH}"
    ;;
  queue)
    need_out
    rc=0
    jq -c '
      .children as $c
      | ($c | map(.repo)) as $names
      | ([$c[] | .depends_on[] | select(. as $d | $names | index($d) == null)] | unique) as $missing
      | if ($missing | length) > 0 then error("depends_on names repos that are not children: \($missing | join(", "))") else . end
      | {done: [], left: ($c | sort_by(.order)), stuck: false}
      | until((.left | length) == 0 or .stuck;
          . as $s
          | ($s.left | map(select((.depends_on - ($s.done | map(.repo))) | length == 0))) as $ready
          | if ($ready | length) == 0 then .stuck = true
            else .done += [$ready[0]] | .left -= [$ready[0]] end)
      | if .stuck then error("dependency cycle among: \(.left | map(.repo) | join(", "))") else .done end
    ' "${OUT}" 2> >(sed 's/^jq: error ([^)]*): /coordination: /' >&2) || rc=$?
    [ "${rc}" -eq 0 ] || exit 1
    ;;
  *) usage ;;
esac

#!/usr/bin/env bash
set -Eeuo pipefail
[ "${DEBUG:-}" == "true" ] && set -x
#
# affected-repos.sh - deterministic part of speckit.gw.impact: which GW repositories a feature
# changes, in which order, and why. Prints one JSON object on stdout.
#
# Usage:
#   affected-repos.sh [--repos <a,b,...>] [--detect-file <file>] [--current <repo>]
#                     [--route-change] [--repositories <json>] [--graph <json>]
#
#   --repos         Repositories named explicitly (comma separated).
#   --detect-file   Text (usually the spec) to run through mx-skills' multi-repo detector
#                   (skills/_shared/multi-repo-detect.ts, via `npx tsx` from $PROJECT_ROOT); the
#                   repos it finds are added. The keyword mapping lives only in that detector.
#   --current       The repository the spec lives in (default: basename of the origin remote).
#                   Always included, except in the program home.
#   --program-home  The repository that holds program (parent) specs (default:
#                   $SPECKIT_GW_PROGRAM_HOME_REPO or gw-docs). When --current is the program home
#                   the spec is a program spec: the home itself is only in the set when --repos
#                   names it, and the output carries "program": true.
#   --route-change  A producer route is renamed, split, merged or removed: gw-e2e is added after
#                   every API repo in the set (gw-docs reference cross-repo-sync.md).
#   --repositories  default: $PROJECT_ROOT/.claude/repositories.json (array of repo objects)
#   --graph         default: $PROJECT_ROOT/gw-agents/config/repository-graph.json
#                   (object: {version, edges: [{from, to, type, label}]})
#
# Order rules (a repo comes after every repo it depends on; ties by category, then name):
#   - graph codeDep/deployDep edge from A to B, both in the set: B first. When B is a library
#     this is the library-first publish rule.
#   - Pact consumer-first: every pact_role=consumer repo in the set comes before every
#     pact_role=producer repo in the set; this replaces a graph edge from that consumer to
#     that producer (the consumer's contract lands first).
#   - --route-change: gw-e2e comes after every is_api_repo repo in the set.
#
# Output: {"multi_repo": bool, "primary_repo": str, "program": bool, "program_home": str,
#          "detected": [str],
#          "repos": [{"order", "repo", "category", "role", "depends_on": [str], "reasons": [str]}]}
# Exit: 0 ok, 1 unknown/deprecated repo or dependency cycle (message on stderr), 2 usage.

usage() { awk 'NR > 4 && /^#/ { sub(/^# ?/, ""); print; next } NR > 4 { exit }' "${BASH_SOURCE[0]}" >&2; exit 2; }

find_project_root() {
  local dir="${PWD}"
  while [ "${dir}" != "/" ]; do
    if [ -f "${dir}/.claude/repositories.json" ]; then printf '%s\n' "${dir}"; return 0; fi
    dir="$(dirname "${dir}")"
  done
  return 1
}

REPOS=""
DETECT_FILE=""
CURRENT=""
PROGRAM_HOME="${SPECKIT_GW_PROGRAM_HOME_REPO:-gw-docs}"
ROUTE_CHANGE=false
REPOSITORIES=""
GRAPH=""
while [ $# -gt 0 ]; do
  case "$1" in
    --repos) [ $# -ge 2 ] || usage; REPOS="$2"; shift ;;
    --detect-file) [ $# -ge 2 ] || usage; DETECT_FILE="$2"; shift ;;
    --current) [ $# -ge 2 ] || usage; CURRENT="$2"; shift ;;
    --program-home) [ $# -ge 2 ] || usage; PROGRAM_HOME="$2"; shift ;;
    --route-change) ROUTE_CHANGE=true ;;
    --repositories) [ $# -ge 2 ] || usage; REPOSITORIES="$2"; shift ;;
    --graph) [ $# -ge 2 ] || usage; GRAPH="$2"; shift ;;
    -h|--help) usage ;;
    *) usage ;;
  esac
  shift
done

command -v jq >/dev/null || { echo "affected-repos: jq not found" >&2; exit 1; }
if [ -z "${PROJECT_ROOT:-}" ]; then PROJECT_ROOT="$(find_project_root || true)"; fi
REPOSITORIES="${REPOSITORIES:-${PROJECT_ROOT:-}/.claude/repositories.json}"
GRAPH="${GRAPH:-${PROJECT_ROOT:-}/gw-agents/config/repository-graph.json}"
[ -f "${REPOSITORIES}" ] || { echo "affected-repos: repositories file not found: ${REPOSITORIES}" >&2; exit 1; }
[ -f "${GRAPH}" ] || { echo "affected-repos: repository graph not found: ${GRAPH}" >&2; exit 1; }

if [ -z "${CURRENT}" ]; then
  url="$(git remote get-url origin 2>/dev/null || true)"
  [ -n "${url}" ] || { echo "affected-repos: no origin remote; pass --current <repo>" >&2; exit 1; }
  CURRENT="$(basename "${url}")"
  CURRENT="${CURRENT%.git}"
fi

detected='[]'
if [ -n "${DETECT_FILE}" ]; then
  [ -f "${DETECT_FILE}" ] || { echo "affected-repos: --detect-file not found: ${DETECT_FILE}" >&2; exit 1; }
  detector=""
  for c in "${HOME}/.claude/skills/_shared/multi-repo-detect.ts" "${PROJECT_ROOT:-}/mx-skills/skills/_shared/multi-repo-detect.ts"; do
    if [ -f "${c}" ]; then detector="${c}"; break; fi
  done
  [ -n "${detector}" ] || { echo "affected-repos: multi-repo-detect.ts not found (install mx-skills via gw-agents update.sh)" >&2; exit 1; }
  [ -n "${PROJECT_ROOT:-}" ] || { echo "affected-repos: PROJECT_ROOT not found" >&2; exit 1; }
  detected="$(jq -Rs '{description: .}' "${DETECT_FILE}" | (cd "${PROJECT_ROOT}" && npx tsx "${detector}") | jq -c 'if type == "array" then . else error("detector output is not an array") end')"
fi

rc=0
jq -n -c \
  --slurpfile reg "${REPOSITORIES}" \
  --slurpfile graph "${GRAPH}" \
  --argjson detected "${detected}" \
  --arg explicit "${REPOS}" \
  --arg current "${CURRENT}" \
  --arg home "${PROGRAM_HOME}" \
  --argjson route "${ROUTE_CHANGE}" '
  def rank: {library: 0, infra: 1, api: 2, frontend: 3, testing: 4, "docs-tooling": 5}[.] // 6;
  ($reg[0] | map({key: .name, value: .}) | from_entries) as $by
  | ($current == $home) as $program
  | ($explicit | split(",") | map(gsub("^\\s+|\\s+$"; "")) | map(select(length > 0))) as $explicit_list
  | ((if $program then [] else [$current] end)
     + (if $program then $detected - [$home] else $detected end)
     + $explicit_list | unique) as $named
  | ($named | map(select($by[.] == null))) as $unknown
  | ($named | map(select($by[.] != null and $by[.].deprecated == true))) as $deprecated
  | if ($unknown | length) > 0 then error("unknown repositories: \($unknown | join(", "))")
    elif ($deprecated | length) > 0 then error("deprecated repositories: \($deprecated | map(. + (if $by[.].replacedBy then " (use " + $by[.].replacedBy + ")" else "" end)) | join(", "))")
    else . end
  | (if $route and ($named | any($by[.].is_api_repo == true)) and $by["gw-e2e"] != null then ($named + ["gw-e2e"] | unique) else $named end) as $set
  | def inset: . as $r | $set | index($r) != null;
  ( [ $graph[0].edges[]
      | select((.type == "codeDep" or .type == "deployDep") and (.from | inset) and (.to | inset) and .from != .to)
      | select(($by[.from].pact_role == "consumer" and $by[.to].pact_role == "producer") | not)
      | {repo: .from, dep: .to,
         reason: (if $by[.to].category == "library"
                  then "library-first publish: \(.to) is released before \(.from) consumes it (\(.label))"
                  else "\(.from) \(.type) on \(.to): \(.label)" end)} ]
  + [ $set[] as $c | $set[] as $p
      | select($by[$c].pact_role == "consumer" and $by[$p].pact_role == "producer" and $c != $p)
      | {repo: $p, dep: $c, reason: "Pact consumer-first: \($c) publishes its consumer contract before \($p) implements it (\($c) code that needs the deployed \($p) change ships behind that contract)"} ]
  + (if $route then [ $set[] as $a | select($by[$a].is_api_repo == true and $a != "gw-e2e" and ("gw-e2e" | inset))
      | {repo: "gw-e2e", dep: $a, reason: "route change: gw-e2e api/** helpers and tests/integration/flows/** sync after \($a)"} ] else [] end)
  ) as $edges
  | ($set | map({key: ., value: ([$edges[] as $e | select($e.repo == .) | $e.dep] | unique)}) | from_entries) as $deps
  | ($set | map({key: ., value: ($by[.].category | rank)}) | from_entries) as $rank
  | {done: [], left: $set, stuck: false}
  | until((.left | length) == 0 or .stuck;
      . as $s
      | ($s.left | map(select((($deps[.] // []) - $s.done) | length == 0)) | sort_by([$rank[.], .])) as $ready
      | if ($ready | length) == 0 then .stuck = true else .done += [$ready[0]] | .left -= [$ready[0]] end)
  | if .stuck then error("dependency cycle among: \(.left | join(", "))") else . end
  | .done as $order
  | {multi_repo: (($order | length) > 1),
     primary_repo: $current,
     program: $program,
     program_home: $home,
     detected: $detected,
     repos: [ range(0; $order | length) as $i | $order[$i] as $r
       | {order: ($i + 1), repo: $r, category: $by[$r].category,
          role: (if $by[$r].pact_role then "pact-" + $by[$r].pact_role
                 elif $by[$r].category == "library" then "library"
                 elif $by[$r].is_api_repo == true then "api"
                 else $by[$r].category end),
          depends_on: $deps[$r],
          reasons: ([$edges[] | select(.repo == $r) | .reason]
                    + (if $r == $current then ["the spec lives here"] else [] end)
                    + (if ($detected | index($r)) != null then ["named in the spec (multi-repo-detect)"] else [] end))} ] }
' 2> >(sed 's/^jq: error ([^)]*): /affected-repos: /' >&2) || rc=$?
[ "${rc}" -eq 0 ] || exit 1

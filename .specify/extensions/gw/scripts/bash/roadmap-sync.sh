#!/usr/bin/env bash
set -Eeuo pipefail
[ "${DEBUG:-}" == "true" ] && set -x
#
# roadmap-sync.sh - roll program child-spec status up into the program roadmap and report drift.
#
# Usage: roadmap-sync.sh (--check | --write) [--home-dir <dir>] [--roadmap <file>] [--worktrees]
#                        [--repositories <json>]
#
#   --check         Report only. Exit 1 on any drift.
#   --write         Set each program entry's `[status: ...]` to the rolled-up child status, then
#                   report the drift that remains. Exit 1 when drift remains.
#   --home-dir      The program home checkout (default: the current git repository when its origin
#                   is the program home, else $PROJECT_ROOT/<home>; home = SPECKIT_GW_PROGRAM_HOME_REPO
#                   or gw-docs). Programs are <home-dir>/specs/*/coordination.json.
#   --roadmap       default: <home-dir>/specs/roadmap.md (the roadmap extension's format: ledger
#                   entries `### NNN — Title  [status: <lifecycle>]` with `- **Field:** value` bullets).
#   --worktrees     Also read child specs in $PROJECT_ROOT/worktrees/<repo>/*/ (in-flight work; a
#                   worktree copy wins over the checkout's copy of the same spec dir).
#   --repositories  default: $PROJECT_ROOT/config/repositories.json (legacy .claude fallback);
#                   every active repository, including the home, is scanned for child specs,
#                   $PROJECT_ROOT/<repo>/.specify/specs/*/spec.md with frontmatter `parent:`.
#
# Program entry NNN expects the repos of the coordination.json whose roadmap_entry is NNN, plus
# any listed in the entry's `- **Repos:** a, b` bullet.
# Child status: frontmatter `status:` when it is a lifecycle value; else from the spec dir's
# tasks.md: all tasks checked = implemented, some = in-progress, none or no tasks.md = specced.
# Rolled-up entry status: every expected child verified = verified; every child implemented or
# verified = implemented (a verified entry stays verified); any child started = in-progress; every
# child present and specced = specced; otherwise unchanged. deferred and abandoned entries are
# never changed and report no missing children.
#
# Output lines: `DRIFT missing-child entry=NNN repo=R`, `DRIFT status entry=NNN roadmap=S
# children=T`, `DRIFT unknown-entry repo=R spec=P roadmap_entry=X`, `DRIFT unknown-parent repo=R
# spec=P parent=D`, `WROTE entry=NNN status S -> T`, then `PASS|FAIL roadmap-sync <summary>`.
# Exit: 0 no drift, 1 drift, 2 usage or unreadable input.

usage() { awk 'NR > 4 && /^#/ { sub(/^# ?/, ""); print; next } NR > 4 { exit }' "${BASH_SOURCE[0]}" >&2; exit 2; }
die() { echo "roadmap-sync: $*" >&2; exit 2; }

BIN="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOME_REPO="${SPECKIT_GW_PROGRAM_HOME_REPO:-gw-docs}"
MODE=""
HOME_DIR=""
ROADMAP=""
WORKTREES=false
REPOSITORIES=""
while [ $# -gt 0 ]; do
  case "$1" in
    --check) MODE="check" ;;
    --write) MODE="write" ;;
    --home-dir) [ $# -ge 2 ] || usage; HOME_DIR="${2%/}"; shift ;;
    --roadmap) [ $# -ge 2 ] || usage; ROADMAP="$2"; shift ;;
    --worktrees) WORKTREES=true ;;
    --repositories) [ $# -ge 2 ] || usage; REPOSITORIES="$2"; shift ;;
    *) usage ;;
  esac
  shift
done
[ -n "${MODE}" ] || usage
command -v jq >/dev/null || die "jq not found"

if [ -z "${PROJECT_ROOT:-}" ]; then
  dir="${PWD}"
  while [ "${dir}" != "/" ]; do
    if [ -f "${dir}/config/repositories.json" ] || [ -f "${dir}/.claude/repositories.json" ]; then PROJECT_ROOT="${dir}"; break; fi
    dir="$(dirname "${dir}")"
  done
fi
[ -n "${PROJECT_ROOT:-}" ] || die "PROJECT_ROOT not set and no ancestor contains config/repositories.json"
export PROJECT_ROOT
if [ -z "${HOME_DIR}" ]; then
  top="$(git rev-parse --show-toplevel 2>/dev/null || true)"
  origin="$(git remote get-url origin 2>/dev/null || true)"
  origin="$(basename "${origin%.git}")"
  if [ -n "${top}" ] && [ "${origin}" == "${HOME_REPO}" ]; then HOME_DIR="${top}"; else HOME_DIR="${PROJECT_ROOT}/${HOME_REPO}"; fi
fi
ROADMAP="${ROADMAP:-${HOME_DIR}/specs/roadmap.md}"
if [ -z "${REPOSITORIES}" ]; then
  REPOSITORIES="${PROJECT_ROOT}/config/repositories.json"
  [ -f "${REPOSITORIES}" ] || REPOSITORIES="${PROJECT_ROOT}/.claude/repositories.json"
fi
[ -f "${ROADMAP}" ] || die "roadmap not found: ${ROADMAP}"
[ -f "${REPOSITORIES}" ] || die "repositories file not found: ${REPOSITORIES}"

# Ledger entries as a JSON array: [{id, status, line, spec_dir, repos: [..]}].
entries="$(awk '
  function emit() { if (id != "") printf "%s\t%s\t%s\t%s\t%s\n", id, st, ln, sd, rp }
  /^### [0-9]+[[:space:]]/ {
    emit(); id = $2; st = ""; sd = ""; rp = ""; ln = NR
    if (match($0, /\[status: [a-z-]+\]/)) st = substr($0, RSTART + 9, RLENGTH - 10)
    next
  }
  /^##? / { emit(); id = "" ; next }
  id != "" && /^- \*\*Spec dir:\*\*/ { v = $0; sub(/^- \*\*Spec dir:\*\*[[:space:]]*/, "", v); sd = v }
  id != "" && /^- \*\*Repos:\*\*/ { v = $0; sub(/^- \*\*Repos:\*\*[[:space:]]*/, "", v); rp = v }
  END { emit() }
' "${ROADMAP}" | jq -R -s -c '
  split("\n") | map(select(length > 0) | split("\t")
    | {id: .[0], status: .[1], line: (.[2] | tonumber), spec_dir: .[3],
       repos: (.[4] | split(",") | map(gsub("^\\s+|\\s+$|`"; "")) | map(select(length > 0)))})')"

# Programs: [{entry, dir, repos: [..]}] from every coordination.json in the home.
programs='[]'
for f in "${HOME_DIR}"/specs/*/coordination.json; do
  [ -f "${f}" ] || continue
  programs="$(jq -c --argjson acc "${programs}" '$acc + [{entry: (.roadmap_entry // ""), dir: .program_dir, repos: [.children[].repo]}]' "${f}")"
done

# Child specs across component repos.
status_of() {
  local spec="$1" fm tasks
  fm="$(bash "${BIN}/spec-frontmatter.sh" get "${spec}" status)"
  case "${fm}" in undecided|needs-info|planned|specced|in-progress|implemented|verified|deferred|abandoned) printf '%s' "${fm}"; return 0 ;; esac
  tasks="$(dirname "${spec}")/tasks.md"
  if [ ! -f "${tasks}" ]; then printf 'specced'; return 0; fi
  awk '/^[[:space:]]*- \[[ xX~]\]/ { n++; if ($0 ~ /- \[[xX]\]/) d++ }
       END { if (n > 0 && d == n) print "implemented"; else if (d > 0) print "in-progress"; else print "specced" }' "${tasks}" | tr -d '\n'
}
children='[]'
add_child() {
  local repo="$1" spec="$2" parent entry st ok=false
  parent="$(bash "${BIN}/spec-frontmatter.sh" get "${spec}" parent)"
  [ -n "${parent}" ] || return 0
  entry="$(bash "${BIN}/spec-frontmatter.sh" get "${spec}" roadmap_entry)"
  st="$(status_of "${spec}")"
  case "${parent}" in "${HOME_REPO}/specs/"?*) [ -d "${HOME_DIR}/${parent#"${HOME_REPO}"/}" ] && ok=true ;; esac
  children="$(jq -c --arg r "${repo}" --arg s "${spec#"${PROJECT_ROOT}"/}" --arg d "$(basename "$(dirname "${spec}")")" \
    --arg p "${parent}" --arg e "${entry}" --arg st "${st}" --argjson ok "${ok}" \
    'map(select((.repo == $r and .dir == $d) | not)) + [{repo: $r, spec: $s, dir: $d, parent: $p, parent_ok: $ok, entry: $e, status: $st}]' <<< "${children}")"
}
while IFS= read -r repo; do
  for spec in "${PROJECT_ROOT}/${repo}"/.specify/specs/*/spec.md; do
    [ -f "${spec}" ] && add_child "${repo}" "${spec}"
  done
  if [ "${WORKTREES}" == "true" ]; then
    while IFS= read -r root; do
      [ "${root}" != "${PROJECT_ROOT}/${repo}/.specify/specs" ] || continue
      for spec in "${root}"/*/spec.md; do
        [ -f "${spec}" ] || continue
        resolved="$(bash "${BIN}/program-home.sh" resolve "${repo}/.specify/specs/$(basename "$(dirname "${spec}")")/spec.md")" || die "cannot resolve child spec ${spec}"
        add_child "${repo}" "${resolved}"
      done
    done < <(bash "${BIN}/program-home.sh" roots --repo "${repo}" --component)
  fi
done < <(jq -r '.[] | select(.deprecated != true) | .name' "${REPOSITORIES}")

# Drift and the status each entry should carry.
result="$(jq -n -c --argjson entries "${entries}" --argjson programs "${programs}" --argjson children "${children}" \
  '
  def done_: . == "implemented" or . == "verified";
  def started: . == "in-progress" or done_;
  ($entries | map(.id)) as $ids
  | [ $entries[] as $e
      | ([$programs[] | select(.entry == $e.id) | .repos[]] + $e.repos | unique) as $want
      | ([$children[] | select(.entry == $e.id)]) as $mine
      | ($want | map(. as $r | {repo: $r, st: ([$mine[] | select(.repo == $r) | .status] | if length == 0 then null
          elif all(. == "verified") then "verified" elif all(done_) then "implemented"
          elif any(started) then "in-progress" else "specced" end)})) as $per
      | (if ($want | length) == 0 then null
         elif all($per[]; .st == "verified") then "verified"
         elif all($per[]; .st != null and (.st | done_)) then "implemented"
         elif any($per[]; .st != null and (.st | started)) then "in-progress"
         elif all($per[]; .st == "specced") then "specced"
         else null end) as $rolled
      | (if $rolled == null or $e.status == "deferred" or $e.status == "abandoned" then $e.status
         elif $rolled == "implemented" and $e.status == "verified" then "verified"
         else $rolled end) as $target
      | {id: $e.id, line: $e.line, status: $e.status, target: $target,
         missing: (if $e.status == "deferred" or $e.status == "abandoned" then [] else [$per[] | select(.st == null) | .repo] end)} ] as $rows
  | {rows: $rows,
     unknown_entry: [$children[] | select(.entry as $x | $ids | index($x) == null)],
     unknown_parent: [$children[] | select(.parent_ok | not)]}')"

drift=0
while IFS= read -r line; do
  [ -n "${line}" ] || continue
  printf 'DRIFT %s\n' "${line}"
  drift=$((drift + 1))
done < <(jq -r '
  (.rows[] | .id as $id | .missing[] | "missing-child entry=\($id) repo=\(.)"),
  (.unknown_entry[] | "unknown-entry repo=\(.repo) spec=\(.spec) roadmap_entry=\(if .entry == "" then "(none)" else .entry end)"),
  (.unknown_parent[] | "unknown-parent repo=\(.repo) spec=\(.spec) parent=\(.parent)")' <<< "${result}")

changes="$(jq -c '[.rows[] | select(.target != .status)]' <<< "${result}")"
if [ "${MODE}" == "check" ]; then
  while IFS= read -r line; do
    [ -n "${line}" ] || continue
    printf 'DRIFT %s\n' "${line}"
    drift=$((drift + 1))
  done < <(jq -r '.[] | "status entry=\(.id) roadmap=\(.status) children=\(.target)"' <<< "${changes}")
elif [ "$(jq 'length' <<< "${changes}")" -gt 0 ]; then
  edits="$(jq -r '.[] | "\(.line)\t\(.target)"' <<< "${changes}")"
  EDITS="${edits}" awk '
    BEGIN { n = split(ENVIRON["EDITS"], e, "\n"); for (i = 1; i <= n; i++) if (e[i] != "") { t = index(e[i], "\t"); want[substr(e[i], 1, t - 1)] = substr(e[i], t + 1) } }
    (NR in want) { sub(/\[status: [a-z-]+\]/, "[status: " want[NR] "]") }
    { print }' "${ROADMAP}" > "${ROADMAP}.tmp"
  mv "${ROADMAP}.tmp" "${ROADMAP}"
  jq -r '.[] | "WROTE entry=\(.id) status \(.status) -> \(.target)"' <<< "${changes}"
fi

summary="$(jq -r '"\(.rows | length) entries"' <<< "${result}"), $(jq 'length' <<< "${children}") child specs"
if [ "${drift}" -eq 0 ]; then
  echo "PASS roadmap-sync ${summary}, no drift"
else
  echo "FAIL roadmap-sync ${summary}, ${drift} drift"
  exit 1
fi

#!/usr/bin/env bash
set -Eeuo pipefail
[ "${DEBUG:-}" == "true" ] && set -x
#
# jira-link.sh - link a program child spec's Jira Epic into the program: parent it under the
# program Objective and add Blocks links to its sibling Epics. Deterministic part of
# speckit.gw.jira-link (after_tasks, after speckit.jira.specstoissues).
#
# Usage: jira-link.sh --feature-dir <.specify/specs/NNN-name> [--repo <repo>] [--dry-run]
#
#   --feature-dir  The child feature dir in this component repo (spec.md, jira-mapping.json).
#   --repo         This repository (default: basename of the origin remote).
#   --dry-run      Print every planned call (`PLAN jira/<skill> <json>`, `PLAN write ...`) and call
#                  nothing; Jira state is assumed empty, so the plan is the full set of writes.
#
# Inputs:
#   spec.md frontmatter `parent:`       the program dir (gw-docs/specs/NNN-x). Absent = standalone
#                                       spec: prints `SKIP` and exits 0.
#   <feature-dir>/jira-mapping.json     written by speckit.jira.specstoissues (jira v3.0.0); the
#                                       child Epic key is `.epic.key`. Absent: `SKIP`, exit 0.
#   <program dir>/coordination.json     children, depends_on, jira keys (program-home.sh resolve).
#   <program dir>/jira-mapping.json     the program spec's mapping; `.epic.key` is the Objective
#                                       (its spec_artifact is Objective). Falls back to
#                                       coordination.json jira_parent.
#   sibling Epic keys                   coordination.json children[].jira_key, else the sibling's
#                                       <repo>/.specify/specs/<branch>/jira-mapping.json `.epic.key`.
#
# Writes (each only when it is not already true; get_issue fields parent,issuelinks,labels is read
# first): update_issue parent = Objective; update_issue labels += multi-repo-split (full set, the
# skill replaces labels); add_issue_link Blocks with inward = the dependency (blocker) and
# outward = the dependent, for every depends_on edge that touches this child and whose other end
# has a key (otherwise `PENDING`, linked when that sibling runs); coordination.json jira_key and
# jira_parent; spec.md frontmatter program_epic = Objective.
# Jira calls run as `cd $PROJECT_ROOT && npx tsx .claude/skills/jira/<skill>.ts '<json>'`;
# SPECKIT_GW_JIRA_RUNNER=<cmd> replaces that with `<cmd> <skill> <json>` (tests).
# Output: `PLAN|CALL|OK|PENDING ...` lines, then `PASS jira-link <summary>`.
# Exit: 0 ok or skipped, 1 failure, 2 usage.

usage() { awk 'NR > 4 && /^#/ { sub(/^# ?/, ""); print; next } NR > 4 { exit }' "${BASH_SOURCE[0]}" >&2; exit 2; }
fail() { echo "jira-link: $*" >&2; exit 1; }

BIN="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FEATURE_DIR=""
REPO=""
DRY_RUN=false
while [ $# -gt 0 ]; do
  case "$1" in
    --feature-dir) [ $# -ge 2 ] || usage; FEATURE_DIR="${2%/}"; shift ;;
    --repo) [ $# -ge 2 ] || usage; REPO="$2"; shift ;;
    --dry-run) DRY_RUN=true ;;
    *) usage ;;
  esac
  shift
done
[ -n "${FEATURE_DIR}" ] || usage
command -v jq >/dev/null || fail "jq not found"
SPEC="${FEATURE_DIR}/spec.md"
[ -f "${SPEC}" ] || fail "no spec.md in ${FEATURE_DIR}"
KEY_RE='^[A-Z][A-Z0-9]+-[0-9]+$'

parent="$(bash "${BIN}/spec-frontmatter.sh" get "${SPEC}" parent)"
if [ -z "${parent}" ]; then echo "SKIP standalone spec (no parent: in ${SPEC}); nothing to link"; exit 0; fi
mapping="${FEATURE_DIR}/jira-mapping.json"
if [ ! -f "${mapping}" ]; then echo "SKIP no ${mapping}; run speckit.jira.specstoissues first"; exit 0; fi
child="$(jq -r '.epic.key // empty' "${mapping}")"
[[ "${child}" =~ ${KEY_RE} ]] || fail "${mapping} has no valid .epic.key"

if [ -z "${PROJECT_ROOT:-}" ]; then
  dir="${PWD}"
  while [ "${dir}" != "/" ]; do
    if [ -f "${dir}/config/repositories.json" ] || [ -f "${dir}/.claude/repositories.json" ]; then PROJECT_ROOT="${dir}"; break; fi
    dir="$(dirname "${dir}")"
  done
fi
[ -n "${PROJECT_ROOT:-}" ] || fail "PROJECT_ROOT not set and no ancestor contains config/repositories.json"
export PROJECT_ROOT
if [ -z "${REPO}" ]; then
  url="$(git remote get-url origin 2>/dev/null || true)"
  [ -n "${url}" ] || fail "no origin remote; pass --repo <repo>"
  REPO="$(basename "${url%.git}")"
fi

pdir="$(bash "${BIN}/program-home.sh" resolve "${parent}")" || fail "program dir ${parent} not found"
COORD="${pdir}/coordination.json"
[ -f "${COORD}" ] || fail "${COORD} not found"
me="$(jq -c --arg r "${REPO}" 'first(.children[] | select(.repo == $r)) // empty' "${COORD}")"
[ -n "${me}" ] || fail "${REPO} is not a child in ${COORD}"
objective=""
if [ -f "${pdir}/jira-mapping.json" ]; then objective="$(jq -r '.epic.key // empty' "${pdir}/jira-mapping.json")"; fi
[ -n "${objective}" ] || objective="$(jq -r '.jira_parent // empty' "${COORD}")"
if [ -n "${objective}" ] && ! [[ "${objective}" =~ ${KEY_RE} ]]; then fail "invalid program Objective key: ${objective}"; fi

# key_of <repo>: a sibling's Epic key, or nothing.
key_of() {
  local c k f
  c="$(jq -c --arg r "$1" 'first(.children[] | select(.repo == $r))' "${COORD}")"
  k="$(jq -r '.jira_key // empty' <<< "${c}")"
  if [ -z "${k}" ]; then
    f="$(bash "${BIN}/program-home.sh" resolve "$1/.specify/specs/$(jq -r '.branch' <<< "${c}")/jira-mapping.json" --optional)" || fail "cannot resolve sibling mapping for $1"
    if [ -n "${f}" ]; then k="$(jq -r '.epic.key // empty' "${f}")"; fi
  fi
  printf '%s' "${k}"
}

# Plan and call lines go to fd 3 (stdout) so callers can capture a skill's JSON on stdout.
exec 3>&1
jira() {
  local skill="$1" json="$2" runner=()
  if [ "${DRY_RUN}" == "true" ]; then printf 'PLAN jira/%s %s\n' "${skill}" "${json}" >&3; return 0; fi
  printf 'CALL jira/%s %s\n' "${skill}" "${json}" >&3
  if [ -n "${SPECKIT_GW_JIRA_RUNNER:-}" ]; then
    read -r -a runner <<< "${SPECKIT_GW_JIRA_RUNNER}"
    "${runner[@]}" "${skill}" "${json}"
  else
    (cd "${PROJECT_ROOT}" && npx tsx ".claude/skills/jira/${skill}.ts" "${json}")
  fi
}
local_write() {
  if [ "${DRY_RUN}" == "true" ]; then printf 'PLAN write %s %s\n' "$(basename "$2")" "${*:3}" >&3; return 0; fi
  "$@" >/dev/null
}

writes=0
pending=0
# 1. Record keys locally.
if [ "$(jq -r '.jira_key // empty' <<< "${me}")" != "${child}" ]; then
  local_write bash "${BIN}/coordination.sh" set-jira --repo "${REPO}" --key "${child}" --out "${COORD}"
fi
if [ -n "${objective}" ]; then
  if [ "$(jq -r '.jira_parent // empty' "${COORD}")" != "${objective}" ]; then
    local_write bash "${BIN}/coordination.sh" set-parent --key "${objective}" --out "${COORD}"
  fi
  if [ "$(bash "${BIN}/spec-frontmatter.sh" get "${SPEC}" program_epic)" != "${objective}" ]; then
    local_write bash "${BIN}/spec-frontmatter.sh" set "${SPEC}" program_epic "${objective}"
  fi
fi

# 2. Current Jira state of the child Epic.
state="$(jira get_issue "$(jq -cn --arg k "${child}" '{issue_key: $k, fields: "parent,issuelinks,labels"}')")"
[ -n "${state}" ] || state='{}'
jq -e 'type == "object"' >/dev/null <<< "${state}" || fail "get_issue ${child} returned no JSON object"

# 3. Parent and label.
if [ -z "${objective}" ]; then
  echo "PENDING ${child} parent: the program spec has no Jira Objective yet (run speckit.jira.specstoissues in the program home)"
  pending=$((pending + 1))
elif [ "$(jq -r '.fields.parent.key // empty' <<< "${state}")" == "${objective}" ]; then
  echo "OK ${child} parent ${objective}"
else
  jira update_issue "$(jq -cn --arg k "${child}" --arg p "${objective}" '{issue_key: $k, parent: $p, notify_users: false}')" >/dev/null
  writes=$((writes + 1))
fi
if jq -e '(.fields.labels // []) | index("multi-repo-split") != null' >/dev/null <<< "${state}"; then
  echo "OK ${child} label multi-repo-split"
else
  jira update_issue "$(jq -c --arg k "${child}" '{issue_key: $k, labels: ((.fields.labels // []) + ["multi-repo-split"] | unique), notify_users: false}' <<< "${state}")" >/dev/null
  writes=$((writes + 1))
fi

# 4. Blocks links for every depends_on edge that touches this child.
# link <blocker key> <blocked key>
link() {
  local blocker="$1" blocked="$2" have
  if [ "${blocker}" == "${child}" ]; then
    have="$(jq -r --arg o "${blocked}" 'any((.fields.issuelinks // [])[]; .type.name == "Blocks" and .outwardIssue.key == $o)' <<< "${state}")"
  else
    have="$(jq -r --arg i "${blocker}" 'any((.fields.issuelinks // [])[]; .type.name == "Blocks" and .inwardIssue.key == $i)' <<< "${state}")"
  fi
  if [ "${have}" == "true" ]; then echo "OK ${blocker} blocks ${blocked}"; return 0; fi
  jira add_issue_link "$(jq -cn --arg i "${blocker}" --arg o "${blocked}" '{inward_issue_key: $i, outward_issue_key: $o, link_type: "Blocks"}')" >/dev/null
  writes=$((writes + 1))
}
while IFS= read -r dep; do
  [ -n "${dep}" ] || continue
  k="$(key_of "${dep}")"
  if [ -n "${k}" ]; then link "${k}" "${child}"; else echo "PENDING ${dep} blocks ${child}: ${dep} has no Epic yet"; pending=$((pending + 1)); fi
done < <(jq -r '.depends_on[]' <<< "${me}")
while IFS= read -r dependent; do
  [ -n "${dependent}" ] || continue
  k="$(key_of "${dependent}")"
  if [ -n "${k}" ]; then link "${child}" "${k}"; else echo "PENDING ${child} blocks ${dependent}: ${dependent} has no Epic yet"; pending=$((pending + 1)); fi
done < <(jq -r --arg r "${REPO}" '.children[] | select(.depends_on | index($r) != null) | .repo' "${COORD}")

echo "PASS jira-link ${REPO} ${child} -> ${objective:-(no Objective yet)}: ${writes} Jira writes, ${pending} pending"

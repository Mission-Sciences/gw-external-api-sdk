#!/usr/bin/env bash
set -Eeuo pipefail
[ "${DEBUG:-}" == "true" ] && set -x
#
# spec-frontmatter.sh - read and write the flat YAML frontmatter block of a spec.md.
#
# Usage:
#   spec-frontmatter.sh get <spec.md> <key>
#   spec-frontmatter.sh set <spec.md> <key> <value> [<key> <value>...]
#
# The frontmatter is the block between a first line `---` and the next `---`, one `key: value`
# per line. Program child specs carry three keys:
#   parent: gw-docs/specs/<NNN-feature>   the program (parent) spec dir, relative to PROJECT_ROOT
#   program_epic: <KEY>                   the program Objective's Jira key ("" until linked)
#   roadmap_entry: "<NNN>"                the entry id in gw-docs specs/roadmap.md
#
# get  prints the value (surrounding quotes removed), or nothing when the key or block is absent.
# set  replaces each key in place, appends missing keys to the block, and creates the block at
#      the top of the file when there is none. Values are written double-quoted.
# Exit: 0 ok, 1 missing file or invalid key, 2 usage.

usage() { awk 'NR > 4 && /^#/ { sub(/^# ?/, ""); print; next } NR > 4 { exit }' "${BASH_SOURCE[0]}" >&2; exit 2; }
fail() { echo "spec-frontmatter: $*" >&2; exit 1; }

[ $# -ge 3 ] || usage
CMD="$1"
SPEC="$2"
shift 2
[ -f "${SPEC}" ] || fail "file not found: ${SPEC}"
KEY_RE='^[a-z][a-z0-9_]*$'

case "${CMD}" in
  get)
    [ $# -eq 1 ] || usage
    [[ "$1" =~ ${KEY_RE} ]] || fail "invalid key: $1"
    awk -v k="$1" '
      NR == 1 { if ($0 != "---") exit; next }
      /^---[[:space:]]*$/ { exit }
      index($0, k ":") == 1 {
        v = substr($0, length(k) + 2)
        sub(/^[[:space:]]+/, "", v); sub(/[[:space:]]+$/, "", v)
        if (v ~ /^".*"$/ || v ~ /^'\''.*'\''$/) v = substr(v, 2, length(v) - 2)
        print v; exit
      }' "${SPEC}"
    ;;
  set)
    [ $# -ge 2 ] && [ $(($# % 2)) -eq 0 ] || usage
    pairs=""
    while [ $# -gt 0 ]; do
      [[ "$1" =~ ${KEY_RE} ]] || fail "invalid key: $1"
      case "$2" in *$'\n'*|*'"'*) fail "value for $1 must be one line without double quotes" ;; esac
      pairs+="$1"$'\t'"$2"$'\n'
      shift 2
    done
    tmp="${SPEC}.fm.tmp"
    PAIRS="${pairs}" awk '
      BEGIN {
        n = split(ENVIRON["PAIRS"], lines, "\n")
        for (i = 1; i <= n; i++) if (lines[i] != "") {
          t = index(lines[i], "\t"); k = substr(lines[i], 1, t - 1)
          order[++cnt] = k; val[k] = substr(lines[i], t + 1)
        }
      }
      function flush(   i) { for (i = 1; i <= cnt; i++) if (!(order[i] in done)) printf "%s: \"%s\"\n", order[i], val[order[i]] }
      NR == 1 && $0 != "---" { print "---"; flush(); print "---"; print; next }
      NR == 1 { print; infm = 1; next }
      infm && /^---[[:space:]]*$/ { flush(); print; infm = 0; next }
      infm {
        c = index($0, ":")
        if (c > 1) { k = substr($0, 1, c - 1); if (k in val) { printf "%s: \"%s\"\n", k, val[k]; done[k] = 1; next } }
      }
      { print }
      END { if (NR == 0) { print "---"; flush(); print "---" } }
    ' "${SPEC}" > "${tmp}"
    mv "${tmp}" "${SPEC}"
    ;;
  *) usage ;;
esac

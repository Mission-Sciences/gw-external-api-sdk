#!/usr/bin/env bash
set -Eeuo pipefail
[ "${DEBUG:-}" == "true" ] && set -x
#
# bug-slug.sh - deterministic, unique bug directory slug for a bug signal.
#
# Usage: bug-slug.sh <signal> [--bugs-dir <dir>]
#   <signal>    sentry:<id|url>, jira:<KEY>, feedback:<id>, recording:<KEY>[:<attachment>], or text
#   --bugs-dir  default .specify/bugs
#
# Prints {"slug": "<slug>", "kind": "<sentry|jira|feedback|recording|text>"}. The slug is
# lower-case kebab-case, at most 48 characters, and does not exist yet under --bugs-dir
# (-2, -3, ... is appended when needed). When a bug directory under --bugs-dir already holds this
# exact signal (its first line, verbatim, in signal.md or assessment.md), that directory's slug is
# printed instead, so re-running a command on the same signal reuses the same bug. Exit: 0 ok, 2 usage.

usage() { echo "usage: bug-slug.sh <signal> [--bugs-dir <dir>]" >&2; exit 2; }

SIGNAL=""
BUGS_DIR=".specify/bugs"
while [ $# -gt 0 ]; do
  case "$1" in
    --bugs-dir) [ $# -ge 2 ] || usage; BUGS_DIR="$2"; shift ;;
    -h|--help) usage ;;
    *) [ -z "${SIGNAL}" ] || usage; SIGNAL="$1" ;;
  esac
  shift
done
[ -n "${SIGNAL}" ] || usage

kebab() { tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g; s/^-+//; s/-+$//'; }

kind=text
case "${SIGNAL}" in
  sentry:*)
    kind=sentry
    ref="${SIGNAL#sentry:}"
    ref="${ref%%\?*}"
    ref="${ref%/}"
    base="sentry-$(printf '%s' "${ref##*/}" | kebab)"
    ;;
  jira:*) kind=jira; base="$(printf '%s' "${SIGNAL#jira:}" | kebab)" ;;
  feedback:*) kind=feedback; base="feedback-$(printf '%s' "${SIGNAL#feedback:}" | kebab | cut -c1-12)" ;;
  recording:*) kind=recording; base="recording-$(printf '%s' "${SIGNAL#recording:}" | kebab)" ;;
  *) base="$(printf '%s' "${SIGNAL}" | head -n 1 | kebab | cut -d- -f1-4)" ;;
esac
base="$(printf '%s' "${base}" | cut -c1-48 | sed -E 's/-+$//')"
[ -n "${base}" ] && [ "${base}" != "sentry" ] && [ "${base}" != "feedback" ] && [ "${base}" != "recording" ] || base="bug-$(date -u +%Y%m%d)"

# Same signal seen before: reuse its directory (first line of the signal, verbatim).
first_line="$(printf '%s' "${SIGNAL}" | head -n 1)"
if [ -d "${BUGS_DIR}" ] && [ -n "${first_line}" ]; then
  for d in "${BUGS_DIR}"/*/; do
    [ -d "${d}" ] || continue
    for f in signal.md assessment.md; do
      if [ -f "${d}${f}" ] && grep -qFe "${first_line}" "${d}${f}"; then
        jq -cn --arg s "$(basename "${d}")" --arg k "${kind}" '{slug: $s, kind: $k, existing: true}'
        exit 0
      fi
    done
  done
fi

slug="${base}"
n=2
while [ -e "${BUGS_DIR}/${slug}" ]; do
  slug="${base}-${n}"
  n=$((n + 1))
done
jq -cn --arg s "${slug}" --arg k "${kind}" '{slug: $s, kind: $k}'

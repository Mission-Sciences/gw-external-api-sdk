#!/usr/bin/env bash
set -Eeuo pipefail
# A0 is a proposal-only boundary, not authorization or publication readiness.
# Exit: 0 DRAFT, 2 invalid/ambiguous arguments, 10 publication unavailable.
# No caller-configurable libraries, repository state, or external tools are loaded.

usage() {
  printf '%s\n' 'usage: publish.sh <kind> <step> [--name <slug>] [--disposition draft|proposal|publish]' >&2
  exit 2
}

[ "$#" -ge 2 ] || usage
kind="$1"
step="$2"
shift 2

case "${kind}:${step}" in
  feat:specify|feat:clarify|feat:plan|feat:checklist|feat:tasks|feat:implement|feat:converge|\
  bug:intake|bug:assess|bug:fix|bug:test|\
  assess:intake|assess:research|assess:define|assess:shape|assess:decide|\
  gov:constitution|roadmap:write|roadmap:brief|roadmap:debrief|roadmap:sync) ;;
  *) usage ;;
esac

disposition=draft
name_seen=false
disposition_seen=false
while [ "$#" -gt 0 ]; do
  case "$1" in
    --name)
      [ "$#" -ge 2 ] && [ "${name_seen}" = false ] || usage
      [[ "$2" =~ ^[a-z0-9][a-z0-9-]*$ ]] || usage
      name_seen=true
      shift 2
      ;;
    --disposition)
      [ "$#" -ge 2 ] && [ "${disposition_seen}" = false ] || usage
      case "$2" in draft|proposal|publish) ;; *) usage ;; esac
      disposition="$2"
      disposition_seen=true
      shift 2
      ;;
    *) usage ;;
  esac
done

if [ "${disposition}" = publish ]; then
  printf '%s\n' 'FAIL publish real publication is unavailable in A0; no effects were performed' >&2
  exit 10
fi

# Deliberately constant output: arguments cannot inject approval/readiness lines.
printf '%s\n' 'DRAFT publish proposal-only; no staging, commit, push, PR, merge or validation was performed'

#!/usr/bin/env bash
# lifecycle-lib.sh - helpers shared by worktree-start.sh and publish.sh. Sourced, never run.
#
#   lc_default_branch     origin's default branch (git ls-remote --symref origin HEAD), else the
#                         local origin/HEAD ref, else main
#   lc_repo_slug          repository slug from the origin remote URL
#   lc_project_root       $PROJECT_ROOT, else the parent of the repository's main checkout
#   lc_kebab              lower-case kebab-case of stdin
#   lc_short_name <text>  the short name core `specify` derives from a feature description:
#                         stop words and words under 3 characters dropped (kept when the word is
#                         an upper-case acronym in the original), first 3 words (4 when exactly 4)
#   lc_in_managed_worktree  true when the current directory is on a non-default branch inside
#                         $PROJECT_ROOT/worktrees/

lc_default_branch() {
  local ref
  ref="$(git ls-remote --symref origin HEAD 2>/dev/null | awk '/^ref:/ { sub("refs/heads/", "", $2); print $2; exit }' || true)"
  if [ -z "${ref}" ]; then
    ref="$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null || true)"
    ref="${ref#origin/}"
  fi
  printf '%s\n' "${ref:-main}"
}

lc_repo_slug() {
  local url slug
  url="$(git remote get-url origin 2>/dev/null || true)"
  [ -n "${url}" ] || return 1
  slug="$(basename "${url}")"
  printf '%s\n' "${slug%.git}"
}

lc_project_root() {
  local common
  if [ -n "${PROJECT_ROOT:-}" ]; then printf '%s\n' "${PROJECT_ROOT}"; return 0; fi
  common="$(git rev-parse --path-format=absolute --git-common-dir)"
  dirname "$(dirname "${common}")"
}

lc_kebab() { tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g; s/^-+//; s/-+$//'; }

lc_short_name() {
  local text="$1" stop word kept=() out="" n=0 max=3
  stop="^(i|a|an|the|to|for|of|in|on|at|by|with|from|is|are|was|were|be|been|being|have|has|had|do|does|did|will|would|should|could|can|may|might|must|shall|this|that|these|those|my|your|our|their|want|need|add|get|set)$"
  for word in $(printf '%s' "${text}" | tr -c '[:alnum:]' ' ' | tr '[:upper:]' '[:lower:]'); do
    if printf '%s\n' "${word}" | grep -qE "${stop}"; then continue; fi
    if [ "${#word}" -ge 3 ] || printf '%s' "${text}" | grep -qw -- "$(printf '%s' "${word}" | tr '[:lower:]' '[:upper:]')"; then
      kept+=("${word}")
    fi
  done
  if [ "${#kept[@]}" -eq 0 ]; then
    printf '%s' "${text}" | lc_kebab | tr '-' '\n' | awk 'NF' | head -3 | paste -sd- -
    return 0
  fi
  [ "${#kept[@]}" -eq 4 ] && max=4
  for word in "${kept[@]}"; do
    [ "${n}" -lt "${max}" ] || break
    out="${out:+${out}-}${word}"
    n=$((n + 1))
  done
  printf '%s\n' "${out}"
}

lc_in_managed_worktree() {
  local top branch default root
  top="$(git rev-parse --show-toplevel 2>/dev/null)" || return 1
  branch="$(git rev-parse --abbrev-ref HEAD 2>/dev/null)" || return 1
  default="$(lc_default_branch)"
  root="$(lc_project_root)"
  [ "${branch}" != "HEAD" ] && [ "${branch}" != "${default}" ] || return 1
  case "$(cd "${top}" && pwd -P)" in
    "$(cd "${root}" 2>/dev/null && pwd -P)/worktrees/"*) return 0 ;;
    *) return 1 ;;
  esac
}

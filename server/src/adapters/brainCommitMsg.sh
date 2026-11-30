#!/usr/bin/env bash
# commit-msg <message-file>
# Checks a commit message against toolkit/rules/commits-and-prs.md and
# exits 1 with one line per problem. Keeps the check light: conventional
# header form (`type(scope): description`), no length-limit or mandatory-body
# rejections, and no LLM agent step.
#
# Code repositories in ~/ncc-1701/projects link this file as
# .git/hooks/commit-msg (`ncc check --fix` makes the link).
set -u
RULE="toolkit/rules/commits-and-prs.md"
if ! [ -f toolkit/rules/commits-and-prs.md ]; then
  RULE="~/ncc-1701/engine/toolkit/rules/commits-and-prs.md"
fi
TYPES="feat fix perf refactor docs test build ci chore revert"

# The message as git will store it: no comment lines, nothing below the
# scissors line `git commit -v` adds, no blank lines at either end.
msg="$(awk '
  /^# -+ >8 -+$/ { exit }
  /^#/ { next }
  { line[++n] = $0; if ($0 ~ /[^[:space:]]/) { if (!first) first = n; last = n } }
  END { for (i = first; i <= last && first; i++) print line[i] }
' "$1")"
[ -n "$msg" ] || exit 0   # git aborts an empty message itself

lines=()
while IFS= read -r l; do lines+=("$l"); done <<< "$msg"
header="${lines[0]}"

# Messages git or the user writes for merges, reverts and fixups skip the check.
case "$header" in
  "Merge "* | 'Revert "'* | "fixup! "* | "squash! "* | "amend! "*) exit 0 ;;
esac

problems=()
fail() { problems+=("$1"); }
has() { case " $1 " in *" $2 "*) return 0 ;; esac; return 1; }

re='^([A-Za-z]+)(\(([^)]*)\))?(!)?: (.*)$'
type="" scope="" desc=""
if [[ "$header" =~ $re ]]; then
  type="${BASH_REMATCH[1]}" scope="${BASH_REMATCH[3]}" desc="${BASH_REMATCH[5]}"
else
  fail "header must be 'type(scope): description', e.g. 'feat(web): split route bundles'"
fi

if [ -n "$type" ]; then
  if [ "$type" != "$(printf '%s' "$type" | tr 'A-Z' 'a-z')" ]; then
    fail "type '$type' must be lowercase"
  elif ! has "$TYPES" "$type"; then
    fail "unknown type '$type'; use one of: $TYPES"
  fi
  if [ -n "$scope" ] && ! [[ "$scope" =~ ^[a-z0-9-]+$ ]]; then
    fail "scope '$scope' must be lowercase kebab-case"
  fi
  if [ -z "${desc// /}" ]; then
    fail "description is empty"
  fi
fi

if [ ${#problems[@]} -gt 0 ]; then
  {
    echo "commit-msg: this message breaks $RULE"
    for p in "${problems[@]}"; do echo "  - $p"; done
    echo "Fix the message and commit again. Never skip this check with --no-verify."
  } >&2
  exit 1
fi
exit 0

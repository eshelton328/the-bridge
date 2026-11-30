#!/usr/bin/env bash
# commit-msg <message-file>
# Checks a commit message against toolkit/rules/commits-and-prs.md and
# exits 1 with one line per problem. Git runs it from the top of the work
# tree once `core.hooksPath` is `toolkit/hooks` (link.sh sets that).
# It checks form only; whether the type is right and the body says why is
# left to review. COMMIT_MSG_ANY_SCOPE=1 skips the brain's scope lists, so
# the tests can run the rule's code-repo examples.
#
# Code repositories in ~/ncc-1701/projects link this file as
# .git/hooks/commit-msg (`ncc check --fix` makes the link). The hook finds
# the brain by its toolkit/ folder at the top of the work tree; anywhere
# else it uses the code-repo rules: any lowercase kebab-case scope.
set -u
RULE="toolkit/rules/commits-and-prs.md"
if [ -z "${COMMIT_MSG_ANY_SCOPE:-}" ]; then
  if [ -f toolkit/rules/commits-and-prs.md ] && [ -f toolkit/hooks/commit-msg ]; then
    COMMIT_MSG_ANY_SCOPE=0
  else
    COMMIT_MSG_ANY_SCOPE=1
    RULE="~/ncc-1701/engine/toolkit/rules/commits-and-prs.md (code-repo rules)"
  fi
fi
TYPES="feat fix perf refactor docs test build ci chore revert"
TOOLKIT_SCOPES="skills rules toolkit hooks"
MAX=72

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
n=${#lines[@]}

# Messages git or the user writes for merges and fixups skip the check.
case "$header" in
  "Merge "* | 'Revert "'* | "fixup! "* | "squash! "* | "amend! "*) exit 0 ;;
esac

problems=()
fail() { problems+=("$1"); }
has() { case " $1 " in *" $2 "*) return 0 ;; esac; return 1; }

# --- header -------------------------------------------------------------------
re='^([A-Za-z]+)(\(([^)]*)\))?(!)?: (.*)$'
type="" scope="" bang="" desc=""
if [[ "$header" =~ $re ]]; then
  type="${BASH_REMATCH[1]}" scope="${BASH_REMATCH[3]}" bang="${BASH_REMATCH[4]}" desc="${BASH_REMATCH[5]}"
else
  fail "header must be 'type(scope): description', e.g. 'docs(notes): add research on conventional commits'"
fi

if [ -n "$type" ]; then
  if [ "$type" != "$(printf '%s' "$type" | tr 'A-Z' 'a-z')" ]; then
    fail "type '$type' must be lowercase"
  elif ! has "$TYPES" "$type"; then
    fail "unknown type '$type'; use one of: $TYPES"
  fi

  if [ "${COMMIT_MSG_ANY_SCOPE:-0}" != 1 ]; then
    folders="$(git ls-files 2>/dev/null | awk -F/ 'NF > 1 && $1 !~ /^\./ { print $1 }' | sort -u | tr '\n' ' ')"
    case "$type" in
      docs)
        [ -z "$scope" ] || has "$folders" "$scope" ||
          fail "docs scope '$scope' is not a top-level folder; use one of: $folders(or no scope for root files)" ;;
      feat | fix | perf | refactor | test)
        if [ -z "$scope" ]; then
          fail "$type needs a scope: one of $TOOLKIT_SCOPES; name the skill or rule in the description"
        elif ! has "$TOOLKIT_SCOPES" "$scope"; then
          fail "$type scope '$scope' must be one of: $TOOLKIT_SCOPES; name the skill or rule in the description, e.g. 'fix(skills): stop agents-md from naming example files'"
        fi ;;
    esac
  elif [ -n "$scope" ] && ! [[ "$scope" =~ ^[a-z0-9-]+$ ]]; then
    fail "scope '$scope' must be lowercase kebab-case"
  fi

  if [ "$type" != revert ]; then
    [ ${#header} -le $MAX ] || fail "header is ${#header} characters; keep it to $MAX"
    first="${desc%% *}"
    if [ -z "$desc" ]; then
      fail "description is empty"
    else
      case "$desc" in [[:upper:]]*) fail "start the description with a lowercase verb: '${desc}'" ;; esac
      case "$desc" in *.) fail "drop the period at the end of the description" ;; esac
      case "$type:$first" in
        fix:fix | fix:fixes | fix:fixed | fix:fixing | feat:feat | feat:feature | docs:docs | test:test | test:tests | chore:chore | refactor:refactor | perf:perf)
          fail "the description repeats the type; say what now works instead (pattern 1)" ;;
      esac
      if printf '%s\n' "$desc" | grep -Eqi '^(update|updates|updated|change|changes|changed|tweak|tweaks|misc|wip|cleanup|stuff)( (the )?(file|files|note|notes|doc|docs|stuff|things|code))?$'; then
        fail "'$desc' names nothing; say which note, skill or behaviour changed (pattern 2)"
      fi
    fi
  elif [ -z "$desc" ]; then
    fail "revert needs the original header after 'revert: '"
  fi
fi

# --- body and footers -----------------------------------------------------------
[ "$n" -lt 2 ] || [ -z "${lines[1]//[[:space:]]/}" ] || fail "leave a blank line between the header and the body"

# Footers are the last paragraph, when every line in it is a footer.
is_footer() { [[ "$1" =~ ^(BREAKING[\ -]CHANGE|[A-Za-z][A-Za-z-]*):\ |^[A-Za-z][A-Za-z-]*\ \# ]]; }
start=$n
for ((i = n - 1; i >= 1; i--)); do
  [ -n "${lines[$i]//[[:space:]]/}" ] || break
  start=$i
done
footer_from=$n
if [ "$start" -gt 1 ] && [ "$start" -lt "$n" ]; then
  footer_from=$start
  for ((i = start; i < n; i++)); do is_footer "${lines[$i]}" || { footer_from=$n; break; }; done
fi

body_lines=0 breaking_footer=""
for ((i = 1; i < n; i++)); do
  l="${lines[$i]}"
  if [ "$i" -ge "$footer_from" ]; then
    [[ "$l" =~ ^BREAKING[\ -]CHANGE:\  ]] && breaking_footer=1
  elif [ -n "${l//[[:space:]]/}" ]; then
    body_lines=$((body_lines + 1))
    is_footer "$l" && fail "line $((i + 1)) starts like a footer ('${l%%:*}:'); reword it, or put footers last after a blank line"
  fi
  if [ ${#l} -gt $MAX ] && [[ "$l" == *" "* ]] && [[ "$l" != *"://"* ]]; then
    fail "line $((i + 1)) is ${#l} characters; wrap the body at $MAX"
  fi
  if printf '%s\n' "$l" | grep -qi '^breaking[ -]change:' && ! [[ "$l" =~ ^BREAKING[\ -]CHANGE: ]]; then
    fail "write 'BREAKING CHANGE:' in capitals (pattern 5)"
  fi
done

if [ -n "$type" ] && { has "feat fix perf revert" "$type" || [ -n "$bang" ]; } && [ "$body_lines" -eq 0 ]; then
  fail "a ${type}${bang} commit needs a body: the problem, why this change fixes it, and any alternative rejected"
fi
[ -z "$bang" ] || [ -n "$breaking_footer" ] ||
  fail "'!' needs a 'BREAKING CHANGE: <what breaks and how to migrate>' footer (pattern 5)"
[ -n "$bang" ] || [ -z "$breaking_footer" ] || [ -z "$type" ] ||
  fail "a BREAKING CHANGE footer needs '!' before the colon too: '${type}${scope:+($scope)}!:' (pattern 5)"

if [ ${#problems[@]} -gt 0 ]; then
  {
    echo "commit-msg: this message breaks $RULE"
    for p in "${problems[@]}"; do echo "  - $p"; done
    echo "Fix the message and commit again. Never skip this check with --no-verify."
  } >&2
  exit 1
fi

# In the brain only, a feat, fix, perf, revert or breaking commit also goes
# to the commit-checker agent (toolkit/hooks/commit-check). Its own run of
# this hook sets COMMIT_CHECK_ACTIVE, so the step does not start again.
if [ "$COMMIT_MSG_ANY_SCOPE" = 0 ] && [ -z "${COMMIT_CHECK_ACTIVE:-}" ] && [ -n "$type" ] &&
  { has "feat fix perf revert" "$type" || [ -n "$bang" ]; }; then
  toolkit/hooks/commit-check "$1" || exit 1
fi
exit 0

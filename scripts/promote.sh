#!/usr/bin/env bash
# Create Travelbase/app-<id> from projects/<id>, with that folder's history.
# Run from a clone of Travelbase/lab on main. Needs gh, signed in as an org admin.
set -euo pipefail
id="${1:?usage: scripts/promote.sh <project-id>}"
[[ "$id" =~ ^[a-z][a-z0-9-]{2,29}$ ]] || { echo "not a project id: $id" >&2; exit 1; }
[ -d "projects/$id" ] || { echo "projects/$id does not exist" >&2; exit 1; }

branch="promote-$id"
git subtree split --prefix "projects/$id" -b "$branch"
gh repo create "Travelbase/app-$id" --private --description "Promoted from the Travelbase Lab"
git push "https://github.com/Travelbase/app-$id.git" "$branch:main"
git branch -D "$branch"
echo "Done: https://github.com/Travelbase/app-$id. Next: docs/promote.md steps 2-4."

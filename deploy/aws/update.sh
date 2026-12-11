#!/bin/bash
# Runs every minute (prostim-update.timer): when the branch «production» on GitHub has a new commit, checks it
# out and deploys it with deploy.sh. GitHub Actions (.github/workflows/test.yml) moves a commit of main to
# «production» only after the tests pass, so a commit with failing tests never reaches the server (a push straight
# to «production» skips the tests: for an urgent fix only). If the new commit does not come up, puts the last good
# one back and skips the bad one until the next push. The braces make bash read the whole script before the checkout replaces this file.
{
set -euo pipefail
state=/var/lib/prostim-deploy
mkdir -p "$state"
cd /opt/prostim
as_app() { runuser -u prostim -- "$@"; }
branch="${DEPLOY_BRANCH:-production}"
# Read-only and once a minute: run as root so the idle check does not log a runuser session each time.
target=$(git -c safe.directory=/opt/prostim ls-remote --quiet origin "refs/heads/$branch" | cut -f1)
[ -n "$target" ] || { echo "update: no branch $branch on GitHub yet: no commit of main has passed the tests" >&2; exit 1; }
deployed=$(cat "$state/deployed" 2>/dev/null || true)
[ "$target" = "$deployed" ] && exit 0
[ "$target" = "$(cat "$state/failed" 2>/dev/null || true)" ] && exit 0
echo "update: deploying ${target:0:7} (was ${deployed:0:7})"
as_app git fetch --quiet origin "$branch"
as_app git checkout --quiet --force "$target"
if bash deploy/aws/deploy.sh "$target"; then
  echo "$target" > "$state/deployed"
  rm -f "$state/failed"
  exit 0
fi
echo "$target" > "$state/failed"
echo "update: ${target:0:7} failed" >&2
if [ -n "$deployed" ]; then
  echo "update: rolling back to ${deployed:0:7}" >&2
  as_app git checkout --quiet --force "$deployed"
  bash deploy/aws/deploy.sh "$deployed" || true
fi
exit 1
}

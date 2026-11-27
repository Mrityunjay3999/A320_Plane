#!/usr/bin/env bash
# Manual deploy: build the web app and publish it to the gh-pages branch.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build:wasm && npm run build:data && npm --workspace @a320pt/web run build
tmp=$(mktemp -d)
git worktree add -f -B gh-pages "$tmp" origin/gh-pages 2>/dev/null || git worktree add --orphan -B gh-pages "$tmp"
(cd "$tmp" && git rm -rqf . 2>/dev/null || true)
cp -r apps/web/dist/. "$tmp"/ && touch "$tmp/.nojekyll"
(cd "$tmp" && git add -A && git commit -qm "Deploy $(git -C .. rev-parse --short HEAD)" && git push -f origin gh-pages)
git worktree remove --force "$tmp"

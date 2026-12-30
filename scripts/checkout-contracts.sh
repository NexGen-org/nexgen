#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
for name in specification a2ui; do
  repo=$(node -p "require('./config/contract-pins.json').$name.repository")
  commit=$(node -p "require('./config/contract-pins.json').$name.commit")
  dir=".contracts/$name"
  if [ ! -d "$dir/.git" ]; then
    mkdir -p "$dir"
    git -C "$dir" init --quiet
    git -C "$dir" remote add origin "https://github.com/$repo.git"
  fi
  test "$(git -C "$dir" remote get-url origin)" = "https://github.com/$repo.git"
  git -C "$dir" fetch --depth=1 origin "$commit"
  git -C "$dir" checkout --detach "$commit"
  test "$(git -C "$dir" rev-parse HEAD)" = "$commit"
done
node scripts/check-contract-pins.mjs

#!/usr/bin/env bash
# Publishes the bulk export as a GitHub release (docs/export.md, "Releasing"). The lead runs it on
# a clean checkout of main, after `npm run verify` and after the commit is pushed:
#
#   bash scripts/export/release.sh            # today's date (UTC)
#   bash scripts/export/release.sh 2027-01-15 # a stated date
#
# It builds the export at HEAD (`npm run export -- --date <date>`), then creates the release
# `data-<date>` on isaacmyos/money-ledger at that commit, with both zips, both manifests and the
# datasheet as assets, and the newest section of scripts/export/CHANGES.md as its notes. It
# refuses when the tree has uncommitted changes, when HEAD isn't on origin, when the tag exists,
# or when a zip is 2 GB or more (GitHub's limit for a release asset).
set -euo pipefail

REPO="isaacmyos/money-ledger"
date="${1:-$(date -u +%F)}"
[[ "$date" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo "Date must be YYYY-MM-DD, got $date" >&2; exit 1; }
tag="data-$date"
cd "$(git rev-parse --show-toplevel)"

if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  echo "The tree has uncommitted changes: release from a clean checkout." >&2
  exit 1
fi
commit="$(git rev-parse HEAD)"
git fetch --quiet origin
if ! git branch -r --contains "$commit" | grep -q 'origin/'; then
  echo "HEAD ($commit) isn't on origin yet: push it first, so the release points at a public commit." >&2
  exit 1
fi
if gh release view "$tag" --repo "$REPO" >/dev/null 2>&1; then
  echo "Release $tag exists already: pass another date, or delete it on GitHub first." >&2
  exit 1
fi

out="$(mktemp -d "${TMPDIR:-/tmp}/etd-release-XXXXXX")"
trap 'rm -rf "$out"' EXIT
flock /tmp/ml-heavy.lock npm run -s export -- --out "$out" --date "$date"

name="etd-$date-${commit:0:7}"
full="$out/$name.zip"
safe="$out/$name-commercial-safe.zip"
limit=$((2 * 1024 * 1024 * 1024))
for zip in "$full" "$safe"; do
  bytes="$(stat -c %s "$zip")"
  if ((bytes >= limit)); then
    echo "$zip is $bytes bytes, over GitHub's 2 GB limit for a release asset." >&2
    exit 1
  fi
done

# Assets get names of their own, since every bundle has a README.md and a manifest.json.
cp "$out/$name/README.md" "$out/$name-datasheet.md"
cp "$out/$name/manifest.json" "$out/$name-manifest.json"
cp "$out/$name-commercial-safe/manifest.json" "$out/$name-commercial-safe-manifest.json"

# The notes: the newest section of CHANGES.md, then what the release holds.
notes="$out/notes.md"
awk '/^## /{n++} n==1' scripts/export/CHANGES.md > "$notes"
{
  echo
  echo "Built from $commit by \`npm run export\`. Read the datasheet ($name-datasheet.md) before use: it lists the tables, the licenses and the misuse rules."
  echo
  echo "- \`$name.zip\`: the full bundle ($(du -h "$full" | cut -f1))."
  echo "- \`$name-commercial-safe.zip\`: without the rows under NonCommercial or NoDerivatives licenses ($(du -h "$safe" | cut -f1))."
  echo "- The compilation is CC BY 4.0; each row carries its source's license (\`license\`)."
} >> "$notes"

gh release create "$tag" --repo "$REPO" --target "$commit" \
  --title "Bulk data, $date" --notes-file "$notes" \
  "$full" "$safe" "$out/$name-datasheet.md" "$out/$name-manifest.json" \
  "$out/$name-commercial-safe-manifest.json"
echo "Released $tag: https://github.com/$REPO/releases/tag/$tag"

#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || "$1" != /* || ! -d "$1" ]]; then
  echo 'Usage: ./install.sh "/absolute/path/to/a/local/BB/project"' >&2
  exit 2
fi

project="$(cd -- "$1" && pwd -P)"
cd -- "$(dirname -- "$0")"
command -v bb >/dev/null || { echo 'Install BB and make its bb command available on PATH.' >&2; exit 1; }
command -v npm >/dev/null || { echo 'Install Node.js 22.12 or newer with npm.' >&2; exit 1; }
node -e 'const [major,minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1)' || { echo 'Node.js 22.12 or newer is required.' >&2; exit 1; }
npm ci --include=dev
npm run build
bb plugin install "path:$(pwd -P)" --yes
bb spec-driven-planning setup --connect "$project"

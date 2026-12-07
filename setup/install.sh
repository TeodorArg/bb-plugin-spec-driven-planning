#!/usr/bin/env bash
set -euo pipefail

die() { echo "$*" >&2; exit 1; }
[[ $# -ge 1 && "$1" = /* && -d "$1" ]] || die 'Pass an absolute project path followed by any subproject names.'
resources="$(cd "$(dirname "$0")" && pwd -P)"
root="$(cd "$1" && pwd -P)"
shift
runtime="$root/.local-runtime/backlog-kanban"
for entry in .local-runtime .local-runtime/backlog-kanban backlog backlog/config.yml openspec openspec/changes openspec/specs; do
  [[ ! -L "$root/$entry" ]] || die "Refusing the symbolic link: $entry"
done
[[ ! -e "$root/.local-runtime" || -d "$root/.local-runtime" ]] || die 'Existing .local-runtime path is not a directory.'
[[ ! -e "$root/backlog" || -d "$root/backlog" ]] || die 'Existing backlog path is not a directory.'
if [[ -d "$root/backlog" && ! -f "$root/backlog/config.yml" && -n "$(ls -A "$root/backlog")" ]]; then
  die 'Existing backlog/ lacks config.yml. Restore its configuration before continuing.'
fi
if [[ ! -f "$root/backlog/config.yml" ]]; then
  for alternate in .backlog backlog.config.yml backlog.config.yaml; do
    [[ ! -e "$root/$alternate" && ! -L "$root/$alternate" ]] || die "Existing $alternate uses another board layout. Configure that board first."
  done
fi
[[ ! -e "$root/openspec" || -d "$root/openspec" ]] || die 'Existing openspec path is not a directory.'
for directory in changes specs; do
  entry="$root/openspec/$directory"
  [[ ! -e "$entry" || -d "$entry" ]] || die "Existing openspec/$directory is not a directory."
done
if [[ -e "$runtime" ]]; then
  [[ -x "$runtime/bin/backlog" && -f "$runtime/bin/backlog" && -x "$runtime/bin/openspec" && -f "$runtime/bin/openspec" && -f "$runtime/openspec/node_modules/@fission-ai/openspec/bin/openspec.js" ]] || die 'An incomplete tool installation already exists in .local-runtime/backlog-kanban. Move it aside before retrying.'
  if [[ -f "$root/backlog/config.yml" && -d "$root/openspec/changes" && -d "$root/openspec/specs" && ( -z "${BB_KANBAN_MANAGED_CLI:-}" || -x "$BB_KANBAN_MANAGED_CLI" ) ]]; then
    echo 'Backlog.md and OpenSpec are already set up.'
    exit 0
  fi
fi

# Build outside the project so its package-manager settings, hooks and scripts
# never participate in installation. Publish each completed directory by rename.
work="$(mktemp -d "${TMPDIR:-/tmp}/backlog-kanban.XXXXXXXX")"
publish_stage=''
cleanup() {
  rm -rf -- "$work"
  if [[ -n "$publish_stage" ]]; then rm -rf -- "$publish_stage"; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
cd "$work"
node -e 'const [a,b]=process.versions.node.split(".").map(Number); if(a<22 || a===22 && b<12) process.exit(1)' || die 'Node.js 22.12 or newer is required.'
for tool in curl tar patch shasum; do command -v "$tool" >/dev/null || die "$tool is required."; done
unset BACKLOG_CWD NODE_OPTIONS NODE_PATH GIT_DIR GIT_WORK_TREE
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null HUSKY=0 CI=1 OPENSPEC_TELEMETRY=0
export XDG_CONFIG_HOME="$work/config" XDG_CACHE_HOME="$work/cache" XDG_DATA_HOME="$work/data" XDG_STATE_HOME="$work/state"
export BUN_INSTALL_CACHE_DIR="$work/bun-cache" BUN_RUNTIME_TRANSPILER_CACHE_PATH="$work/bun-compiler"
export npm_config_userconfig=/dev/null npm_config_globalconfig=/dev/null
mkdir -p pnpm source output/bin output/openspec seed
download() { curl --fail --silent --show-error --location --retry 2 "$1" --output "$2"; }
download https://registry.npmjs.org/pnpm/-/pnpm-10.34.9.tgz pnpm.tgz
node -e 'const f=require("node:fs"),c=require("node:crypto"); if(c.createHash("sha512").update(f.readFileSync("pnpm.tgz")).digest("base64")!=="9JtajqD97bRLs8DB1ldQkqU8KVDZW3rRXfEfF5dId6LeOgHAfpNOmyjOcW5RwJqUlixzBtCb4uHksYqMh2L9Mg==") throw Error("pnpm integrity mismatch")'
tar -xzf pnpm.tgz -C pnpm --strip-components=1
pnpm() { node "$work/pnpm/bin/pnpm.cjs" --config.store-dir="$work/store" "$@"; }
cp -R "$resources/backlog/compiler" compiler
pnpm --dir compiler install --frozen-lockfile
bun="$work/compiler/node_modules/.bin/bun"
export PATH="$work/compiler/node_modules/.bin:$work/pnpm/bin:$PATH"
download https://codeload.github.com/MrLesk/Backlog.md/tar.gz/refs/tags/v1.51.0 backlog.tgz
printf '%s  backlog.tgz\n' aed59fa7f5f8309ab244a30bad1d954330e6ff049f2acdfa1498dc52a18fd914 | shasum -a 256 -c -
tar -xzf backlog.tgz -C source --strip-components=1
while IFS= read -r change; do
  patch --batch -E -d source -p1 < "$resources/backlog/patches/$change"
done < "$resources/backlog/series"
patch --batch -E -d source -p1 < "$resources/backlog/bb-write.patch"
cp "$resources/backlog/pnpm-lock.yaml" source/
pnpm --dir source install --frozen-lockfile --ignore-scripts
(
  cd source
  node -e 'const fs=require("node:fs"),p="tsconfig.json";fs.writeFileSync(p,fs.readFileSync(p,"utf8").replace("\"exclude\": []", "\"exclude\": [\"src/test\"]"))'
  "$bun" run node_modules/typescript/bin/tsc --noEmit
  BACKLOG_BUILD_VERSION=1.51.0+completed.watch "$bun" run build
)
cp source/dist/backlog source/LICENSE output/bin/
cp "$resources/openspec/"{package.json,pnpm-lock.yaml} output/openspec/
pnpm --dir output/openspec install --frozen-lockfile --ignore-scripts
cat > output/bin/openspec <<'SH'
#!/bin/sh
set -eu
runtime=$(cd "$(dirname "$0")/.." && pwd -P)
export OPENSPEC_TELEMETRY=0 XDG_CONFIG_HOME="$runtime/config" XDG_DATA_HOME="$runtime/data"
exec node "$runtime/openspec/node_modules/@fission-ai/openspec/bin/openspec.js" "$@"
SH
chmod +x output/bin/openspec
printf '*\n' > output/.gitignore
[[ "$(output/bin/backlog --version)" == 1.51.0+completed.watch && "$(output/bin/openspec --version)" == 2.0.0 ]] || die 'Installed tool version does not match.'
if [[ ! -f "$root/backlog/config.yml" ]]; then
  (cd seed && "$work/output/bin/backlog" init --defaults --no-git --integration-mode none --auto-open-browser false --backlog-dir backlog --config-location folder -- "$(basename "$root")")
  # Set the board's columns and pass subproject names to YAML as literal values.
  node - "$@" <<'NODE'
const fs = require('node:fs');
const file = 'seed/backlog/config.yml';
const config = fs.readFileSync(file, 'utf8');
const statusLine = /^statuses: \[.*\]$/m;
if (!statusLine.test(config)) throw new Error('Unexpected Backlog configuration');
const statuses = ['Backlog', 'To Do', 'In Progress', 'Blocked', 'Done'];
let result = config.replace(statusLine, 'statuses: ' + JSON.stringify(statuses));
const projects = [...new Set(process.argv.slice(2))];
if (projects.length) result = result.trimEnd() + '\nprojects: ' + JSON.stringify(projects) + '\n';
fs.writeFileSync(file, result);
NODE
fi
if [[ ! -d "$root/openspec/changes" || ! -d "$root/openspec/specs" ]]; then
  (cd seed && "$work/output/bin/openspec" init . --tools none --no-animation)
fi

# Copy to the destination filesystem first. rename refuses to replace populated
# directories, and the explicit lstat check preserves pre-existing empty ones.
publish() {
  local source="$1" destination="$2"
  publish_stage="$(mktemp -d "$(dirname "$destination")/.backlog-kanban-publish.XXXXXXXX")"
  cp -RP "$source" "$publish_stage/artifact"
  node -e 'const fs=require("node:fs"),[src,dest]=process.argv.slice(1);if(fs.lstatSync(dest,{throwIfNoEntry:false}))throw Error("Path was created concurrently: "+dest);fs.renameSync(src,dest)' "$publish_stage/artifact" "$destination"
  rmdir "$publish_stage"
  publish_stage=''
}
[[ ! -L "$root/.local-runtime" ]] || die 'Runtime parent is a symbolic link.'
mkdir -p "$root/.local-runtime"
if [[ ! -e "$runtime" ]]; then publish output "$runtime"; fi
for kind in backlog openspec; do
  [[ -d "seed/$kind" ]] || continue
  if [[ ! -e "$root/$kind" ]]; then
    publish "seed/$kind" "$root/$kind"
    continue
  fi
  # An empty Backlog directory or a partial OpenSpec layout can be completed
  # without touching existing files or following links inside the project.
  [[ -d "$root/$kind" && ! -L "$root/$kind" ]] || die "Invalid project directory: $kind"
  for item in "seed/$kind"/*; do
    destination="$root/$kind/${item##*/}"
    if [[ ! -e "$destination" && ! -L "$destination" ]]; then publish "$item" "$destination"; fi
  done
done
if [[ -n "${BB_KANBAN_MANAGED_CLI:-}" && ! -x "$BB_KANBAN_MANAGED_CLI" ]]; then
  # Only copied from our freshly built output, never from the checkout.
  mkdir -p "$(dirname "$BB_KANBAN_MANAGED_CLI")"
  managed_stage="$(mktemp "$BB_KANBAN_MANAGED_CLI.XXXXXXXX")"
  cp output/bin/backlog "$managed_stage"
  chmod 700 "$managed_stage"
  mv -f "$managed_stage" "$BB_KANBAN_MANAGED_CLI"
fi
echo 'Backlog.md and OpenSpec are ready in .local-runtime/backlog-kanban/bin/.'

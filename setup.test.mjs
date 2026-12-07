import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const installer = fileURLToPath(new URL('./setup/install.sh', import.meta.url));
function checkout(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'kanban setup-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
function setup(root, ...projects) {
  return spawnSync('bash', [installer, root, ...projects], { encoding: 'utf8', timeout: 5_000 });
}

test('a configured project is preserved without executing any checkout code', t => {
  const root = checkout(t);
  const runtime = path.join(root, '.local-runtime/backlog-kanban');
  const entry = path.join(runtime, 'openspec/node_modules/@fission-ai/openspec/bin');
  for (const dir of ['backlog', 'openspec/changes', 'openspec/specs']) {
    mkdirSync(path.join(root, dir), { recursive: true });
  }
  mkdirSync(path.join(runtime, 'bin'), { recursive: true });
  mkdirSync(entry, { recursive: true });
  const contents = 'project_name: Existing project\n';
  writeFileSync(path.join(root, 'backlog/config.yml'), contents);
  writeFileSync(path.join(entry, 'openspec.js'), 'throw Error("unexpected invocation")');
  for (const cli of ['backlog', 'openspec']) {
    writeFileSync(path.join(runtime, 'bin', cli), '#!/bin/sh\nexit 42\n', { mode: 0o755 });
  }

  const result = setup(root, 'Unexpected change to existing config');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(path.join(root, 'backlog/config.yml'), 'utf8'), contents);
});

test('setup preserves partial project data and rejects redirected paths before downloads', t => {
  const root = checkout(t);
  mkdirSync(path.join(root, 'backlog'));
  writeFileSync(path.join(root, 'backlog/notes.md'), 'Existing content');
  assert.match(setup(root).stderr, /lacks config.yml/);
  assert.equal(readFileSync(path.join(root, 'backlog/notes.md'), 'utf8'), 'Existing content');

  const redirected = checkout(t);
  symlinkSync(path.join(root, 'backlog'), path.join(redirected, 'backlog'));
  assert.match(setup(redirected).stderr, /symbolic link/);
  assert.equal(existsSync(path.join(redirected, '.local-runtime')), false);
});

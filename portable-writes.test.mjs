import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { managedCli, portableCreate, portableUpdate, portableWriteAccess, registerPortableBoard } from './portable-writes.ts';

async function checkout(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'portable-board-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const root = path.join(folder, 'project'), state = path.join(folder, 'bb-data');
  await mkdir(path.join(root, 'backlog'), { recursive: true });
  await mkdir(state);
  await writeFile(path.join(root, 'backlog/config.yml'), 'filesystem_only: true\n');
  return { root, state };
}

test('local board data and registration alone cannot grant write access', async t => {
  const { root, state } = await checkout(t);
  await mkdir(path.join(root, '.local-runtime/backlog-kanban/bin'), { recursive: true });
  await writeFile(path.join(root, '.local-runtime/backlog-kanban/bin/backlog'), 'exit 1', { mode: 0o755 });
  assert.equal(portableWriteAccess(root, state), false);
  await registerPortableBoard(root, state);
  assert.equal(portableWriteAccess(root, state), false);
  await writeFile(managedCli(state), '', { mode: 0o700 });
  assert.equal(portableWriteAccess(root, state), true);
  await writeFile(path.join(root, 'backlog/config.yml'), 'filesystem_only: false\n');
  assert.equal(portableWriteAccess(root, state), false);
});

test('writes reject switched boards, symlinked data, and inactive tasks before invoking the CLI', async t => {
  const { root, state } = await checkout(t);
  await registerPortableBoard(root, state);
  await writeFile(managedCli(state), 'must not run', { mode: 0o700 });
  const create = { expectedRoot: root, title: 'Read the spec', operationId: 'create' };
  await assert.rejects(portableCreate(root, { ...create, expectedRoot: state }, state), /Set up/);
  await assert.rejects(portableCreate(root, { ...create, expectedRoot: state }, state, true), /Перед редактированием/);
  const redirected = path.join(root, 'backlog/tasks');
  await symlink(state, redirected);
  await assert.rejects(portableCreate(root, create, state), /unlinked/);
  await rm(redirected);
  await mkdir(path.join(root, 'backlog/archive/tasks'), { recursive: true });
  await writeFile(path.join(root, 'backlog/archive/tasks/task-1.md'), '---\nid: TASK-1\ntitle: Archived\nstatus: Done\n---\n');
  await assert.rejects(portableUpdate(root, {
    expectedRoot: root, operationId: 'edit', id: 'TASK-1', revision: '0'.repeat(64),
    edits: [{ kind: 'field', key: 'title', before: 'Archived', value: 'Changed' }]
  }, state), /active, readable/);
});

test('a portable edit preserves project-specific task metadata', async t => {
  const {root, state} = await checkout(t);
  await registerPortableBoard(root, state);
  await writeFile(managedCli(state), 'must not run', {mode: 0o700});
  await mkdir(path.join(root, 'backlog/tasks'));
  const file = path.join(root, 'backlog/tasks/task-1.md');
  const raw = '---\nid: TASK-1\ntitle: Example\nstatus: To Do\ncustom_field: external ref\n---\n';
  await writeFile(file, raw);
  await assert.rejects(portableUpdate(root, {
    expectedRoot: root, operationId: 'edit', id: 'TASK-1', revision: '0'.repeat(64),
    edits: [{kind: 'field', key: 'title', before: 'Example', value: 'Changed'}],
  }, state), /custom field "custom_field"/);
  assert.equal(await readFile(file, 'utf8'), raw);
});

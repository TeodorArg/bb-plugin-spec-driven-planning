import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { hasAgentGuidance, installAgentGuidance } from './agent-guidance.ts';

test('installs project instructions once and preserves existing instructions', t => {
  const root = mkdtempSync(path.join(tmpdir(), 'kanban-guidance-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'AGENTS.md');
  assert.equal(hasAgentGuidance(root), false);
  assert.equal(installAgentGuidance(root), 'created');
  assert.equal(hasAgentGuidance(root), true);

  const existing = '# Team instructions\r\n\r\n## Backlog Kanban\r\nKeep the changelog current.';
  writeFileSync(file, existing);
  assert.equal(installAgentGuidance(root), 'appended');
  const edited = readFileSync(file, 'utf8').replace('**Plan.**', '**Plan carefully.**');
  assert.ok(edited.startsWith(existing + '\r\n\r\n## Spec-Driven Planning\r\n'));
  writeFileSync(file, edited);
  assert.equal(installAgentGuidance(root), 'present');
  assert.equal(readFileSync(file, 'utf8'), edited);
  rmSync(file);

  const other = path.join(root, 'owner.md');
  writeFileSync(other, existing);
  symlinkSync(other, file);
  assert.throws(() => installAgentGuidance(root));
  assert.equal(readFileSync(other, 'utf8'), existing);
});

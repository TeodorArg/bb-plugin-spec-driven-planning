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
  const currentMarker = '<!-- bb-plugin-spec-driven-planning instructions -->';
  assert.ok(readFileSync(file, 'utf8').includes(currentMarker));

  const existing = '# Team instructions\r\n\r\n## Backlog Kanban\r\nKeep the changelog current.';
  writeFileSync(file, existing);
  assert.equal(installAgentGuidance(root), 'appended');
  const installed = readFileSync(file, 'utf8');
  assert.ok(installed.includes(currentMarker));
  assert.match(installed, /bb-ponytail-review/);
  const edited = installed.replace(currentMarker, currentMarker + '\r\n\r\nKeep the owner approval on the card.');
  assert.ok(edited.startsWith(existing + '\r\n\r\n## Spec-Driven Planning\r\n'));
  writeFileSync(file, edited);
  assert.equal(installAgentGuidance(root), 'present');
  assert.equal(readFileSync(file, 'utf8'), edited);
  const previous = edited.replace(currentMarker, '<!-- bb-plugin-previous-id instructions -->');
  writeFileSync(file, previous);
  assert.equal(hasAgentGuidance(root), true);
  assert.equal(installAgentGuidance(root), 'present');
  assert.equal(readFileSync(file, 'utf8'), previous);
  const unrelated = '# Team instructions\n\n## Spec-Driven Planning\n\nFollow the team playbook.\n';
  writeFileSync(file, unrelated);
  assert.equal(hasAgentGuidance(root), false);
  assert.equal(installAgentGuidance(root), 'appended');
  assert.ok(readFileSync(file, 'utf8').startsWith(unrelated));
  rmSync(file);

  const other = path.join(root, 'owner.md');
  writeFileSync(other, existing);
  symlinkSync(other, file);
  assert.throws(() => installAgentGuidance(root));
  assert.equal(readFileSync(other, 'utf8'), existing);
});

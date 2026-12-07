import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readPortableBoard } from './portable-board.ts';

test('reads local board columns, criteria, records and OpenSpec archives', t => {
  const root = mkdtempSync(path.join(tmpdir(), 'kanban-read-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function write(relative, content) {
    const file = path.join(root, relative);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  write('backlog/config.yml', 'project_name: Demo\nstatuses: [Queued, Review]\nlabels: [docs]\n');
  write('backlog/tasks/issue-1.md', '---\nid: ISSUE-1\ntitle: Edit guide\nstatus: Review\nlabels: [docs]\n---\n## Acceptance Criteria\n- [x] Draft\n- [ ] Review\n```md\n- [ ] Example\n```\n');
  write('backlog/archive/tasks/issue-2.md', '---\nid: ISSUE-2\ntitle: First draft\nstatus: Finished\n---\n');
  write('backlog/docs/doc-1.md', '---\ntitle: Guide\n---\n# Intro\n');
  write('backlog/archive/milestones/m-1.md', '# First milestone\n');
  write('openspec/changes/archive/sample/tasks.md', '# Steps');
  const board = readPortableBoard(root);
  assert.deepEqual(board.statuses, ['Queued', 'Review', 'Finished']);
  const task = board.tasks.find(t => t.publicId === 'ISSUE-1');
  assert.deepEqual(task.progress, { done: 1, total: 2 });
  assert.equal(task.module, 'Demo');
  assert.deepEqual(task.fields.labels, ['docs']);
  assert.equal(board.tasks.find(t => t.id === 'ISSUE-2').storage, 'archived');
  assert.deepEqual(board.records.map(r => r.title).sort(), ['First milestone', 'Guide']);
  assert.deepEqual(board.catalog.milestones, []);
  assert.equal(board.specs[0].path, 'openspec/changes/archive/sample/tasks.md');

  const invalid = '---\ntitle: [broken\n---\n# Draft\nKeep these notes.\n';
  write('backlog/milestones/m-2.md', invalid);
  write('backlog/docs/doc-2.md', '---\ntitle: Missing delimiter\n');
  const after = readPortableBoard(root);
  const broken = after.records.find(r => r.id === 'm-2');
  assert.match(broken.errors[0], /^Invalid document YAML\./);
  const localized = readPortableBoard(root, true).records.find(r => r.id === 'm-2');
  assert.match(localized.errors[0], /^Ошибка в YAML документа\./);
  assert.equal(localized.errors[0].slice('Ошибка в YAML документа.'.length),
    broken.errors[0].slice('Invalid document YAML.'.length));
  assert.equal(localized.raw, invalid);
  assert.equal(broken.raw, invalid);
  assert.equal(broken.title, 'Draft');
  assert.match(after.records.find(r => r.id === 'doc-2').errors[0], /---/);
  assert.deepEqual(after.tasks, board.tasks);
  assert.deepEqual(after.specs, board.specs);
  assert.deepEqual(after.catalog.milestones, []);
});

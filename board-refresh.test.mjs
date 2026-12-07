import assert from 'node:assert/strict';
import test from 'node:test';
import { conditionalBoard } from './board-refresh.ts';

test('refresh omits unchanged content and retains changes outside Markdown revisions', () => {
  const initial = {
    root: '/example',
    tasks: [{ id: 'TASK-1', storage: 'active', revision: '1' }],
    specs: [{ path: 'openspec/specs/search/spec.md', raw: 'old' }],
    projects: { Search: { color: 'blue' } },
    threads: [{ id: 'thread', status: 'running' }],
    confirmedAt: 'before',
  };
  const first = conditionalBoard(initial);
  assert.equal(first.board, initial);
  assert.deepEqual(conditionalBoard({ ...initial, confirmedAt: 'after' }, first.revision), {
    revision: first.revision, confirmedAt: 'after', unchanged: true,
  });
  for (const change of [
    { root: '/another' },
    { tasks: [{ ...initial.tasks[0], storage: 'archived' }] },
    { specs: [{ ...initial.specs[0], raw: 'new' }] },
    { projects: { Search: { color: 'green' } } },
    { threads: [{ ...initial.threads[0], status: 'closed' }] },
  ]) {
    const next = { ...initial, ...change };
    assert.equal(conditionalBoard(next, first.revision).board, next);
  }
});

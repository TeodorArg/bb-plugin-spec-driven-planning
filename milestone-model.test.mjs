import assert from 'node:assert/strict';
import test from 'node:test';
import { milestoneIndex, milestoneSourceFiles } from './milestone-model.ts';

const milestone = (name, id, title, body = '', storage = 'active') => ({
  kind:'milestones', path:'backlog/milestones/' + name + '.md', raw:'---\nid: ' + id + '\npublic_id: EXT-3\n---\n' + body, title, storage
});
const task = (id, milestone, status, module = 'workspace', storage = 'active') => ({
  id, fields:{milestone}, status, module, storage
});
test('groups tasks by a unique exact milestone title or id across storage', () => {
  const records = [milestone('one','m-1','Shared'), milestone('two','m-2','Shared','','archived')];
  const tasks = [task('T1','m-1','Review'), task('T2','m-2','Done'), task('T3','Shared','Done'), task('T4','EXT-3','Done'), task('T5','','Done')];
  const {nodes, unresolved} = milestoneIndex(records, tasks);
  assert.deepEqual(nodes.map(n => n.tasks.map(t => t.id)), [['T1'], ['T2']]);
  assert.equal(unresolved, 2);
  assert.equal(milestoneIndex([records[0]], [tasks[2]]).nodes[0].tasks[0], tasks[2]);
});
test('reads the recorded goal and resolves only references to source files on this board', () => {
  const source = {path:'openspec/specs/demo/spec.md'};
  const encoded = {path:'openspec/changes/demo/extra notes.md'};
  const body = '## Goal\n\nShip the guide.\n\n[Requirements](../../openspec/specs/demo/spec.md#why)\n\nSource: openspec/specs/demo/spec.md\n\n[Another project](../../../openspec/specs/demo/spec.md)\n\n[Notes](../../openspec/changes/demo/extra%20notes.md)';
  const record = milestone('one','m-1','Guide',body);
  const {nodes:[node]} = milestoneIndex([record], []);
  assert.equal(node.summary, 'Ship the guide.');
  assert.deepEqual(milestoneSourceFiles(record, [source, encoded]), [source, encoded]);
  const external = milestone('one','m-1','Guide','[Other](../../../openspec/specs/demo/spec.md)');
  assert.deepEqual(milestoneSourceFiles(external, [source]), []);
});
test('uses the full active corpus for milestone completion and keeps task display scoped', () => {
  const records = [
    milestone('one','m-1','Shared'),
    milestone('two','m-2','Completed'),
    milestone('three','m-3','Archived','','archived'),
    milestone('four','m-4','Empty'),
  ];
  const tasks = [
    task('T1','m-1','Done'),
    task('T2','m-1','Shipped','other'),
    task('T3','m-2','Complete'),
    task('T4','m-2','Done','other'),
    task('T5','m-2','To Do','workspace','draft'),
    task('T6','m-3','Done','workspace','completed'),
    task('T7','m-4','Done','workspace','archived'),
    task('T8','m-4','Done','workspace','completed'),
  ];
  const {nodes} = milestoneIndex(records, tasks, ['workspace']);
  assert.deepEqual(nodes.map(({state, done, total}) => [state, done, total]), [
    ['active', 1, 2], ['completed', 2, 2], ['archived', 1, 1], ['active', 0, 0],
  ]);
  assert.deepEqual(nodes[0].tasks.map(({id}) => id), ['T1']);
  assert.deepEqual(nodes[2].tasks.map(({id}) => id), ['T6']);
});

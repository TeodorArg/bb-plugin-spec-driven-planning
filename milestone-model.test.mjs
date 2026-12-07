import assert from 'node:assert/strict';
import test from 'node:test';
import { milestoneIndex } from './milestone-model.ts';

const milestone = (name, id, title, body = '', storage = 'active') => ({
  kind:'milestones', path:'backlog/milestones/' + name + '.md', raw:'---\nid: ' + id + '\npublic_id: EXT-3\n---\n' + body, title, storage
});
const task = (id, milestone, status) => ({id, fields:{milestone}, status});
test('groups tasks by a unique exact milestone title or id across storage', () => {
  const records = [milestone('one','m-1','Shared'), milestone('two','m-2','Shared','','archived')];
  const tasks = [task('T1','m-1','Review'), task('T2','m-2','Done'), task('T3','Shared','Done'), task('T4','EXT-3','Done'), task('T5','','Done')];
  const {nodes, unresolved} = milestoneIndex(records, tasks, []);
  assert.deepEqual(nodes.map(n => n.tasks.map(t => t.id)), [['T1'], ['T2']]);
  assert.equal(unresolved, 2);
  assert.equal(milestoneIndex([records[0]], [tasks[2]], []).nodes[0].tasks[0], tasks[2]);
});
test('reads the recorded goal and resolves only references to source files on this board', () => {
  const source = {path:'openspec/specs/demo/spec.md'};
  const body = '## Goal\n\nShip the guide.\n\n[Requirements](../../openspec/specs/demo/spec.md#why)\n\nSource: openspec/specs/demo/spec.md\n\n[Another project](../../../openspec/specs/demo/spec.md)';
  const {nodes:[node]} = milestoneIndex([milestone('one','m-1','Guide',body)], [], [source]);
  assert.equal(node.summary, 'Ship the guide.');
  assert.deepEqual(node.sources, [source]);
  const external = milestone('one','m-1','Guide','[Other](../../../openspec/specs/demo/spec.md)');
  assert.deepEqual(milestoneIndex([external], [], [source]).nodes[0].sources, []);
});

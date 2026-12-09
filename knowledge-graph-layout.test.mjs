import assert from 'node:assert/strict';
import test from 'node:test';
import { describeKnowledgeLink, graphFit, graphPositions, graphWire } from './knowledge-graph-layout.ts';

test('graph and list can open separate documents of the same material in either direction', () => {
  const change = 'openspec/changes/archive/check-invoices';
  const proposal = `${change}/proposal.md`;
  const tasks = `${change}/tasks.md`;
  const task = 'backlog/tasks/task-1.md';
  const node = { id: change, path: proposal, documents: [{ path: proposal }, { path: tasks }] };
  const links = [proposal, tasks].map(path => describeKnowledgeLink(task, {
    node,
    edge: { from: task, to: change, kind: 'references', targetPath: path, evidence: { path: task } },
  }));
  assert.deepEqual(links.map(link => link.path), [proposal, tasks]);
  assert.deepEqual(links.map(link => link.artifact.path), [proposal, tasks]);
  assert.notEqual(links[0].key, links[1].key);
  assert.equal(describeKnowledgeLink(task, {
    node,
    edge: { from: change, to: task, kind: 'mentions', evidence: { path: tasks } },
  }).path, tasks);
});

test('distinct relations draw distinct arrows and overlapping nodes have no malformed wire', () => {
  const positions = graphPositions(['first', 'second', 'third'], { width: 340, height: 370 });
  const root = { x: 0, y: 0 };
  const first = positions.get('first');
  assert.notDeepEqual(first, positions.get('second'));
  assert.notEqual(graphWire(root, first, -9), graphWire(root, first, 9));
  assert.notEqual(graphWire(root, first, 0), graphWire(first, root, 0));
  assert.equal(graphWire(root, root, 0), undefined);
});

test('reset fit keeps a dense graph and small graph within a narrow viewport', () => {
  const viewport = { width: 340, height: 370 };
  for (const count of [4, 148]) {
    const ids = Array.from({ length: count }, (_, index) => String(index));
    const positions = graphPositions(ids, viewport);
    const fit = graphFit(positions.values(), viewport);
    assert.equal(positions.size, count);
    assert.equal(fit < 1, count === 148);
    for (const { x, y } of positions.values()) {
      assert.ok((Math.abs(x) + 66) * fit <= viewport.width / 2);
      assert.ok((Math.abs(y) + 92) * fit <= viewport.height / 2);
    }
  }
});

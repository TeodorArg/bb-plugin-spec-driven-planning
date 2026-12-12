import assert from 'node:assert/strict';
import test from 'node:test';
import { describeKnowledgeLink, graphFit, graphWire, layoutKnowledgeGraph } from './knowledge-graph-layout.ts';

const nodesFor = ids => ids.map(id => ({ id }));
const edge = (from, to) => ({ from, to });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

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

test('parallel wires retain direction and clear 12px dots', () => {
  const from = { x: 0, y: 0 };
  const to = { x: 44, y: 0 };
  assert.notEqual(graphWire(from, to, -9), graphWire(from, to, 9));
  assert.notEqual(graphWire(from, to, 0), graphWire(to, from, 0));
  for (const offset of [-90, 0, 90]) {
    const [, startX, startY, , , , endX, endY] = graphWire(from, to, offset).split(' ').map(Number);
    assert.ok(distance(from, { x: startX, y: startY }) > 12);
    assert.ok(distance(to, { x: endX, y: endY }) > 12);
  }
  assert.equal(graphWire(from, from, 0), undefined);
  assert.equal(graphWire(from, { x: 23, y: 0 }, 9), undefined);
});

test('layout keeps components together, places hub neighbors close and separates isolates', () => {
  const nodes = nodesFor(['a', 'b', 'hub', 'c', 'd', 'e', 'tail', 'other', 'pair', 'solo', 'isolated']);
  const edges = ['a', 'b', 'c', 'd', 'e'].map(id => edge('hub', id));
  edges.push(edge('e', 'tail'), edge('other', 'pair'));
  const positions = layoutKnowledgeGraph(nodes, edges, 1.8);
  const reordered = [...edges].reverse().map(({ from, to }) => edge(to, from));
  reordered.push(edge('hub', 'hub'), edge('hub', 'missing'), edge('missing', 'a'), edge('hub', 'a'));
  assert.deepEqual([...layoutKnowledgeGraph([...nodes].reverse(), reordered, 1.8)], [...positions]);

  const fromHub = id => distance(positions.get('hub'), positions.get(id));
  const neighborRange = Math.max(...['a', 'b', 'c', 'd', 'e'].map(fromHub));
  assert.ok(neighborRange < fromHub('tail'));
  assert.ok(neighborRange < fromHub('other'));
  assert.ok(distance(positions.get('other'), positions.get('pair')) < fromHub('other'));
  for (const id of ['solo', 'isolated']) {
    for (const [other, point] of positions) {
      if (other !== id) assert.ok(distance(positions.get(id), point) >= 60);
    }
  }
});

test('board-size layout fits wide and narrow viewports with centered, distinct positions', () => {
  const nodes = nodesFor(Array.from({ length: 1336 }, (_, index) => String(index)));
  const edges = nodes.slice(1, 149).map(({ id }) => edge('0', id));
  for (let step = 1; edges.length < 6085; step++) {
    for (let index = 0; index < 1199 && edges.length < 6085; index++) {
      edges.push(edge(String(index + 1), String((index + step) % 1199 + 1)));
    }
  }
  for (const viewport of [{ width: 1440, height: 630 }, { width: 285, height: 560 }]) {
    const { width, height } = viewport;
    const positions = layoutKnowledgeGraph(nodes, edges, width / height);
    const fit = graphFit(positions.values(), viewport);
    assert.equal(positions.size, nodes.length);
    assert.ok(fit > 0 && fit < 1);
    const points = [...positions.values()];
    assert.equal(new Set(points.map(({ x, y }) => `${x},${y}`)).size, nodes.length);
    const xs = points.map(point => point.x);
    const ys = points.map(point => point.y);
    assert.equal(Math.min(...xs) + Math.max(...xs), 0);
    assert.equal(Math.min(...ys) + Math.max(...ys), 0);
    const aspectMatch = (Math.max(...xs) / Math.max(...ys)) / (width / height);
    assert.ok(aspectMatch > 0.75 && aspectMatch < 1.25);
    for (const { x, y } of points) {
      assert.ok((Math.abs(x) + 12) * fit <= width / 2);
      assert.ok((Math.abs(y) + 12) * fit <= height / 2);
    }
  }
});

test('small layouts keep full scale when there is room and fit any positive viewport', () => {
  assert.equal(layoutKnowledgeGraph([], [], 1).size, 0);
  const positions = layoutKnowledgeGraph(nodesFor(['single']), [], 1);
  assert.deepEqual([...positions.values()], [{ x: 0, y: 0 }]);
  assert.equal(graphFit(positions.values(), { width: 340, height: 370 }), 1);
  const fit = graphFit(positions.values(), { width: 8, height: 2 });
  assert.ok(fit > 0 && 12 * fit <= 1);
});

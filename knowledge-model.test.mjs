import assert from 'node:assert/strict';
import test from 'node:test';
import { buildKnowledge, knowledgeLinks, searchKnowledge } from './knowledge-model.ts';

const source = (path, raw) => ({ path, title: path, raw });
const task = (id, publicId, module, fields) => ({
  id, publicId, module, fields, path: `backlog/tasks/${publicId.toLowerCase()}.md`, title: publicId,
  status: 'Done', storage: 'active', body: '', errors: [],
});

test('traces a recorded decision through a task and archived change to its current spec', () => {
  const directory = 'openspec/changes/archive/2026-02-03-check-invoices';
  const proposal = `${directory}/proposal.md`;
  const steps = `${directory}/tasks.md`;
  const delta = `${directory}/specs/invoices/spec.md`;
  const spec = 'openspec/specs/invoices/spec.md';
  const work = task('TASK-7', 'TASK-7', 'Billing', { references: [steps], documentation: [proposal, steps] });
  const decision = {
    kind: 'decisions', path: 'backlog/decisions/decision-2.md', title: 'When to recheck invoices',
    raw: '---\nid: decision-2\ndate: 2026-02-04\nstatus: accepted\n---\nСвязанная задача: TASK-7.',
  };
  const graph = buildKnowledge({ tasks: [work], records: [decision], specs: [
    source(spec, '# Invoice checks'), source(delta, '## ADDED Requirements'),
    source(proposal, '# Rechecking invoices'),
    source(steps, '# Tasks\n<!-- audit: previously discussed manual reconciliation -->\nCheck duplicate payment IDs.'),
  ] });

  const [hit] = searchKnowledge(graph, 'decision-2');
  assert.equal(hit.node.path, decision.path);
  assert.equal(hit.node.date, '2026-02-04');
  assert.equal(hit.node.status, 'accepted');
  const [mentioned] = knowledgeLinks(graph, decision.path);
  assert.equal(mentioned.node.path, work.path);
  assert.deepEqual(mentioned.edge.evidence, { path: decision.path, line: 6 });
  const references = knowledgeLinks(graph, work.path).filter(({ edge }) => edge.kind === 'references');
  assert.deepEqual(references.map(({ edge }) => edge.targetPath), [steps, proposal]);
  const [reference] = references;
  assert.deepEqual(reference.edge.evidence, { path: work.path, field: 'references' });
  assert.equal(reference.node.id, directory);
  assert.equal(reference.node.storage, 'archived');
  assert.equal(reference.node.archiveDate, '2026-02-03');
  assert.equal(reference.node.status, undefined);
  assert.equal(graph.aliases.get(steps), directory);
  assert.ok(knowledgeLinks(graph, steps).some(({ node, edge }) => node.path === spec && edge.evidence.path === delta));
  assert.deepEqual(searchKnowledge(graph, 'duplicate payment IDs')[0].match, { path: steps, line: 3, excerpt: 'Check duplicate payment IDs.' });
  assert.equal(searchKnowledge(graph, 'duplicated payment IDs')[0].match.path, steps);
  assert.deepEqual(searchKnowledge(graph, 'manual reconciliation'), []);
});

test('qualified task IDs resolve on a shared board and ambiguous mentions stay unlinked', () => {
  const billing = task('TASK-4', 'BILL-TASK-4', 'Billing', {});
  const support = task('TASK-4', 'SUP-TASK-4', 'Support', {});
  const guide = 'backlog/docs/doc-2.md';
  const graph = buildKnowledge({
    tasks: [billing, support], specs: [], records: [{
      kind: 'docs', path: guide, title: 'Invoices and support',
      raw: 'Related work: TASK-4 and BILL-TASK-4.\n\n```md\nSUP-TASK-4\n```',
    }],
  });
  assert.deepEqual(knowledgeLinks(graph, guide).map(({ node }) => node.path), [billing.path]);
});

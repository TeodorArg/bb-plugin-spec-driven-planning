import assert from 'node:assert/strict';
import test from 'node:test';
import {createExecutor} from './executor.ts';

test('coalesces concurrent requests and repairs missing task notes on retry after restart', async () => {
  const root = '/tmp/board-fixture', checkout = '/tmp/module-fixture', threads = [];
  let conflict = true, writes = 0, spawns = 0;
  const task = {publicId: 'A-TASK-1', title: 'Task', revision: 'rev', storage: 'active', sections: {'implementation notes': 'Keep'}, history: []};
  const adapter = {
    ROOT: root, MODULES: {A: 'module-fixture'}, findTask: () => task,
    handoff: () => ({checkout, prompt: 'Do task'}),
    updateTask(input) {
      writes++;
      if (conflict) return {conflict: true};
      const before = task.sections['implementation notes'] ?? null;
      assert.equal(input.edits[0].before, before);
      assert.equal(input.edits[0].value, [before,'Executor: @thread:thr_test | ' + checkout].filter(Boolean).join('\n\n'));
      task.history.push({operationId: input.operationId});
      return {ok: true};
    }
  };
  const bb = {pluginId: 'spec-driven-planning', sdk: {
    projects: {list: async () => [{id: 'proj_test', name: 'Renamed', sources: [{path: checkout, hostId: 'host_test'}]}]},
    environments: {list: async () => []},
    threads: {
      list: async ({originPluginId, archived}) => {
        assert.equal(originPluginId, 'spec-driven-planning');
        return archived ? [] : threads.map(({id}) => ({id}));
      },
      experimental_listPluginMetadata: async ({threadIds}) => ({threads: threads.filter(t => threadIds.includes(t.id)).map(t => ({threadId: t.id, metadata: t.metadata}))}),
      spawn: async ({pluginMetadata, prompt}) => {assert.match(prompt, /^Do task\n\nWhen drafting/); assert.match(prompt, /bb-ponytail-review/); spawns++; threads.push({id: 'thr_test', metadata: pluginMetadata}); return {id: 'thr_test'};}
    }
  }};
  const input = {id: task.publicId, module: 'A', actor: 'author', operationId: 'operation'};
  const spawn = createExecutor(bb);
  const pending = spawn(adapter, input);
  assert.equal(spawn(adapter, input), pending);
  assert.throws(() => spawn(adapter, {...input, actor: 'someone else'}), /different executor request/);
  await assert.rejects(pending, /Retry to attach/);
  assert.equal(spawns, 1);
  conflict = false;
  const retry = createExecutor(bb);
  await assert.rejects(retry(adapter, {...input, scope: 'new scope'}), /different executor request/);
  const updateTask = adapter.updateTask;
  adapter.updateTask = () => {throw new Error('Write failed');};
  adapter.handoff = () => {throw new Error('Original checkout is gone');};
  await assert.rejects(retry(adapter, input), /Write failed/);
  adapter.updateTask = updateTask;
  const result = await retry(adapter, input);
  assert.equal(result.thread.id, 'thr_test');
  assert.deepEqual(await retry(adapter, input), {duplicate: true});
  await assert.rejects(retry(adapter, {...input, scope: 'changed after save'}), /different executor request/);
  task.history = [];
  task.sections['implementation notes'] = '';
  await retry(adapter, input);
  task.history = [];
  delete task.sections['implementation notes'];
  await retry(adapter, input);
  assert.equal(writes, 4);
  assert.equal(spawns, 1);
  task.history = [];
  task.storage = 'archived-draft';
  await assert.rejects(retry(adapter, input), /Archived/);
  assert.equal(spawns, 1);
});

import path from 'node:path';
import { planningReview } from './agent-guidance.ts';
import { createHash } from 'node:crypto';
import type { BbPluginApi } from '@get-bb/plugin-sdk';
import { matchBoardProject } from './palette.ts';

type SpawnInput = {
  id: string; module: string; checkout?: string; criteria?: string; scope?: string;
  writer?: string; actor: string; operationId: string;
};

type Task = {
  publicId: string; title: string; revision: string; storage: string;
  sections: Record<string, string>; history: { operationId: string }[];
};

type Deferred<T> = T | Promise<T>;
type Adapter = {
  ROOT: string;
  MODULES: Record<string, string>;
  findTask(id: string): Deferred<Task>;
  handoff(input: SpawnInput): Deferred<{ checkout: string; prompt: string }>;
  updateTask(input: {
    id: string; revision: string; actor: string; source: string; operationId: string;
    edits: { kind: 'section'; key: string; before: string | null; value: string }[];
  }): Deferred<{ conflict?: boolean; duplicate?: boolean }>;
};

export function withPlanningReview<T extends {prompt: string}>(assignment: T): T {
  return {...assignment, prompt: assignment.prompt + '\n\n' + planningReview};
}

async function findPreviousThread(bb: BbPluginApi, root: string, task: string, operationId: string, request: string) {
  const limit = 200;
  let previous: {id: string; checkout: string} | undefined;
  for (const archived of [false, true]) {
    for (let offset = 0; ; offset += limit) {
      const threads = await bb.sdk.threads.list({
        originPluginId: bb.pluginId, includeHidden: true, archived, offset, limit
      });
      if (threads.length) {
        const records = await bb.sdk.threads.experimental_listPluginMetadata({ threadIds: threads.map(thread => thread.id) });
        for (const {metadata, threadId} of records.threads) {
          if (metadata.operationId !== operationId) continue;
          if (!metadata.planningRoot) throw new Error('A previous executor has this operation ID but no recorded planning root. Check thread ' + threadId + '.');
          if (metadata.planningRoot !== root) continue;
          if (metadata.request !== request || metadata.task !== task) throw new Error('This operation ID belongs to a different executor request.');
          if (previous && previous.id !== threadId) throw new Error('Multiple executors match this operation. Check their task notes before retrying.');
          if (typeof metadata.checkout !== 'string' || !path.isAbsolute(metadata.checkout)) {
            throw new Error('The original executor checkout is unknown. Check thread ' + threadId + '.');
          }
          previous = {id: threadId, checkout: metadata.checkout};
        }
      }
      if (threads.length < limit) break;
    }
  }
  return previous;
}

async function launch(bb: BbPluginApi, api: Adapter, input: SpawnInput, request: string) {
  if (!input.actor.trim() || input.actor.length > 200 || /[\r\n]/.test(input.actor) || !input.operationId.trim()) {
    throw new Error('Provide an author and an operation ID.');
  }
  const task = await api.findTask(input.id);
  const recorded = task.history.some(change => change.operationId === input.operationId);
  if (!recorded && task.storage.startsWith('archived')) throw new Error('Archived tasks are read-only.');
  const previous = await findPreviousThread(bb, api.ROOT, task.publicId, input.operationId, request);
  if (recorded) {
    if (!previous) throw new Error('This operation ID is recorded on the task but has no matching executor.');
    return {duplicate: true};
  }
  let checkout: string, thread: {id: string};
  if (previous) {
    checkout = previous.checkout;
    thread = {id: previous.id};
  } else {
    const assignment = withPlanningReview(await api.handoff(input));
    checkout = assignment.checkout;
    const repository = api.MODULES[input.module];
    const projects = await bb.sdk.projects.list();
    const project = matchBoardProject(projects, repository, path.resolve(api.ROOT, '..', repository));
    if (!project) throw new Error('The module has no unique matching project in BB.');
    const environments = await bb.sdk.environments.list({path: checkout, projectId: project.id, limit: 100});
    const registered = environments.find(item => item.path === checkout);
    thread = await bb.sdk.threads.spawn({
      projectId: project.id, title: task.publicId + ' ' + task.title, prompt: assignment.prompt,
      environment: registered ? {type: 'reuse', environmentId: registered.id}
        : {type: 'host', workspace: {type: 'unmanaged', path: checkout}},
      pluginMetadata: {operationId: input.operationId, task: task.publicId, planningRoot: api.ROOT, request, checkout}
    });
  }
  const current = await api.findTask(task.publicId);
  const notes = current.sections['implementation notes'] ?? null;
  const line = 'Executor: @thread:' + thread.id + ' | ' + checkout;
  const saved = await api.updateTask({
    id: task.publicId, revision: current.revision, actor: input.actor, source: 'bb', operationId: input.operationId,
    edits: [{kind: 'section', key: 'implementation notes', before: notes, value: [notes, line].filter(Boolean).join('\n\n')}]
  });
  if (saved.conflict) throw new Error('Executor ' + thread.id + ' exists. Retry to attach it to the current task.');
  return {thread, saved};
}

export function createExecutor(bb: BbPluginApi) {
  const active = new Map<string, {request: string; result: ReturnType<typeof launch>}>();
  return (api: Adapter, input: SpawnInput) => {
    const key = JSON.stringify([api.ROOT, input.operationId]);
    const request = createHash('sha256').update(JSON.stringify([
      input.id, input.module, input.checkout, input.criteria, input.scope, input.writer, input.actor
    ])).digest('hex');
    const running = active.get(key);
    if (running) {
      if (running.request !== request) throw new Error('This operation ID belongs to a different executor request.');
      return running.result;
    }
    const result = launch(bb, api, input, request).finally(() => active.delete(key));
    active.set(key, {request, result});
    return result;
  };
}

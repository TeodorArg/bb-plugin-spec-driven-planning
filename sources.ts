import { errorMessages } from './locales/errors.ts';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import type { BbPluginApi } from '@get-bb/plugin-sdk';
import { z } from 'zod';
import { boardChoices, groupChoices } from './board-navigation.ts';

const sourceId = z.string().regex(/^src_[a-zA-Z0-9_-]+$/);
const connection = z.object({sourceId, boardSourceId: z.union([sourceId, z.literal('@primary'), z.null()])});
const source = z.object({id:z.string(), projectId:z.string(), name:z.string(), root:z.string(), primary:z.boolean()});
const catalog = z.object({
  primaryRoot:z.string(), projects:z.array(source), connections:z.array(connection), navigationSources:z.array(sourceId), revision:z.string(),
});
const change = z.object({connections:z.array(connection), navigationSources:z.array(sourceId).optional(), expectedRevision:z.string()});
export type SourceCatalog = z.infer<typeof catalog>;
export type SourceConnection = z.infer<typeof connection>;
export const sourceRpc = {
  sources_list: {input:z.null(), output:catalog},
  sources_set: {input:change, output:catalog},
};

type Settings = {
  get():Promise<{planningRoot:string;additionalSources:string;navigationSources?:string[];showRussian?:boolean}>;
  experimental_set(values:{additionalSources:string;navigationSources?:string[]}):Promise<unknown>;
};

function localRoot(raw: string) {
  if (!raw || !path.isAbsolute(raw)) return '';
  try { return realpathSync(raw); } catch { return path.normalize(raw); }
}

export function parseConnections(value:string, showRussian=false): SourceConnection[] {
  return value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const [sourceId, target, ...rest] = line.split(/\s+/);
    if (rest.length) throw Error(errorMessages(showRussian).sourceLine);
    return connection.parse({sourceId,boardSourceId:target || null});
  });
}

function boardRoot(data:SourceCatalog, entry:SourceConnection, showRussian=false) {
  const project = data.projects.find(p => p.id === entry.sourceId);
  if (!project) throw Error(errorMessages(showRussian).projectGone);
  if (!entry.boardSourceId) return project.root;
  if (entry.boardSourceId === '@primary' && data.primaryRoot) return data.primaryRoot;
  const parent = data.connections.find(c => c.sourceId === entry.boardSourceId);
  const board = data.projects.find(p => p.id === entry.boardSourceId);
  if (!board || !parent || parent.boardSourceId || parent.sourceId === entry.sourceId) {
    throw Error(errorMessages(showRussian).chooseBoard);
  }
  return board.root;
}

export function createSourceAccess(sdk:BbPluginApi['sdk'], settings:Settings) {
  async function list(values:Awaited<ReturnType<Settings['get']>>):Promise<SourceCatalog> {
    const [system, registered] = await Promise.all([sdk.system.config(),sdk.projects.list()]);
    const primaryRoot = localRoot(values.planningRoot);
    const projects = registered.flatMap(project => project.sources.flatMap(source => {
      if (!system.primaryHostId || source.hostId !== system.primaryHostId || source.type !== 'local_path') return [];
      const root = localRoot(source.path);
      return root ? [{id:source.id,projectId:project.id,name:project.name,root,primary:root===primaryRoot}] : [];
    })).sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    const connections = parseConnections(values.additionalSources,values.showRussian);
    const navigationSources=z.array(sourceId).parse(values.navigationSources ?? []);
    const revision = createHash('sha256').update(JSON.stringify([primaryRoot,projects,connections,navigationSources])).digest('hex');
    return {primaryRoot,projects,connections,navigationSources,revision};
  }

  let saving = false;
  async function save(input:z.infer<typeof change>) {
    if (saving) throw Error(errorMessages((await settings.get()).showRussian).saving);
    saving = true;
    try {
      const values = await settings.get();
      const copy = errorMessages(values.showRussian);
      const previous = await list(values);
      if (input.expectedRevision !== previous.revision) throw Error(copy.stale);
      const next = {...previous, connections:input.connections};
      const roots = new Set([previous.primaryRoot]);
      for (const entry of next.connections) {
        const project = next.projects.find(project => project.id === entry.sourceId);
        if (!project || roots.has(project.root)) throw Error(copy.distinctRoots);
        roots.add(project.root);
        boardRoot(next,entry,values.showRussian);
      }
      const additionalSources = next.connections.map(c => [c.sourceId,c.boardSourceId].filter(Boolean).join(' ')).join('\n');
      const navigationSources=[...new Set(input.navigationSources ?? previous.navigationSources)].filter(id=>
        next.projects.some(project=>project.id===id && (project.root===next.primaryRoot || next.connections.some(connection=>connection.sourceId===id && !connection.boardSourceId))));
      if (input.navigationSources?.some(id=>!navigationSources.includes(id))) throw Error(copy.chooseBoard);
      await settings.experimental_set({additionalSources,navigationSources});
      return await list(await settings.get());
    } finally { saving=false; }
  }
  async function resolveRoot(requested?:string, scopeSourceId?:string) {
    const values = await settings.get();
    if (scopeSourceId) {
      const data=await list(values);
      const group=groupChoices(data,scopeSourceId);
      if (!group.length || requested && !group.some(project=>project.root===requested)) throw Error(errorMessages(values.showRussian).unconnected);
      return group[0].root;
    }
    const primary = localRoot(values.planningRoot);
    if (primary && (!requested || requested === primary || requested === values.planningRoot)) return primary;
    if (!requested && !values.additionalSources.trim()) return '';
    const data = await list(values);
    const entry = requested
      ? data.connections.find(c => data.projects.some(p => p.id === c.sourceId && p.root === requested))
      : data.connections.find(c => !c.boardSourceId && data.projects.some(p => p.id === c.sourceId));
    if (!entry && !requested) return '';
    if (!entry) throw Error(errorMessages(values.showRussian).unconnected);
    return boardRoot(data,entry,values.showRussian);
  }

  async function resolveProject(projectId:string) {
    const values = await settings.get();
    const data = await list(values);
    const matches = boardChoices(data).filter(choice => choice.projectId === projectId);
    const copy = errorMessages(values.showRussian);
    if (!matches.length) throw Error(copy.unconnected);
    if (matches.length > 1) throw Error(copy.ambiguousPlanningSource);
    const source = matches[0];
    const scopeSourceId = source.board === '@primary'
      ? data.projects.find(project => project.primary)?.id ?? '@primary'
      : source.board || source.id;
    const group = groupChoices(data, scopeSourceId);
    if (!group.some(project => project.id === source.id)) throw Error(copy.unconnected);
    return {source, root:group[0].root, scopeSourceId, shared:group.length > 1};
  }

  return {handlers:{sources_list:async()=>list(await settings.get()),sources_set:save},resolveRoot,resolveProject};
}

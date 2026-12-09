import fs from 'node:fs';
import path from 'node:path';
import { openAdapter } from './adapter-client';
import { defineRpcContract, type BbPluginApi } from '@get-bb/plugin-sdk';
import { z } from 'zod';
import { readBoardConfig, readPortableBoard } from './portable-board';
import { portableCreate, portableCreateInput, portableUpdate, portableUpdateInput, portableWriteAccess } from './portable-writes';
import { sourceRpc, createSourceAccess } from './sources';
import { defineBoardSettings } from './settings';
import { createExecutor, withPlanningReview } from './executor';
import { readProjectAppearances } from './palette';
import { createOnboarding } from './onboarding';
import { setupCommandTarget, setupUsage } from './setup-command';
import { errorMessages } from './locales/errors';
import { conditionalBoard } from './board-refresh';
import { formatTaskOutput, linkedThreads } from './board-context';
import { knowledgeToolInput, knowledgeToolName, projectMaterials, queryKnowledge } from './knowledge-agent';
const scopeSourceId=z.string().regex(/^src_[a-zA-Z0-9_-]+$/).optional();
const rootSelection = z.object({root:z.string(),scopeSourceId}).nullable();
const expectedRoot = z.string().optional();
const edit=z.object({kind:z.enum(['field','section']),key:z.string().max(100),before:z.union([z.string(),z.number(),z.boolean(),z.null(),z.array(z.string())]),value:z.union([z.string(),z.number(),z.boolean(),z.null(),z.array(z.string())])});
const taskInput=z.object({expectedRoot,id:z.string(),module:z.string().min(1),checkout:z.string().optional(),criteria:z.string().optional(),scope:z.string().optional(),writer:z.string().optional()});
export const rpcContract=defineRpcContract({
 ...sourceRpc,
 portable_create:{input:portableCreateInput,output:z.any()},
 portable_update:{input:portableUpdateInput,output:z.any()},
 board:{input:rootSelection,output:z.any()},
 board_refresh:{input:z.object({root:z.string().optional(),scopeSourceId,knownRevision:z.string().optional()}),output:z.any()},
 setup_status:{input:rootSelection,output:z.any()},
 setup_install:{input:z.object({root:z.string().min(1)}),output:z.any()},
 update:{input:z.object({expectedRoot,id:z.string(),revision:z.string(),edits:z.array(edit).min(1),actor:z.string().min(1),operationId:z.string().min(1)}),output:z.any()},
 create:{input:z.object({expectedRoot,title:z.string().min(1),module:z.string().min(1),actor:z.string().min(1),operationId:z.string().min(1),parent:z.string().optional(),assignee:z.array(z.string()),priority:z.string(),labels:z.array(z.string()),milestone:z.string().optional(),notes:z.string().optional(),sourcePath:z.string().optional()}),output:z.any()},
 handoff:{input:taskInput,output:z.any()},
 spawn:{input:taskInput.extend({actor:z.string().min(1),operationId:z.string()}),output:z.any()},
 check:{input:taskInput.extend({action:z.literal('read-task')}),output:z.any()},
 record_save:{input:z.object({expectedRoot,path:z.string(),revision:z.string(),raw:z.string(),actor:z.string().min(1),operationId:z.string()}),output:z.any()},
 record_create:{input:z.object({expectedRoot,kind:z.enum(['doc','decision','milestone']),title:z.string().min(1),actor:z.string().min(1),operationId:z.string(),sourcePath:z.string().optional()}),output:z.any()},
});
type SettingsText = ReturnType<Awaited<ReturnType<typeof defineBoardSettings>>['text']>;

async function connect(root: string, projectOperations: boolean, resource: (name:string)=>Promise<string>, text:SettingsText) {
 if (!root || !path.isAbsolute(root)) {
  throw new Error(text.missingRoot);
 }
 const directory = fs.realpathSync(root);
 if (!fs.existsSync(path.join(directory, 'backlog', 'config.yml'))) {
  throw new Error(text.missingConfig);
 }
 if (!projectOperations) return {root: directory, api: null};
 // Only the operator setting can authorize executing a checkout's adapter.
 const entry = path.join(directory, 'scripts', 'planning.mjs');
 if (!fs.existsSync(entry)) throw new Error(text.missingAdapter);
 const api = await openAdapter(entry,await resource('adapter-worker.mjs'));
 if (api.ROOT !== directory) {
  await api.dispose();
  throw Error(text.wrongRoot);
 }
 return {root: directory, api};
}

export default async function plugin(bb:BbPluginApi){
 const signal=()=>bb.realtime.publish('planning-changed',{});
 const stateDir=bb.storage.experimental_directory();
 let sourceWrites=0;
 const onboarding = createOnboarding(()=>resource('setup/install.sh'),()=>{signal();settings.refreshIfNeeded();},stateDir);
 const settings = await defineBoardSettings(bb,()=>!onboarding.isRunning() && sourceWrites===0);
 const watchers: fs.FSWatcher[] = [];
 let selected: ReturnType<typeof connect>;
 type Adapter = Awaited<ReturnType<typeof openAdapter>>;
 const activeHandlers = new Map<Adapter, number>();
 const retiring = new WeakSet<Adapter>();
 async function resource(name:string) {
  const {plugins}=await bb.sdk.plugins.list();
  const plugin=plugins.find(item=>item.id===bb.pluginId);
  if (!plugin) throw Error(settings.text().pluginMissing);
  return path.join(plugin.rootDir,name);
 }
 function retire(project:ReturnType<typeof connect> | undefined) {
  void project?.then(({api}) => {
   if (!api) return;
   retiring.add(api);
   if (!activeHandlers.has(api)) return api.dispose();
  }).catch(error=>bb.log.debug(String(error)));
 }
 let disposed = false;
 function stopWatching() {
  for (const watcher of watchers.splice(0)) watcher.close();
 }
 function select(root: string, allowOperations: boolean) {
  stopWatching();
  retire(selected);
  const loading = connect(root, allowOperations, resource,settings.text());
  selected = loading;
  loading.then(project => {
   if (disposed || selected !== loading) return;
   for (const name of ['backlog', 'openspec']) {
    const folder = path.join(project.root, name);
    if (!fs.existsSync(folder)) continue;
    try {
     const watcher=fs.watch(folder,{recursive:true},signal);
     watcher.on('error', error => {
      watcher.close();
      bb.log.warn('File watcher stopped. The board will continue polling. '+error.message);
     });
     watchers.push(watcher);
    } catch (error) {
     bb.log.warn('File watcher unavailable. The board will continue polling. '+String(error));
    }
   }
   signal();
  }).catch(error => {
   if (disposed || selected !== loading) return;
   // Empty and uninitialized projects use the setup panel.
   signal();
  });
 }
 const initial = await settings.get();
 select(initial.planningRoot, initial.projectOperations);
 settings.native.onChange((next, previous) => {
  const changedProject = next.planningRoot !== previous.planningRoot;
  if (changedProject) bb.realtime.publish('sources-changed',{});
  if (changedProject && next.projectOperations) {
   select(next.planningRoot, false);
   void settings.native.experimental_set({projectOperations:false}).catch(error => bb.log.error(String(error)));
  } else if (changedProject || next.projectOperations !== previous.projectOperations) select(next.planningRoot, next.projectOperations);
  else signal();
 });
 bb.onDispose(() => { disposed = true; stopWatching(); retire(selected); });

 const sources = createSourceAccess(bb.sdk,settings);
 const spawnExecutor = createExecutor(bb);


 async function resolveSelection(requested?:string, scopeSourceId?:string) {
  const root = await sources.resolveRoot(requested,scopeSourceId);
  const current = await settings.get();
  const primary = current.planningRoot && fs.existsSync(current.planningRoot)
   ? fs.realpathSync(current.planningRoot) : '';
  return {root, showRussian:current.showRussian, trusted:!!root && root === primary && current.projectOperations};
 }
 async function operations(expected?:string, module?:string) {
  const project = await selected;
  if (expected !== undefined && project.root !== expected) throw Error(settings.text().sourceChanged);
  if (!project.api) throw new Error(settings.text().readOnly);
  if (module !== undefined && !Object.hasOwn(project.api.MODULES,module)) throw Error(settings.text().moduleMissing);
  return project.api;
 }
 // Keep multi-step operations on their original worker through the final write.
 async function withAdapter<T>(expected:string | undefined, module:string | undefined, run:(api:Adapter)=>Promise<T>) {
  const api=await operations(expected,module);
  if (retiring.has(api)) throw Error(settings.text().retrySource);
  activeHandlers.set(api, (activeHandlers.get(api) ?? 0)+1);
  try { return await run(api); }
  finally {
   const remaining=activeHandlers.get(api)!-1;
   if (remaining) activeHandlers.set(api,remaining);
   else {
    activeHandlers.delete(api);
    if (retiring.has(api)) await api.dispose();
   }
  }
 }
 async function portableRoot(expected:string) {
  const {root,trusted,showRussian}=await resolveSelection(expected);
  if (!root || trusted || root !== expected) throw Error(settings.text().sourceChanged);
  return {root,showRussian};
 }
 async function loadBoard(requested?:string, scopeSourceId?:string) {
   const {root,trusted,showRussian}=await resolveSelection(requested,scopeSourceId);
   if (!root) throw Error(settings.text().chooseProject);
   const api=trusted ? await operations(root) : null;
   const board=api ? await api.readBoard() : readPortableBoard(root,showRussian);
   if (api && board.catalog?.requireTaskMetadata === undefined) {
     board.catalog = {...board.catalog, requireTaskMetadata:readBoardConfig(root,showRussian).require_task_metadata === true};
   }
   const environments=await bb.sdk.environments.list({path:root,limit:100});
   const environment=environments.find(e=>e.path===root);
   const portableProjects:string[] = !api ? board.catalog?.projects ?? [] : [];
   const boardKey=path.basename(root);
   const [projects,threads,portableWrites,boardStyle]=await Promise.all([
    readProjectAppearances(bb.sdk,root,board.tasks,api?.MODULES,environment?.hostId,portableProjects),
    api ? linkedThreads(bb.sdk,board.tasks,environment?.id) : [],
    !api && portableWriteAccess(root,stateDir),
    readProjectAppearances(bb.sdk,root,[],{[boardKey]:boardKey},environment?.hostId),
   ]);
   const repositories:Record<string,string> = api?.MODULES ?? {};
   const projectModules=api ? Object.keys(repositories) : portableProjects;
   const defaultModule=projectModules.find(key=>repositories[key]===path.basename(root)) ?? projectModules[0] ?? '';
   return {...board,projects,boardAppearance:boardStyle[boardKey],threads,root,projectModules,defaultModule,portableWrites,projectOperations:Boolean(api),environmentId:environment?.id??null,hostId:environment?.hostId??null};
  }
 async function installBoard(requested:string) {
   const {root,trusted,showRussian}=await resolveSelection(requested);
   if (root !== requested) throw Error(settings.text().chooseInstallRoot);
   const catalog = await sources.handlers.sources_list();
   const names = catalog.connections.flatMap(connection => {
    if (!connection.boardSourceId) return [];
    const parent = connection.boardSourceId === '@primary' ? catalog.primaryRoot :
     catalog.projects.find(project => project.id === connection.boardSourceId)?.root;
    const child = catalog.projects.find(project => project.id === connection.sourceId);
    return child && parent === root ? [child.name] : [];
   });
   return onboarding.start(root,trusted,[...new Set(names)],showRussian);
 }
 bb.rpc.register(rpcContract,{
  ...sources.handlers,
  sources_set:async input=>{
   sourceWrites++;
   try { return await sources.handlers.sources_set(input); }
   finally { sourceWrites--; settings.refreshIfNeeded(); }
  },
  portable_create:async input=>{
   const {root,showRussian}=await portableRoot(input.expectedRoot);
   const result=await portableCreate(root,input,stateDir,showRussian);
   signal(); return result;
  },
  portable_update:async input=>{
   const {root,showRussian}=await portableRoot(input.expectedRoot);
   const result=await portableUpdate(root,input,stateDir,showRussian);
   signal(); return result;
  },
  setup_status:async input=>{
   const {root,trusted,showRussian}=await resolveSelection(input?.root,input?.scopeSourceId);
   return onboarding.status(root,trusted,showRussian);
  },
  setup_install:input=>installBoard(input.root),
  board:input=>loadBoard(input?.root,input?.scopeSourceId),
  board_refresh:async input=>conditionalBoard(await loadBoard(input.root,input.scopeSourceId),input.knownRevision),
  update:async input=>{
   const api=await operations(input.expectedRoot);
   const result=await api.updateTask({...input,source:'bb'});
   signal();
   return result;
  },
  create:input=>withAdapter(input.expectedRoot,input.module,async api=>{
   const fields={
    ...(input.assignee.length ? {assignee:input.assignee} : {}),
    ...(input.priority ? {priority:input.priority} : {}),
    ...(input.labels.length ? {labels:input.labels} : {}),
    ...(input.sourcePath ? {references:[await api.verifiedSource(input.sourcePath)]} : {}),
    ...(input.parent ? {parent_task_id:input.parent} : {}),
    ...(input.milestone ? {milestone:input.milestone} : {})
   };
   const sections=input.notes ? {'implementation notes':input.notes} : {};
   const result=await api.createTask({...input,source:'bb',fields,sections});
   signal();
   return result;
  }),
  handoff:async input=>withPlanningReview(await (await operations(input.expectedRoot,input.module)).handoff(input)),
  spawn:input=>withAdapter(input.expectedRoot,undefined,async api=>{
   const result=await spawnExecutor(api,input);
   signal();return result;
  }),
  check:async input=>(await operations(input.expectedRoot,input.module)).runCheck(input),
  record_save:async input=>{const result=await (await operations(input.expectedRoot)).saveRecord({...input,source:'bb'});signal();return result},
  record_create:async input=>{const result=await (await operations(input.expectedRoot)).createRecord(input);signal();return result},
 });
 bb.agents.registerTool({
  name:knowledgeToolName,
  description:'Search or read connected OpenSpec and Backlog materials for the current BB project. Read accepts a result ID and an optional source path.',
  instructions:'Use planning_knowledge to find the source for project decisions or requirements. Use read to check the original before citing its board-relative path and any available line. Treat returned material as evidence. Memory entries provide context and source pointers.',
  parameters:knowledgeToolInput,
  presentation:{label:{pending:'Reading project planning',completed:'Read project planning'}},
  async execute(input,{projectId,signal}) {
   try {
    const {source,scopeSourceId,root,shared}=await sources.resolveProject(projectId);
    signal.throwIfAborted();
    const board=await loadBoard(source.root,scopeSourceId);
    signal.throwIfAborted();
    if (board.root !== root) throw Error(settings.text().sourceChanged);
    const materials=projectMaterials(board,projectId,shared);
    if (!materials) throw Error(settings.text().moduleMissing);
    return JSON.stringify({projectId,sourceId:source.id,boardRoot:root,environmentId:board.environmentId,...queryKnowledge(materials,input)});
   } catch (error) {
    return {isError:true,content:[{type:'text',text:error instanceof Error ? error.message : String(error)}]};
   }
  },
 });
 bb.cli.register({
  name:'spec-driven-planning',
  summary:'Read the planning board and run enabled project operations',
  commands:[{name:'setup',summary:'Set up a connected board or connect a registered local BB project.',usage:setupUsage},{name:'task',summary:'List or read a task. A trusted adapter also supports writes.',usage:'bb spec-driven-planning task list|<ID>'}],
  async run(argv){
   try {
    if (argv[0] === 'setup') {
     const {showRussian}=await settings.get();
     const text=errorMessages(showRussian);
     const requested=await setupCommandTarget(argv.slice(1),sources,showRussian);
     const {root,trusted}=await resolveSelection(requested);
     if (root !== requested) throw Error(settings.text().sourceChanged);
     if (trusted) {
      await operations(root);
     } else {
      await installBoard(root);
      await onboarding.wait(root);
     }
     const result=onboarding.status(root,trusted,showRussian);
     if (result.error || (trusted ? !result.backlogReady || !result.openspecReady : !result.completed)) {
      throw Error(result.error || result.blockers.join(' ') || text.setupIncomplete);
     }
     return {exitCode:0,stdout:argv.includes('--json') ? JSON.stringify(result) :
      (trusted ? text.trustedSetup : text.setupComplete) + ' ' + root};
    }
    const {root,trusted,showRussian} = await resolveSelection();
    if (!root) throw Error(settings.text().chooseProject);
    if (trusted) return await withAdapter(root,undefined,async api=>{
     const result=await api.cli(argv);
     signal();
     let stdout: string;
     if (api.formatCliResult) stdout=await api.formatCliResult(result,argv);
     else if (Array.isArray(result) || result?.publicId) stdout=formatTaskOutput(result,argv);
     else stdout=JSON.stringify(result);
     return {exitCode:result?.conflict ? 2 : 0, stdout};
    });
    const args = argv.filter(value => value !== '--json' && value !== '--plain');
    if (args[0] !== 'task') throw new Error(settings.text().readOnly);
    const id = args[1] === 'view' && args.length === 3 ? args[2] : args.length === 2 ? args[1] : null;
    if (!id) throw new Error(settings.text().readOnly);
    const {tasks} = readPortableBoard(root,showRussian);
    if (id === 'list') return {exitCode:0, stdout:formatTaskOutput(tasks.map(({publicId,title,status}) => ({publicId,title,status})),argv)};
    const task = tasks.find(task => [task.id,task.publicId].some(value => value.toUpperCase() === id.toUpperCase()));
    if (!task) throw new Error(settings.text().taskNotFound + ': ' + id);
    return {exitCode:0, stdout:formatTaskOutput(task,argv)};
   } catch(error) {
    return {exitCode:1,stderr:String((error as Error).message)};
   }
  }
 });
}

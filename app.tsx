import { TaskPeople, PriorityOptions } from './task-metadata';
import { PortableTaskForm } from './PortableTaskForm';
import { SpecExplorer } from './spec-explorer';
import { MilestoneExplorer, type RecordKind } from './milestone-explorer';
import { milestoneSourceFiles } from './milestone-model';
import { KnowledgeExplorer, useKnowledgeCopy } from './knowledge-explorer';
import { knowledge as knowledgeEn } from './locales/en/knowledge';
import { knowledge as knowledgeRu } from './locales/ru/knowledge';
import { BoardLanguage, useBoardCopy, useBoardLocale } from './locales/board';
import { useEffect, useRef, useState } from 'react';
import { definePluginApp, useSettings, useRpc, useRealtime, useBbNavigate, Markdown, experimental_FileLink as FileLink, experimental_Icon as Icon, experimental_useSidebarNavigation } from '@get-bb/plugin-sdk/app';
import type { rpcContract } from './server';
import './app.css';
import { BoardSettings } from './settings-panel';
import { SourcePicker } from './SourcePicker';
import { ProjectSetup } from './project-setup';
import { useBoardData } from './board-data';
import { ProjectBadge, projectName, type ProjectMap } from './project-badge';
import { groupChoices, loadNavigation, loadNavigationAppearance } from './board-navigation';
import { LivePlanningRail } from './live-planning-rail';
import { projectText } from './locales/projects';
import type { SourceCatalog } from './sources';
import { mountPlanningRailStyle, planningRailOrder } from './planning-rail';
import type { ProjectAppearance } from './palette';

import { Kanban, Overview, Status, Tags, TaskTable, type Task } from './views';

import { TaskEditor, type Draft } from './task-editor';
type RecordDraft = { path: string; revision: string; raw: string; operationId: string };
type View = 'overview' | 'board' | 'table' | RecordKind | 'openspec' | 'knowledge' | 'setup';
type ProjectFocus = {projectId:string; name:string};
type WorkspaceNavigation = { sourceRoot: string; focus?: ProjectFocus; view: View; knowledgeId?: string };
const recordTypes = {milestones:'milestone',docs:'doc',decisions:'decision'} as const;

function Board({initialSourceRoot='',scopeId,initialRecordId}:{initialSourceRoot?:string;scopeId?:string;initialRecordId?:string}) {
 const language = useSettings().values?.showRussian === true ? 'ru' : 'en';
 const [navigation, setNavigation] = useState<WorkspaceNavigation>({
  sourceRoot:initialSourceRoot, view:initialRecordId ? 'knowledge' : 'board', knowledgeId:initialRecordId,
 });
 const select = (sourceRoot: string, focus?: ProjectFocus) => setNavigation(last => {
  if (last.sourceRoot !== sourceRoot || last.focus?.projectId !== focus?.projectId) {
   return {sourceRoot, focus, view:last.view === 'knowledge' ? 'knowledge' : 'board'};
  }
  return last.focus?.name === focus?.name ? last : {...last, focus};
 });
 const setView = (view: View) => setNavigation(last => last.view === view ? last : {...last, view});
 const showKnowledge = (knowledgeId: string, boardRoot?: string) => setNavigation(last => boardRoot
  ? {sourceRoot:boardRoot, view:'knowledge', knowledgeId} : {...last, view:'knowledge', knowledgeId});
 return <BoardLanguage.Provider value={language}><ProjectBoard key={navigation.sourceRoot} {...navigation}
  scopeId={scopeId} onSelect={select} setView={setView} showKnowledge={showKnowledge} /></BoardLanguage.Provider>;
}

function ScopedBoard({sourceId,initialRecordId}:{sourceId:string;initialRecordId?:string}) {
 const rpc=useRpc<typeof rpcContract>();
 const navigate=useBbNavigate();
 const text=projectText(useSettings().values?.showRussian===true);
 const [data,setData]=useState<SourceCatalog | null>(null);
 const [error,setError]=useState('');
 async function refresh() { try { setData(await rpc.call('sources_list')); setError(''); } catch(e) { setError(String(e)); } }
 useEffect(()=>{ void refresh(); const timer=setInterval(()=>void refresh(),10000); return ()=>clearInterval(timer); },[rpc]);
 useRealtime('sources-changed',()=>void refresh());
 const parent=data && groupChoices(data,sourceId)[0];
 if (!data || !parent) return <section className="sdp"><p role={error || data ? 'alert' : 'status'}>{error || (data ? text.unavailableBoard : text.loadingBoard)}</p>
  {initialRecordId && (error || data) && <p className="id">{initialRecordId}</p>}
  <button onClick={()=>navigate.experimental_toSettings()}>{text.settings}</button></section>;
 return <Board key={parent.root} initialSourceRoot={parent.root} scopeId={sourceId} initialRecordId={initialRecordId}/>;
}

function BoardRoute({subPath = ''}: {subPath?:string}) {
 const copy = useSettings().values?.showRussian === true ? knowledgeRu : knowledgeEn;
 if (!subPath) return <Board />;
 const [section, sourceId, ...record] = subPath.split('/');
 if (section === 'project' && /^src_[a-zA-Z0-9_-]+$/.test(sourceId ?? '') && !record.length) return <ScopedBoard key={subPath} sourceId={sourceId}/>;
 if (section === 'record' && /^src_[a-zA-Z0-9_-]+$/.test(sourceId ?? '') && record.length) {
  try {
   const id = record.map(decodeURIComponent).join('/');
   if (id.split('/').every(part => part && part !== '.' && part !== '..')) {
    return <ScopedBoard key={subPath} sourceId={sourceId} initialRecordId={id} />;
   }
  } catch { /* The invalid address is reported below. */ }
 }
 return <section className="sdp"><p role="alert">{copy.invalidLink}</p></section>;
}

type WorkspaceProps = WorkspaceNavigation & {
 scopeId?: string;
 onSelect: (root: string, focus?: ProjectFocus) => void;
 setView: (view: View) => void;
 showKnowledge: (path: string, boardRoot?: string) => void;
};

function ProjectBoard(props: WorkspaceProps) {
 const state = useBoardData(props.sourceRoot,props.scopeId);
 return <BoardWorkspace key={state.workspaceKey} {...props} {...state} />;
}

function BoardWorkspace({board, setup, connection, reload, error: loadError, sourceRoot, scopeId, focus, onSelect, view, setView, knowledgeId, showKnowledge}: ReturnType<typeof useBoardData> & WorkspaceProps) {
 const t = useBoardCopy();
 const knowledgeCopy = useKnowledgeCopy();
 const locale = useBoardLocale();
 const rpc = useRpc<typeof rpcContract>(), navigate = useBbNavigate();
 const [error, setError] = useState('');
 const projects: ProjectMap = board?.projects ?? {};
 const modules: string[] = board?.projectModules ?? [];
 const defaultModule = board?.defaultModule || modules[0] || '';
 const [selected, setSelected] = useState(''), [module, setModule] = useState(''), [query, setQuery] = useState(''), [statusFilter, setStatusFilter] = useState<string>(), [showDone, setShowDone] = useState(false);
 const [actor, setActor] = useState(''), [pending, setPending] = useState(false), [record, setRecord] = useState<any>(null), [recordDraft, setRecordDraft] = useState<RecordDraft | null>(null), [recordConflict, setRecordConflict] = useState<any>(null);
 const recordArticle = useRef<HTMLElement>(null);
 const [recordFocus, setRecordFocus] = useState(0);
 useEffect(() => {
  if (!recordFocus || !recordArticle.current) return;
  recordArticle.current.focus({preventScroll:true});
  recordArticle.current.scrollIntoView({block:'start'});
 }, [recordFocus]);
 const [newTitle, setNewTitle] = useState(''), [createModule, setCreateModule] = useState(''), [newParent, setNewParent] = useState(''), [taskSource, setTaskSource] = useState('');
 const [draft, setDraft] = useState<Draft | null>(null), [queuedDrafts, setQueuedDrafts] = useState<Draft[]>([]), [conflict, setConflict] = useState<any>(null), [execution, setExecution] = useState<any>(null), [targetModule, setTargetModule] = useState(''), [checkout, setCheckout] = useState(''), [scope, setScope] = useState(''), [criteria, setCriteria] = useState(''), [writer, setWriter] = useState('');
 const [newAssignee, setNewAssignee] = useState(''), [newPriority, setNewPriority] = useState(''), [newLabels, setNewLabels] = useState<string[]>([]), [newMilestone, setNewMilestone] = useState(''), [milestoneException, setMilestoneException] = useState('');
 const requireMetadata = board?.catalog?.requireTaskMetadata === true;
 const assignees = newAssignee.split(',').map(name => name.trim()).filter(Boolean);
 const needsException = requireMetadata && !newMilestone;
 const exception = needsException ? milestoneException.trim() : '';
 const canCreate = !!actor.trim() && !!newTitle.trim() && (!requireMetadata ||
  (assignees.length > 0 && !!newPriority && newLabels.length > 0 && (!needsException || !!exception)));
 const initializedCatalog = useRef(false);
 const [portableForm,setPortableForm] = useState<{board:NonNullable<typeof board>; task?:Task} | null>(null);
 const [createOpen, setCreateOpen] = useState(false);
 const [recordTitle, setRecordTitle] = useState(''), [recordSource, setRecordSource] = useState('');
 const operationIds = useRef(new Map<string, string>());
 const operationId = (key: string) => { if (!operationIds.current.has(key)) operationIds.current.set(key, crypto.randomUUID()); return operationIds.current.get(key)!; };
 useEffect(() => { if (board?.projectOperations && board.catalog && !initializedCatalog.current) { setNewAssignee((board.catalog.defaultAssignee ?? []).join(', ')); initializedCatalog.current = true; } }, [board]);
 const task: Task | undefined = board?.tasks.find((t: Task) => t.publicId === selected);
 const tasks: Task[] = board?.tasks ?? [];
 const canWrite = board?.projectOperations === true;
 const statuses: string[] = [...new Set<string>([...(board?.statuses ?? []), ...tasks.map(t => t.status)])];
 const filterModules = [...new Set(tasks.map(t => t.module).filter(Boolean))].sort();
 const setupView = !!setup && (!setup.backlogReady || view === 'setup');
 const matchingId = focus && Object.keys(projects).filter(key => projects[key].projectId === focus.projectId);
 const matchingName = focus && Object.keys(projects).filter(key => !projects[key].projectId && projects[key].name.toLowerCase() === focus.name.toLowerCase());
 const focusedModules = matchingId?.length ? matchingId : matchingName?.length === 1 ? matchingName : [];
 const createProject = focus && focusedModules.length === 1 ? focusedModules[0] : createModule || defaultModule;
 const tasksSection = view === 'board' || view === 'table';
 const taskView = tasksSection || view === 'overview';
 const recordsView = view === 'milestones' || view === 'docs' || view === 'decisions';
 const materialsView = recordsView || view === 'openspec';
 const search = query.toLowerCase().trim();
 const matchingTasks = taskView ? tasks.filter(task =>
  (!focus || focusedModules.includes(task.module)) && (!module || task.module === module) &&
  (!search || [task.publicId, projectName(projects, task.module), task.title, task.body, task.fields.labels, task.fields.assignee, task.fields.priority].join(' ').toLowerCase().includes(search))
 ) : [];
 const visible = matchingTasks.filter(task =>
  (showDone || task.storage === 'active' && task.status !== 'Done') && (statusFilter === undefined || task.status === statusFilter)
 );
 const parentIds = new Map(tasks.map(t => [t.id, t.publicId]));
 const leaveDraft = () => {
  if (pending) return false;
  if (!draft && !recordDraft && !portableForm) return true;
  setError(t.saveDraftFirst);
  return false;
 };
 const changeView = (next: View) => {
  if (next === view || !leaveDraft()) return;
  setView(next);
  setRecord(null);
 };
 const selectTask = (id: string, project: string) => {
  setSelected(id); setRecord(null); setTargetModule(modules.includes(project) ? project : defaultModule);
  setCheckout(''); setExecution(null); setScope(''); setCriteria(''); setWriter('');
  setError('');
 };
 const choose = (t: Task) => {
  if (pending || t.publicId === selected || !leaveDraft()) return;
  selectTask(t.publicId, t.module);
 };
 const openStatus = (status: string, task?: Task) => {
  if (!leaveDraft()) return;
  setStatusFilter(status);
  if (status === 'Done' || matchingTasks.some(match => match.status === status && match.storage !== 'active')) setShowDone(true);
  if (task) selectTask(task.publicId, task.module);
  else setSelected('');
  setView('board');
 };
 const start = (key: string, kind: 'field' | 'section', value: any) => {
  if (!task || pending) return;
  const prior = draft?.key === key ? draft : queuedDrafts.find(d => d.key === key);
  if (draft && draft.key !== key) setQueuedDrafts([...queuedDrafts.filter(d => d.key !== key && d.key !== draft.key), draft]);
  const before = kind === 'field' ? task.fields[key] ?? null : task.sections[key] ?? null;
  setDraft(prior ? { ...prior, value } : { id: task.publicId, revision: draft?.revision ?? task.revision, key, kind, before, value, operationId: draft?.operationId ?? crypto.randomUUID() });
  setError('');
 };
 const save = async () => {
  if (!draft || !actor.trim()) return;
  setPending(true); setError('');
  try {
   const result = await rpc.call('update', { expectedRoot: board.root, id: draft.id, revision: draft.revision, actor, operationId: draft.operationId, edits: [...queuedDrafts.filter(d => d.key !== draft.key), draft].map(d => ({ key: d.key, kind: d.kind, before: d.before, value: Array.isArray(d.value) ? d.value.filter(Boolean) : d.value })) });
   if (result.conflict) setConflict(result.current); else { setDraft(null); setQueuedDrafts([]); setConflict(null); }
   await reload();
  } catch (e) { setError(String(e)); } finally { setPending(false); }
 };
 const create = async () => {
  if (!canCreate || !leaveDraft()) return;
  const requestKey = 'create:' + JSON.stringify({createProject,newTitle,newParent,taskSource,newAssignee,newPriority,newLabels,newMilestone,milestoneException});
  setPending(true); setError('');
  try { const result = await rpc.call('create', { expectedRoot: board.root, title: newTitle, module: createProject, actor, operationId: operationId(requestKey), ...(newParent ? {parent:newParent} : {}), ...(taskSource ? {sourcePath:taskSource} : {}), assignee: assignees, priority: newPriority, labels: newLabels, ...(newMilestone ? {milestone:newMilestone} : {}), ...(exception ? {notes:'Owner milestone exception: ' + exception} : {}) }); operationIds.current.delete(requestKey); setNewTitle(''); setNewParent(''); setTaskSource(''); await reload(); selectTask(result.publicId, createProject); setCreateOpen(false); }
  catch (e) { setError(String(e)); } finally { setPending(false); }
 };
 const operate = async (kind: 'handoff' | 'spawn' | 'check') => {
  if (!task || !leaveDraft() || (task.storage.startsWith('archived') && kind === 'spawn')) return;
  setPending(true); setExecution(null); setError('');
  try {
   if (kind === 'check') setExecution(await rpc.call('check', { expectedRoot: board.root, id: task.publicId, module: targetModule, ...(checkout ? {checkout} : {}), action: 'read-task' }));
   else {
    const input = { expectedRoot: board.root, id: task.publicId, module: targetModule, ...(checkout ? {checkout} : {}), ...(scope ? {scope} : {}), ...(criteria ? {criteria} : {}), ...(writer ? {writer} : {}) };
    setExecution(kind === 'handoff' ? await rpc.call('handoff', input) : await rpc.call('spawn', { ...input, actor, operationId: operationId('spawn:' + JSON.stringify(input)) }));
   }
   await reload();
  } catch (e) { setError(String(e)); } finally { setPending(false); }
 };
 const chooseRecord = (value: any, reveal = false) => {
  if (!leaveDraft()) return;
  setRecord(value);
  setError('');
  if (reveal) setRecordFocus(count => count + 1);
 };
 const saveRecord = async () => {
  if (!recordDraft || !actor.trim()) return;
  setPending(true); setError('');
  try {
   const result = await rpc.call('record_save', { expectedRoot: board.root, ...recordDraft, actor });
   if (result.conflict) setRecordConflict(result.current);
   else { setRecordDraft(null); setRecordConflict(null); await reload(); setRecord({ ...record, raw: recordDraft.raw, revision: result.revision ?? record.revision }); }
  } catch (e) { setError(String(e)); } finally { setPending(false); }
 };
 const createRecord = async () => {
  if (!recordsView || !leaveDraft()) return;
  const kind = recordTypes[view];
  const sourcePath = view === 'milestones' ? recordSource : '';
  const requestKey = 'record:' + JSON.stringify({kind,recordTitle,sourcePath});
  setPending(true); setError('');
  try {
   const result = await rpc.call('record_create', { expectedRoot: board.root, kind, title: recordTitle, actor, ...(sourcePath ? {sourcePath} : {}), operationId: operationId(requestKey) });
   operationIds.current.delete(requestKey); setRecordTitle(''); if (sourcePath) setRecordSource(''); await reload();
   const createdPath = result.path ?? result.changed?.find((p: string) => /^backlog\/(docs|decisions|milestones)\//.test(p));
   if (createdPath) setRecord({ path: createdPath, raw: result.raw ?? '', title: recordTitle, revision: result.revision });
  } catch (e) { setError(String(e)); } finally { setPending(false); }
 };
 const openSpec = (value: any, reveal = false) => {
  if (!leaveDraft()) return;
  setQuery(''); setView('openspec'); setRecord(value);
  if (reveal) setRecordFocus(count => count + 1);
 };
 const linkedSpecs = task ? (board?.specs ?? []).filter((s: any) => (task.body + '\n' + JSON.stringify(task.fields)).includes(s.path)) : [];
 const statusDraft = draft?.key === 'status' ? draft : queuedDrafts.find(d => d.key === 'status');
 const acDraft = draft?.key === 'acceptance criteria' ? draft : queuedDrafts.find(d => d.key === 'acceptance criteria');
 const ac = acDraft ? String(acDraft.value) : task?.sections['acceptance criteria'] ?? '';
 const currentRecord = record && (view === 'openspec' ? board?.specs : board?.records)?.find((r: any) => r.path === record.path) || (recordDraft ? record : null);
 const milestoneSources = view === 'milestones' && currentRecord?.kind === 'milestones'
  ? milestoneSourceFiles(currentRecord, board?.specs ?? []) : [];
 const threads = Array.isArray(board?.threads) ? board.threads : board?.threads?.threads ?? [];
 const documentThread = threads.find((t: any) => t.environmentId === board?.environmentId && task?.history.some(e => e.actor?.endsWith(t.id))) ?? threads.find((t: any) => t.environmentId === board?.environmentId);
 const documentContext = (relative: string) => board?.environmentId && documentThread ? {threadId:documentThread.id,rootPath:board.root,target:{kind:'workspace' as const,environmentId:board.environmentId,path:relative}} : undefined;
 const sourceLink = (relative: string) => board?.environmentId ? <FileLink target={{kind:'workspace',environmentId:board.environmentId,path:relative}}>{t.openFile}</FileLink> : null;
 const openKnowledge = (path: string) => {
  if (leaveDraft()) showKnowledge(path);
 };
 const mainViews = [
  {key:'overview', label:t.overview, active:view === 'overview'},
  {key:'board', label:t.tasks, active:tasksSection},
  {key:'milestones', label:t.materials, active:materialsView},
  {key:'knowledge', label:knowledgeCopy.graph, active:view === 'knowledge'},
 ] as const;
 const subViews = tasksSection
  ? [['board',t.board],['table',t.table]] as const
  : [['milestones',t.milestones],['docs',t.documents],['decisions',t.decisions],['openspec',t.specifications]] as const;
 return <div className="sdp" lang={locale} data-bb-plugin="spec-driven-planning" data-bb-plugin-root="spec-driven-planning">
  <SourcePicker showRussian={locale === 'ru'} scopeId={scopeId} appearances={projects} boardAppearance={board?.boardAppearance} selected={sourceRoot}
   renderHeader={badges => <header>
    <div className="board-title"><h1>Spec-Driven Planning</h1>{badges}<p className="subtitle">{t.subtitle}{board && !canWrite && !board.portableWrites && t.readOnly}</p></div>
    <div className="sync" role="status" data-connected={!!board && connection === 'connected' && !loadError}>{!!board && connection === 'connected' && !loadError ? t.connected : board ? t.lastUpdated : t.waiting}<small>{board?.confirmedAt && new Date(board.confirmedAt).toLocaleString(locale)}</small></div>
   </header>}
   onSelect={(root, project) => { if (leaveDraft()) onSelect(root, project); }} canChange={leaveDraft}
   onSetup={setup ? () => changeView('setup') : undefined} setupActive={setupView} />
  {board && <nav aria-label={t.views}>{mainViews.map(({key,label,active}) => <button type="button" className={active ? 'chosen' : ''} aria-current={active ? 'page' : undefined} key={key} onClick={() => { if (!active) changeView(key); }}>{label}</button>)}</nav>}
  {(error || loadError) && <div role="alert" className="error">{error || loadError}{loadError && <small>{t.reconnecting}</small>}</div>}
  {view === 'knowledge' && knowledgeId && (loadError || setup && !setup.backlogReady) && <p className="id">{knowledgeId}</p>}
  {((!board && loadError && (draft || recordDraft)) || (board && draft && !task)) && <div className="editor">
   <p>{board ? t.missingDraftTask : t.draftOnDisconnect}</p>
   {[...queuedDrafts, ...(draft ? [draft] : [])].map(item => <div key={item.key}><strong>{item.key}</strong><pre>{typeof item.value === 'string' ? item.value : JSON.stringify(item.value, null, 2)}</pre></div>)}
   <button disabled={pending} onClick={() => {
    setDraft(null); setQueuedDrafts([]); setConflict(null); setRecordDraft(null); setRecordConflict(null); setError('');
   }}>{t.discard}</button>
  </div>}
  {portableForm && <PortableTaskForm board={portableForm.board} task={portableForm.task} projects={portableForm.board.projects} defaultProject={focus ? createProject : ''} fixedProject={!!focus} disabled={!board?.portableWrites} onCancel={() => {setPortableForm(null); setError('');}} onSaved={async (id,project) => {
    setPortableForm(null); await reload(); selectTask(id,project); setQuery(''); setStatusFilter(undefined); setModule(''); setShowDone(true);
  }} />}
  {setupView && <ProjectSetup showRussian={locale === 'ru'} status={setup} refresh={reload} />}
  {!setup && !loadError && <p role="status">{t.loading}</p>}
  {!setupView && board && <>{(tasksSection || materialsView) && <div className="board-subnav" role="group" aria-label={tasksSection ? t.tasks : t.materials}>
   {subViews.map(([key,label]) => <button type="button" aria-pressed={view === key} key={key} onClick={() => changeView(key)}>{label}</button>)}
  </div>}
  {view !== 'knowledge' && <div className="toolbar">
   <label className="grow">{t.search}<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={taskView ? t.searchTasks : t.searchRecords} /></label>
   {taskView && !focus && filterModules.length > 0 && <label>{t.project}<select value={module} onChange={e => setModule(e.target.value)}><option value="">{t.allProjects}</option>{filterModules.map(m => <option key={m} value={m}>{projectName(projects,m)}</option>)}</select></label>}
   {tasksSection && <><label>{t.status}<select aria-label={t.statusFilter} value={statusFilter === undefined ? '' : 'status:' + statusFilter} onChange={e => {
    const status = e.target.value ? e.target.value.slice('status:'.length) : undefined;
    setStatusFilter(status);
    if (status === 'Done') setShowDone(true);
   }}><option value="">{t.allStatuses}</option>{statuses.map(status => <option key={status} value={'status:' + status}>{status || t.noStatus}</option>)}</select></label><label className="check"><input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} />{t.includeClosed}</label></>}
   {canWrite && (tasksSection || recordsView) && <label>{t.editAuthor}<input value={actor} onChange={e => setActor(e.target.value)} placeholder={t.authorName} /></label>}
  </div>}
  {view === 'knowledge' && <KnowledgeExplorer root={board.root}
    tasks={tasks} projectModules={focus ? focusedModules : undefined}
    records={board.records ?? []} specs={board.specs ?? []} initialId={knowledgeId}
    onOpenBoardRecord={focus ? path => showKnowledge(path, board.root) : undefined}
    sourceLink={sourceLink} documentContext={documentContext} />}
  {tasksSection && focus && !visible.length && <p className="empty-state">{t.emptyProject(focus.name)}</p>}
  {view === 'overview' && <Overview tasks={matchingTasks} statuses={statuses} openStatus={openStatus} openTask={task => openStatus(task.status, task)} />}
  {tasksSection && <>
   {board.portableWrites && view === 'board' && !portableForm && (!focus || focusedModules.length === 1) && <button onClick={() => {if (leaveDraft()) setPortableForm({board});}}>{t.newTask}</button>}
   {canWrite && modules.length > 0 && view === 'board' && (!focus || focusedModules.length === 1) && <details className="create-task" open={createOpen} onToggle={e => setCreateOpen(e.currentTarget.open)}><summary>{t.createTask}</summary>
   {taskSource && <p className="source-context">{t.specSource} <code>{taskSource}</code></p>}<form className="new-task" onSubmit={e => { e.preventDefault(); void create(); }}><label className="grow">{t.newTask}<input value={newTitle} onChange={e => setNewTitle(e.target.value)} required /></label><label>{t.taskProject}<select disabled={!!focus && focusedModules.length === 1} value={createProject} onChange={e => setCreateModule(e.target.value)}>{modules.map(m => <option key={m} value={m}>{projectName(projects,m)}</option>)}</select></label><label>{t.parent}<input value={newParent} onChange={e => setNewParent(e.target.value)} placeholder={t.parentId} /></label><label>{t.assignees}<input required={requireMetadata} value={newAssignee} onChange={e => setNewAssignee(e.target.value)} placeholder={t.commaSeparated} /></label><label>{t.priority}<select required={requireMetadata} value={newPriority} onChange={e => setNewPriority(e.target.value)}><option value="">{t.select}</option><PriorityOptions priorities={board?.catalog?.priorities ?? []} /></select></label><label>{t.labels}<select required={requireMetadata} multiple size={3} value={newLabels} onChange={e => setNewLabels(Array.from(e.target.selectedOptions, o => o.value))}>{board?.catalog?.labels?.map((l: string) => <option key={l}>{l}</option>)}</select></label><label>{t.milestone}<select value={newMilestone} onChange={e => setNewMilestone(e.target.value)}><option value="">{t.selectMilestone}</option>{board?.catalog?.milestones?.map((m: any) => <option key={m.id} value={m.id}>{m.title} ({m.id})</option>)}</select></label>{needsException && <label>{t.milestoneException}<input required value={milestoneException} onChange={e => setMilestoneException(e.target.value)} /></label>}<button type="submit" disabled={!canCreate || pending}>{t.create}</button></form></details>}
   {board && <div className="workspace">
    {view === 'table'
     ? <TaskTable projects={projects} tasks={visible} selected={selected} choose={choose} />
     : <Kanban projects={projects} tasks={visible} selected={selected} choose={choose} statuses={statusFilter === undefined ? statuses : [statusFilter]} parentIds={parentIds} />}
    {task && <aside aria-label={t.task + ' ' + task.publicId}><div className="detail-head"><span className="id">{task.publicId}</span><button onClick={() => { if (leaveDraft()) setSelected(''); }}>{t.close}</button></div><h2>{task.title}</h2><ProjectBadge projects={projects} project={task.module} /><Status status={task.status} /><Tags task={task} /><TaskPeople task={task} portable={!board.projectOperations} />{board.portableWrites && !portableForm && task.storage === 'active' && !task.errors.length && <button onClick={() => {if (leaveDraft()) setPortableForm({board,task});}}>{t.editPortableTask}</button>}{sourceLink(task.path)}
     <div className="edit-actions"><button type="button" onClick={() => openKnowledge(task.path)}>{knowledgeCopy.open}</button></div>
     {canWrite && <><p>{task.fields.source_id && <>{t.sourceTask} {task.fields.source_id}</>}</p><label>{t.status}<select aria-label={t.taskStatus} value={statusDraft?.id === task.publicId ? statusDraft.value : task.status} disabled={pending || task.storage.startsWith('archived')} onChange={e => start('status', 'field', e.target.value)}>{board.statuses.map((s: string) => <option key={s}>{s}</option>)}</select></label></>}
     {task.errors.length > 0 && <p role="alert" className="error">{task.errors.join(' ')}</p>}
     <h3>{t.criteria}</h3>{ac.split('\n').map((line, i) => { const match = /^- \[([ xX])\] (.*)/.exec(line); return match ? <label className="criterion" key={i}><input type="checkbox" checked={match[1] !== ' '} disabled={!canWrite || pending || task.storage.startsWith('archived')} onChange={e => { const lines = ac.split('\n'); lines[i] = line.replace(/\[([ xX])\]/, e.target.checked ? '[x]' : '[ ]'); start('acceptance criteria', 'section', lines.join('\n')); }} /><span>{match[2]}</span></label> : null; })}
     <p className="progress">{task.progress.total ? t.completedItems(task.progress.done,task.progress.total) : t.noChecklist}</p>
     {canWrite && <TaskEditor priorities={board.catalog?.priorities ?? []} task={task} draft={draft} queuedDrafts={queuedDrafts} conflict={conflict}
      pending={pending} actor={actor} start={start} setDraft={setDraft} cancel={() => {setDraft(null); setQueuedDrafts([]); setConflict(null);}}
      confirmConflict={() => {
       if (!conflict || !draft) return;
       const rebase = (change: Draft) => ({...change, revision:conflict.revision, before: change.kind === 'field'
        ? conflict.fields[change.key] ?? null : conflict.sections[change.key] ?? null});
       setDraft(rebase(draft)); setQueuedDrafts(queuedDrafts.map(rebase)); setConflict(null);
      }} save={save} />}
     {linkedSpecs.length > 0 && <section className="related"><h3>{t.relatedSpecs}</h3>{linkedSpecs.map((s: any) => <button key={s.path} onClick={() => openSpec(s)}>{s.path}</button>)}</section>}
     <details open><summary>{t.taskBody}</summary><Markdown content={task.body} experimental_document={documentContext(task.path)} /></details><details><summary>{t.allFields}</summary><pre>{JSON.stringify(task.fields, null, 2)}</pre></details>{canWrite && <><details><summary>{t.history} ({task.history.length})</summary>{task.history.length ? task.history.map(e => <article key={e.operationId}><strong>{e.actor}</strong> | {e.source} | {e.at}<pre>{JSON.stringify(e.changes, null, 2)}</pre></article>) : <p>{t.historyNote}</p>}</details>
     <h3>{t.executor}</h3><label>{t.executorProject}<select aria-label={t.executorProject} value={targetModule} onChange={e => { setTargetModule(e.target.value); setCheckout(''); }}>{modules.map(m => <option key={m} value={m}>{projectName(projects,m)}</option>)}</select></label><label>{t.checkout}<input value={checkout} onChange={e => setCheckout(e.target.value)} placeholder={t.defaultCheckout} /></label><label>{t.cardWriter}<input value={writer} onChange={e => setWriter(e.target.value)} placeholder={t.writerHint} /></label><label>{t.handoffScope}<textarea rows={3} value={scope} onChange={e => setScope(e.target.value)} placeholder={t.defaultScope} /></label><label>{t.handoffCriteria}<textarea rows={3} value={criteria} onChange={e => setCriteria(e.target.value)} placeholder={t.defaultCriteria} /></label><div className="edit-actions"><button disabled={pending} onClick={() => void operate('handoff')}>{t.prepareHandoff}</button><button disabled={pending || !actor.trim() || task.storage.startsWith('archived')} onClick={() => void operate('spawn')}>{t.startExecutor}</button><button disabled={pending} onClick={() => void operate('check')}>{t.checkTask}</button></div>
     {execution && <pre className="execution">{execution.prompt ?? JSON.stringify(execution, null, 2)}</pre>}
     {Array.from(new Set(Array.from(task.body.matchAll(/@thread:(thr_[a-z0-9]+)/g), m => m[1]))).map(id => { const thread = threads.find((t: any) => t.id === id); return <button key={id} onClick={() => navigate.toThread(id)}>{id}: {thread?.status ?? t.unknownStatus} (BB)</button>; })}
     </>}
    </aside>}
   </div>}
  </>}
  {canWrite && view === 'milestones' && recordSource && <p className="source-context">{t.specSource} <code>{recordSource}</code></p>}
  {canWrite && recordsView && <form className="record-create" onSubmit={e => { e.preventDefault(); void createRecord(); }}>
   <label className="grow">{t.title}<input required value={recordTitle} onChange={e => setRecordTitle(e.target.value)} /></label>
   <button type="submit" disabled={pending || !actor.trim() || !recordTitle.trim()}>{t.createRecord}</button>
  </form>}
  {board && materialsView && <div className="records"><section>{view === 'openspec'
    ? <SpecExplorer onClearSearch={() => setQuery('')} specs={board.specs} query={search} selectedPath={currentRecord?.path} onSelect={chooseRecord} showRussian={locale === 'ru'} />
    : <MilestoneExplorer kind={view} records={board.records} tasks={tasks} visibleModules={focus ? focusedModules : undefined} query={search} selectedPath={currentRecord?.path} onRecord={chooseRecord} specs={board.specs} onSpec={value => openSpec(value, true)} onTask={task => {
      if (!leaveDraft()) return;
      setQuery(''); setModule(''); setStatusFilter(undefined); setShowDone(true); setView('board'); selectTask(task.publicId, task.module);
    }} />}</section>
    <article ref={recordArticle} tabIndex={-1} aria-label={currentRecord?.title}>
    {currentRecord ? <><p className="id">{currentRecord.path}</p>{sourceLink(currentRecord.path)}<div className="edit-actions"><button type="button" onClick={() => openKnowledge(currentRecord.path)}>{knowledgeCopy.open}</button></div>
    {milestoneSources.length > 0 && <section className="related"><h3>{t.relatedSpecs}</h3>{milestoneSources.map(value => <button key={value.path} onClick={() => openSpec(value, true)}>{value.path}</button>)}</section>}
    {canWrite && view === 'openspec' && <div className="edit-actions"><button onClick={() => { setCreateOpen(true); setTaskSource(currentRecord.path); setNewTitle(currentRecord.title); setNewParent(''); setQuery(''); setView('board'); setRecord(null); }}>{t.createTaskFromSource}</button><button onClick={() => { setRecordSource(currentRecord.path); setRecordTitle(currentRecord.title); setQuery(''); setView('milestones'); setRecord(null); }}>{t.createMilestoneFromSource}</button></div>}{canWrite && recordsView && currentRecord.storage !== 'archived' && !recordDraft && <button disabled={pending || !currentRecord.revision} onClick={() => { setRecordDraft({ path: currentRecord.path, revision: currentRecord.revision, raw: currentRecord.raw, operationId: crypto.randomUUID() }); setRecordConflict(null); }}>{t.editRecord}</button>}{recordDraft && <div className="editor"><label>{t.recordContent}<textarea disabled={pending} rows={22} value={recordDraft.raw} onChange={e => setRecordDraft({ ...recordDraft, raw: e.target.value })} /></label>{recordConflict && <div className="error" role="alert"><b>{t.recordConflict}</b><pre>{recordConflict.raw}</pre><button onClick={() => { setRecordDraft({ ...recordDraft, revision: recordConflict.revision }); setRecordConflict(null); }}>{t.useRecordVersion}</button></div>}<button disabled={pending || !actor.trim() || !!recordConflict} onClick={() => void saveRecord()}>{t.saveRecord}</button><button disabled={pending} onClick={() => { setRecordDraft(null); setRecordConflict(null); }}>{t.discard}</button></div>}{currentRecord.errors?.length ? <><p role="alert" className="error">{currentRecord.errors.join(' ')}</p><pre>{currentRecord.raw}</pre></> : <Markdown content={currentRecord.raw} experimental_document={documentContext(currentRecord.path)} />}</> : <p>{view === 'openspec' ? t.chooseSpec : t.chooseRecord}</p>}</article></div>}
 </>}
 </div>;
}
function PlanningNavigationIcon({className,entryId,projectId,appearance={}}:{className?:string;entryId:string;projectId?:string;appearance?:Partial<ProjectAppearance>}) {
 const [style,setStyle]=useState(appearance);
 const iconRef=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
  const rail=iconRef.current?.closest('[data-testid="app-nav-rail"]')?.querySelector<HTMLElement>(':scope > div');
  if (!rail) return;
  window.dispatchEvent(new CustomEvent('planning-rail-mount',{detail:{rail,mounted:true}}));
  return ()=>{window.dispatchEvent(new CustomEvent('planning-rail-mount',{detail:{rail,mounted:false}}));};
 },[]);
 useEffect(()=>{
  if (!projectId) return;
  let disposed=false;
  let request=0;
  const refresh=async()=>{
   const current=++request;
   const next=await loadNavigationAppearance(projectId);
   if (!disposed && current===request && next) setStyle(next);
  };
  void refresh();
  window.addEventListener('focus',refresh);
  return ()=>{ disposed=true; window.removeEventListener('focus',refresh); };
 },[projectId]);
 const {items,actions}=experimental_useSidebarNavigation();
 useEffect(()=>{
  const first=items.find(item=>item.isVisible && (item.id==='spec-driven-planning/board' || item.id.startsWith('spec-driven-planning/board-src_')));
  if (first?.id!==entryId) return;
  const current=items.map(item=>item.id);
  const next=planningRailOrder(current,navigation.map(entry=>entry.id));
  if (JSON.stringify(current)!==JSON.stringify(next)) actions.setOrder(next);
 },[items,actions,entryId]);
 return <span ref={iconRef} className={className} style={{display:'inline-flex',alignItems:'center',justifyContent:'center',color:style.iconColor}} aria-hidden="true">{style.emoji || <Icon name={style.icon || 'ListTodo'} className={className}/>}</span>;
}

const navigation=await loadNavigation();
export default definePluginApp(app => {
 app.contentScripts.register({id:'planning-rail-group',mount:()=>mountPlanningRailStyle(document)});
 app.slots.experimental_appOverlay({id:'live-planning-rail',component:()=> <LivePlanningRail initial={navigation}/>});
 const genericIcon='spec-driven-planning-board';
 app.experimental_icons.register({name:genericIcon,component:({className})=><PlanningNavigationIcon className={className} entryId="spec-driven-planning/board"/>});
 app.slots.navPanel({id:'board',title:'Spec-Driven Planning',icon:genericIcon,path:'board',component:BoardRoute});
 for (const entry of navigation) {
  const icon=`spec-driven-planning-${entry.id}`;
  app.experimental_icons.register({name:icon,component:({className})=><PlanningNavigationIcon className={className} entryId={`spec-driven-planning/board-${entry.id}`} projectId={entry.projectId} appearance={entry.appearance}/>});
  app.slots.navPanel({id:`board-${entry.id}`,title:entry.name,icon,path:`project-${entry.id}`,component:()=> <ScopedBoard sourceId={entry.id}/>});
 }
 app.slots.settingsSection({id:'board-settings',component:BoardSettings});
});

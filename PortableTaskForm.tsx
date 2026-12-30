import { useRef, useState } from 'react';
import { useRpc } from '@get-bb/plugin-sdk/app';
import { useBoardCopy, useBoardLocale } from './locales/board';
import { en } from './locales/en/portable-task';
import { ru } from './locales/ru/portable-task';
import { projectName, type ProjectMap } from './project-badge';
import type { rpcContract } from './server';
import { PriorityOptions, fieldStrings } from './task-metadata';
import type { Task } from './views';
import './PortableTaskForm.css';

type Board = {
 root: string; projectModules: string[]; statuses: string[];
 catalog: {defaultStatus?: string; priorities: string[]; defaultAssignee: string[]; requireTaskMetadata?: boolean;
  labels: string[]; milestones: {id: string; title: string}[]};
};
type FormValues = {
 title: string; status: string; priority: string; assignee: string; project: string;
 labels: string[]; milestone: string; exception: string;
};
type Props = {
 task?: Task; board: Board; projects: ProjectMap; defaultProject: string; fixedProject: boolean;
 disabled?: boolean; onCancel: () => void; onSaved: (id: string, project: string) => void;
};

function initialValues(task: Task | undefined, board: Board, project: string): FormValues {
 return {
  title: task?.title ?? '', status: task?.status ?? '', priority: task?.fields.priority ?? '',
  assignee: (task ? fieldStrings(task.fields.assignee) : board.catalog.defaultAssignee).join(', '),
  project, labels: fieldStrings(task?.fields.labels), milestone: task?.fields.milestone ?? '', exception: '',
 };
}

const messages = {en, ru};

export function PortableTaskForm({task, board, projects, defaultProject, fixedProject, disabled, onCancel, onSaved}: Props) {
 const rpc = useRpc<typeof rpcContract>();
 const copy = useBoardCopy();
 const text = messages[useBoardLocale()];
 const [base, setBase] = useState(task);
 const [values, setValues] = useState(() => initialValues(task, board, defaultProject));
 const [busy, setBusy] = useState(false);
 const submitting = useRef(false);
 const [error, setError] = useState('');
 const [conflict, setConflict] = useState<Task | null>(null);
 const operation = useRef({key: '', id: ''});
 const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => setValues(last => ({...last, [key]: value}));
 const assignee = values.assignee.split(',').map(value => value.trim()).filter(Boolean);
 const strict = board.catalog.requireTaskMetadata === true;
 const original = initialValues(base, board, defaultProject);
 const priorityOptions = board.catalog.priorities.filter(p => p.toLowerCase() !== original.priority.toLowerCase());
 if (original.priority) {
  const index = board.catalog.priorities.findIndex(p => p.toLowerCase() === original.priority.toLowerCase());
  priorityOptions.splice(index < 0 ? priorityOptions.length : index, 0, original.priority);
 }
 const labelOptions = [...new Set([...board.catalog.labels, ...original.labels, ...values.labels])];
 const keys = ['title','status','priority','assignee','labels','milestone'] as const;
 const fieldLabels = {title:copy.title, status:copy.status, priority:copy.priority, assignee:copy.assignees, labels:copy.labels, milestone:copy.milestone};
 const changed = keys.filter(key => JSON.stringify(values[key]) !== JSON.stringify(original[key]));
 const previousNotes = base?.sections['implementation notes'] ?? null;
 const needsException = strict && !values.milestone && !/^Owner milestone exception:[^\S\r\n]*\S/m.test(previousNotes ?? '');
 const exceptionNote = values.exception.trim() && !values.milestone ? 'Owner milestone exception: ' + values.exception.trim() : '';
 const locked = !!disabled || busy || !!conflict;
 const valid = values.title.trim() && (!strict || (assignee.length > 0 && values.priority && values.labels.length > 0 && (!needsException || exceptionNote)));

 async function save() {
  if (!valid || locked || submitting.current || (base && base.storage !== 'active')) return;
  submitting.current = true;
  setBusy(true); setError('');
  const normalized = {...values, title: values.title.trim(), assignee};
  const edits: {kind:'field'|'section'; key:string; before:string|string[]|null; value:string|string[]|null}[] =
   changed.map(key => ({kind:'field', key, before:base?.fields[key] ?? null, value:normalized[key]}));
  if (exceptionNote) edits.push({kind:'section',key:'implementation notes',before:previousNotes,value:[previousNotes, exceptionNote].filter(Boolean).join('\n')});
  const createInput = {
   title: normalized.title,
   ...(values.status && {status:values.status}), ...(values.priority && {priority:values.priority}),
   ...(assignee.length > 0 || original.assignee ? {assignee} : {}),
   ...(values.labels.length > 0 && {labels:values.labels}),
   ...(values.milestone && {milestone:values.milestone}), ...(exceptionNote && {notes:exceptionNote}),
   ...(values.project && board.projectModules.includes(values.project) && {project:values.project}),
  };
  const updateInput = {id:base?.id ?? '', revision:base?.revision ?? '', edits};
  const key = JSON.stringify([board.root,base ? updateInput : createInput]);
  if (operation.current.key !== key) operation.current = {key, id:crypto.randomUUID()};
  const common = {expectedRoot:board.root, operationId:operation.current.id};
  try {
   const result = base
    ? await rpc.call('portable_update', {...common,...updateInput})
    : await rpc.call('portable_create', {...common,...createInput});
   if (result.conflict) { setConflict(result.current); return; }
   onSaved(result.task.publicId, result.task.module);
  } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
  finally { submitting.current = false; setBusy(false); }
 }

 return <form className="editor portable-task" aria-label={base ? text.edit : copy.createTask} onSubmit={event => {event.preventDefault(); void save();}}>
  <h3>{base ? text.edit + ' · ' + base.publicId : copy.createTask}</h3>
  <fieldset disabled={busy}><label className="portable-title">{copy.title}<input required value={values.title} onChange={e => set('title',e.target.value)} /></label>
   {!base && board.projectModules.length > 0 && <label>{copy.taskProject}<select value={values.project} disabled={fixedProject} onChange={e => set('project', e.target.value)}>
    {!defaultProject && <option value="">{text.projectDefault}</option>}{board.projectModules.map(key => <option key={key} value={key}>{projectName(projects,key)}</option>)}
   </select></label>}
   <label>{copy.status}<select value={values.status} onChange={e => set('status',e.target.value)}>
    {!base && <option value="">{text.defaultStatus}{board.catalog.defaultStatus && ' · ' + board.catalog.defaultStatus}</option>}{[...new Set([...board.statuses,values.status].filter(s => s && s.toLowerCase() !== 'draft'))].map(status => <option key={status}>{status}</option>)}
   </select></label>
   <label>{copy.priority}<select required={strict} value={values.priority} onChange={e => set('priority',e.target.value)}>
    {!original.priority && <option value="">{strict ? copy.select : text.optional}</option>}
    <PriorityOptions priorities={priorityOptions} />
   </select></label>
   <label>{copy.assignees}<input value={values.assignee} required={strict} placeholder={copy.commaSeparated} onChange={e => set('assignee',e.target.value)} /></label>
   {(strict || board.catalog.labels.length > 0) && <label>{copy.labels}<select required={strict} multiple value={values.labels} onChange={e => set('labels', Array.from(e.target.selectedOptions, o => o.value))}>
    {labelOptions.map(label => <option key={label}>{label}</option>)}</select></label>}
   {strict && <><label>{copy.milestone}<select value={values.milestone} onChange={e => set('milestone',e.target.value)}><option value="">{copy.selectMilestone}</option>
     {original.milestone && !board.catalog.milestones.some(m => m.id === original.milestone) && <option>{original.milestone}</option>}
     {board.catalog.milestones.map(m => <option key={m.id} value={m.id}>{m.title} ({m.id})</option>)}</select></label>
    {needsException && <label>{copy.milestoneException}<input required value={values.exception} onChange={e => set('exception',e.target.value)} /></label>}</>}
  </fieldset>
  {error && <p role="alert" className="error">{error}</p>}
  {conflict && <div role="alert" className="error"><p>{conflict.storage === 'active' ? text.stay : text.savedElsewhere}</p>
   {changed.map(key => <div key={key}><strong>{fieldLabels[key]}</strong><small>{text.saved}</small><pre>{JSON.stringify(conflict.fields[key] ?? null)}</pre><small>{text.proposed}</small><pre>{JSON.stringify(values[key])}</pre></div>)}
   {exceptionNote && <div><strong>{copy.notes}</strong><small>{text.saved}</small><pre>{conflict.sections['implementation notes']}</pre><small>{text.proposed}</small><pre>{exceptionNote}</pre></div>}
   {conflict.storage === 'active' && <button type="button" onClick={() => {
    const next = initialValues(conflict,board,values.project);
    setValues({...next, ...Object.fromEntries(changed.map(key => [key,values[key]])),exception:values.exception});
    setBase(conflict); setConflict(null);
   }}>{text.rebase}</button>}</div>}
  <div className="edit-actions"><button type="submit" disabled={locked || !valid || (!!base && !changed.length && !exceptionNote)}>{busy ? text.saving : base ? copy.save : copy.create}</button>
   <button type="button" disabled={busy} onClick={onCancel}>{copy.discard}</button></div>
 </form>;
}

import { useBoardCopy } from './locales/board';
import { PriorityOptions } from './task-metadata';
import type { Task } from './views';

export type Draft = {
 id: string; revision: string; key: string; kind: 'field' | 'section';
 before: any; value: any; operationId: string;
};

const arrayFields = new Set(['assignee', 'labels', 'references', 'dependencies']);

type Props = {
 task: Task; draft: Draft | null; queuedDrafts: Draft[]; conflict: Task | null;
 priorities: string[]; pending: boolean; actor: string;
 start: (key: string, kind: Draft['kind'], value: any) => void;
 setDraft: (draft: Draft) => void; cancel: () => void; confirmConflict: () => void; save: () => void;
};

function readable(value: unknown) {
 return typeof value === 'string' ? value : JSON.stringify(value ?? null, null, 2);
}

function fieldAuthor(task: Task, key: string, current: unknown) {
 // Only attribute the displayed value when the latest recorded edit of that field agrees with it.
 for (const event of [...task.history].reverse()) {
  if (!Array.isArray(event?.changes)) continue;
  const change = event.changes.find((item: {field?: string}) => item?.field === key);
  if (change) return event.actor ? {
   actor: event.actor,
   matches: JSON.stringify(change.after) === JSON.stringify(current),
  } : null;
 }
 return null;
}

export function TaskEditor({task, priorities, draft, queuedDrafts, conflict, pending, actor, start, setDraft, cancel, confirmConflict, save}: Props) {
 const t = useBoardCopy();
 const sectionLabels = [
  ['description', t.description], ['acceptance criteria', t.criteria], ['implementation plan', t.plan],
  ['implementation notes', t.notes], ['final summary', t.result],
 ];
 const fieldLabels = [
  ['title', t.title], ['assignee', t.assignees], ['labels', t.labels], ['milestone', t.milestone],
  ['priority', t.priority], ['references', t.references], ['dependencies', t.dependencies],
 ];
 const labels = Object.fromEntries([...sectionLabels, ...fieldLabels, ['status',t.status]]);
 const changes = draft ? [...queuedDrafts.filter(d => d.key !== draft.key), draft] : [];
 const actions = (items: string[][], kind: Draft['kind']) => <div className="edit-actions">
  {items.map(([key, label]) => <button key={key} disabled={pending || task.storage.startsWith('archived')}
   onClick={() => {
    const existing = changes.find(d => d.key === key);
    start(key, kind, existing?.value ?? (kind === 'section' ? task.sections[key] : task.fields[key]) ?? (arrayFields.has(key) ? [] : ''));
   }}>{label}</button>)}
 </div>;

 return <>
  {actions(sectionLabels, 'section')}
  <details><summary>{t.editFields}</summary>{actions(fieldLabels, 'field')}</details>
  {draft?.id === task.publicId && <div className="editor">
   <h3>{t.draft} {labels[draft.key] ?? draft.key}</h3>
   <p>{t.fieldsToSave} {changes.map(d => labels[d.key] ?? d.key).join(', ')}</p>
   {draft.kind === 'section' ? <textarea aria-label={t.draftText} disabled={pending} rows={10}
    value={draft.value} onChange={e => setDraft({...draft,value:e.target.value})} />
    : draft.key === 'status' ? <p>{draft.value}</p>
    : draft.key === 'priority' && priorities?.length ? <label>{t.priority}
     <select disabled={pending} value={String(draft.value ?? '')} onChange={e => setDraft({...draft,value:e.target.value})}>
      {!priorities.includes(draft.value) && <option value={draft.value || ''}>{draft.value || t.select}</option>}
      <PriorityOptions priorities={priorities} />
     </select></label>
    : <label>{arrayFields.has(draft.key) ? t.onePerLine : labels[draft.key]}
     <textarea disabled={pending} rows={arrayFields.has(draft.key) ? 4 : 2}
      value={Array.isArray(draft.value) ? draft.value.join('\n') : draft.value ?? ''}
      onChange={e => setDraft({...draft,value:arrayFields.has(draft.key) ? e.target.value.split('\n') : e.target.value})} />
    </label>}
   {conflict && <div className="error" role="alert">
    <b>{t.taskConflict}</b>
    {changes.map(d => {
     const current = (d.kind === 'field' ? conflict.fields[d.key] : conflict.sections[d.key]) ?? null;
     const author = fieldAuthor(conflict, d.key, current);
     return <div key={d.key}>
     <strong>{labels[d.key] ?? d.key}</strong>
     <small>{t.currentValue}</small><pre>{readable(current)}</pre>
     <small>{author ? (author.matches ? t.authorOfEdit : t.lastKnownAuthor) + ': ' + author.actor : t.unknownAuthor}</small>
     <small>{t.yourValue}{actor.trim() && ' · ' + actor.trim()}</small><pre>{readable(d.value)}</pre>
    </div>;})}
    <button onClick={confirmConflict}>{t.applyDraft}</button>
   </div>}
   <button disabled={pending || !actor.trim() || !!conflict} onClick={save}>{t.save}</button>
   <button disabled={pending} onClick={cancel}>{t.discard}</button>
  </div>}
 </>;
}

import type { Task } from './views';
import { useBoardLocale } from './locales/board';
import { en } from './locales/en/task-metadata';
import { ru } from './locales/ru/task-metadata';
import './task-metadata.css';
import {portableAttribution} from './task-attribution';

const messages = {en, ru};

export function fieldStrings(value: unknown): string[] {
 const items = Array.isArray(value) ? value : [value];
 return items.filter((item): item is string => typeof item === 'string' && !!item.trim());
}

function priorityLabel(value: string, copy: typeof en) {
 const key = value.trim().toLowerCase();
 return Object.hasOwn(copy.priorities, key) ? copy.priorities[key as keyof typeof copy.priorities] : value;
}

export function PriorityOptions({priorities}: {priorities: string[]}) {
 const copy = messages[useBoardLocale()];
 return <>{priorities.map(value => <option key={value} value={value}>{priorityLabel(value, copy)}</option>)}</>;
}

export function Priority({value}: {value: string}) {
 const copy = messages[useBoardLocale()];
 const label = priorityLabel(value, copy);
 return <span className="chip priority-chip" data-priority={value.trim().toLowerCase()} aria-label={copy.priority + ': ' + label} title={copy.priority + ': ' + label}>{label}</span>;
}

export function CardAssignees({task}: {task: Task}) {
 const copy = messages[useBoardLocale()];
 const names = fieldStrings(task.fields.assignee).join(', ');
 return <small className="card-assignees">{copy.assigned} · {names || copy.unassigned}</small>;
}

export function TaskPeople({task,portable=false}: {task: Task;portable?:boolean}) {
 const copy = messages[useBoardLocale()];
 const assigned = fieldStrings(task.fields.assignee);
 const designated = fieldStrings(task.fields.coordinator);
 const coordinators = designated.length ? designated : assigned.filter(name => name.toLowerCase() === '@coordinator');
 const created = task.history.find(event => Array.isArray(event?.changes) && event.changes.some((change: {field?: string; before?: unknown; after?: unknown}) =>
  change?.field === 'created' && change.before === null && (change.after === task.publicId || change.after === task.id)));
 const edited = [...task.history].reverse().find(event => Array.isArray(event?.changes) && event.changes.some((change: {field?: string}) => change?.field && change.field !== 'created'));
 const reporter = fieldStrings(task.fields.reporter);
 const attribution = portable ? portableAttribution(task.sections['implementation notes']) : undefined;
 return <section className="task-people"><h3>{copy.people}</h3><dl>
  <dt>{copy.assigned}</dt><dd>{assigned.join(', ') || copy.unassigned}</dd>
  <dt>{copy.coordinator}</dt><dd>{(portable ? attribution?.coordinator || designated.join(', ') : coordinators.join(', ')) || copy.coordinatorMissing}</dd>
  <dt>{copy.creator}</dt><dd>{(portable ? attribution?.creator : created?.actor) || copy.unknown}</dd>
  {reporter.length > 0 && <><dt>{copy.reporter}</dt><dd>{reporter.join(', ')}</dd></>}
  {edited && <><dt>{copy.editor}</dt><dd>{edited.actor || copy.unknown}</dd></>}
 </dl></section>;
}

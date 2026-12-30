import { CardAssignees, fieldStrings, Priority } from './task-metadata';
import { useBoardCopy } from './locales/board';
import { ProjectBadge, type ProjectMap } from './project-badge';
import './overview.css';
export type Task = {
 id: string; publicId: string; title: string; status: string; module: string; path: string;
 revision: string; parent: string; storage: string; body: string; fields: Record<string, any>;
 sections: Record<string, string>; errors: string[]; history: any[]; progress: { done: number; total: number };
};

export function tone(status: string) {
 const tones: Record<string, string> = { Backlog: 'backlog', 'To Do': 'todo', 'In Progress': 'progress', Blocked: 'blocked', Done: 'done' };
 return tones[status] ?? 'other';
}

function storageLabel(storage: string, labels: Record<string, string>) {
 return Object.hasOwn(labels, storage) ? labels[storage] : storage;
}

export function Status({ status }: { status: string }) {
 const copy = useBoardCopy();
 return <span className="chip status-chip" data-tone={tone(status)}>{status || copy.noStatus}</span>;
}

function isExternalBlocker(task: Task) {
 return task.status === 'Blocked' && fieldStrings(task.fields.labels).includes('blocked-external');
}

function ExternalBlocker({ task }: { task: Task }) {
 const copy = useBoardCopy();
 const lines = (task.sections['implementation notes'] ?? '').split(/\r?\n/).filter(line => /^External blocker:/.test(line));
 const reason = lines.length === 1 ? lines[0].match(/^External blocker: (\S.*)$/)?.[1].trim() : undefined;
 return <>
  <span className="chip external-blocker-chip">{copy.externalDependency}</span>
  {reason && <span className="external-blocker-reason">{reason}</span>}
 </>;
}

export function Tags({ task }: { task: Task }) {
 const external = isExternalBlocker(task);
 return <span className="chips">
  {fieldStrings(task.fields.priority).map(p => <Priority key={'priority-' + p} value={p} />)}
  {fieldStrings(task.fields.labels).map(label => external && label === 'blocked-external'
   ? <ExternalBlocker task={task} key={label} />
   : <span className="chip label-chip" key={label}>{label}</span>)}
 </span>;
}

function Checks({ task }: { task: Task }) {
 const copy = useBoardCopy();
 const { done, total } = task.progress;
 return total ? <span className="task-meta" title={copy.checklistTitle}>
  <progress className="check-progress" max={total} value={done} aria-label={copy.itemsChecked} />
  <span>{done}/{total}</span>
 </span> : <span className="task-meta">{copy.noChecklist}</span>;
}

type ViewsProps = { projects: ProjectMap; tasks: Task[]; selected: string; choose: (task: Task) => void };

export function Kanban({ projects, tasks, selected, choose, statuses, parentIds }: ViewsProps & { statuses: string[]; parentIds: Map<string, string> }) {
 const copy = useBoardCopy();
 return <div className="kanban">
  {statuses.map(status => {
   const column = tasks.filter(t => t.status === status);
   return <section className="column" key={status} data-tone={tone(status)}>
    <h2>{status || copy.noStatus}<span className="column-count">{column.length}</span></h2>
    {column.map(t => <button className={'task ' + (selected === t.publicId ? 'selected' : '')} key={t.path} onClick={() => choose(t)} aria-pressed={selected === t.publicId} data-tone={tone(t.status)} data-external-blocker={isExternalBlocker(t) || undefined}>
     <span className="card-top"><span className="id">{t.publicId}</span><ProjectBadge projects={projects} project={t.module} /></span>
     <span className="task-title">{t.title}</span>
     <Tags task={t} />
     <CardAssignees task={t} />
     <Checks task={t} />
     {t.parent && <small>{copy.subtaskOf} {parentIds.get(t.parent) ?? t.parent}</small>}
     {t.storage !== 'active' && <small>{storageLabel(t.storage, copy.storage)}</small>}
    </button>)}
    {!column.length && <p className="column-empty">{copy.noCards}</p>}
   </section>;
  })}
 </div>;
}

export function TaskTable({ projects, tasks, selected, choose }: ViewsProps) {
 const copy = useBoardCopy();
 if (!tasks.length) return <p className="empty-state">{copy.emptySelection}</p>;
 return <div className="table-scroll"><table className="task-table" aria-label={copy.taskTable}>
  <thead><tr>{[copy.task, copy.status, copy.priorityAndLabels, copy.assignees, copy.checklist].map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
  <tbody>{tasks.map(t => <tr key={t.path} className={selected === t.publicId ? 'selected' : ''} data-external-blocker={isExternalBlocker(t) || undefined}>
   <td><button className="table-open" aria-pressed={selected === t.publicId} onClick={() => choose(t)}><span className="id">{t.publicId}</span><strong>{t.title}</strong></button><ProjectBadge projects={projects} project={t.module} />{t.storage !== 'active' && <small>{storageLabel(t.storage, copy.storage)}</small>}</td>
   <td><Status status={t.status} /></td><td><Tags task={t} /></td>
   <td>{fieldStrings(t.fields.assignee).join(', ') || copy.unassigned}</td><td><Checks task={t} /></td>
  </tr>)}</tbody>
 </table></div>;
}

function isDoneStatus(status: string) {
 return /^(Done|Complete)$/i.test(status.trim());
}

function OverviewBar({ count, total }: { count: number; total: number }) {
 return <span className="overview-track" aria-hidden="true">
  <span style={{ width: `${total ? 100 * count / total : 0}%` }} />
 </span>;
}

export function Overview({ tasks, statuses, openStatus, openTask }: { tasks: Task[]; statuses: string[]; openStatus: (status: string) => void; openTask: (t: Task) => void }) {
 const copy = useBoardCopy();
 const counts = new Map(statuses.map(status => [status, 0]));
 const blocked: Task[] = [];
 let done = 0, checked = 0, checklistItems = 0;
 for (const task of tasks) {
  counts.set(task.status, (counts.get(task.status) ?? 0) + 1);
  if (task.storage === 'completed' || isDoneStatus(task.status)) done++;
  if (task.status === 'Blocked' && task.storage === 'active') blocked.push(task);
  checked += task.progress.done;
  checklistItems += task.progress.total;
 }
 return <div className="planning-overview">
  <div className="overview-metrics">
   <section className="overview-card">
    <h2>{copy.filteredTaskCount}</h2>
    <strong className="overview-value">{tasks.length}</strong>
    <p>{copy.overviewScope}</p>
   </section>
   <section className="overview-card" data-tone="done">
    <h2>{copy.tasksComplete}</h2>
    <strong className="overview-value">{done}{tasks.length > 0 && <span> / {tasks.length}</span>}</strong>
    {tasks.length > 0 && <OverviewBar count={done} total={tasks.length} />}
    <p>{copy.overviewCompletion}</p>
   </section>
   <section className="overview-card">
    <h2>{copy.checksComplete}</h2>
    {checklistItems > 0 ? <>
     <strong className="overview-value">{checked}<span> / {checklistItems}</span></strong>
     <OverviewBar count={checked} total={checklistItems} />
     <p>{copy.checklistTitle}</p>
    </> : <p>{copy.overviewNoChecklist}</p>}
   </section>
  </div>
  <div className="overview-panels">
   <section className="overview-card">
    <h2>{copy.byStatus}</h2>
    <p>{tasks.length ? copy.overviewStatusHelp : copy.emptySelection}</p>
    {tasks.length > 0 && <ul className="overview-list">
     {[...counts].map(([status, count]) => <li key={status}>
      <button type="button" className="overview-status-row" data-tone={isDoneStatus(status) ? 'done' : tone(status)} onClick={() => openStatus(status)} aria-label={copy.openStatus(status || copy.noStatus, count)}>
       <span className="overview-status-label">{status || copy.noStatus}</span>
       <OverviewBar count={count} total={tasks.length} />
       <strong>{count}</strong>
       <span className="overview-arrow" aria-hidden="true">›</span>
      </button>
     </li>)}
    </ul>}
   </section>
   <section className="overview-card" data-tone="blocked">
    <h2>{copy.blockedTasks} <span className="overview-count">{blocked.length}</span></h2>
    <p>{blocked.length ? copy.overviewBlockedHelp : copy.noBlocked}</p>
    {blocked.length > 0 && <ul className="overview-list">
     {blocked.map(t => {
      const blockerNote = t.sections['implementation notes']?.match(/Child blocker:.*/)?.[0];
      return <li key={t.path}>
       <button type="button" className="overview-blocked-row" data-external-blocker={isExternalBlocker(t) || undefined} onClick={() => openTask(t)}>
        <span className="overview-blocked-task">
         <span className="id">{t.publicId}</span>
         <strong>{t.title}</strong>
         {isExternalBlocker(t) && <span className="chips"><ExternalBlocker task={t} /></span>}
         {blockerNote && <small>{blockerNote}</small>}
        </span>
        <span className="overview-arrow" aria-hidden="true">›</span>
       </button>
      </li>;
     })}
    </ul>}
   </section>
  </div>
 </div>;
}

import { CardAssignees, fieldStrings, Priority } from './task-metadata';
import { useBoardCopy } from './locales/board';
import { ProjectBadge, type ProjectMap } from './project-badge';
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

export function Tags({ task }: { task: Task }) {
 return <span className="chips">
  {fieldStrings(task.fields.priority).map(p => <Priority key={'priority-' + p} value={p} />)}
  {fieldStrings(task.fields.labels).map(label => <span className="chip label-chip" key={label}>{label}</span>)}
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
    {column.map(t => <button className={'task ' + (selected === t.publicId ? 'selected' : '')} key={t.path} onClick={() => choose(t)} aria-pressed={selected === t.publicId} data-tone={tone(t.status)}>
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
  <tbody>{tasks.map(t => <tr key={t.path} className={selected === t.publicId ? 'selected' : ''}>
   <td><button className="table-open" aria-pressed={selected === t.publicId} onClick={() => choose(t)}><span className="id">{t.publicId}</span><strong>{t.title}</strong></button><ProjectBadge projects={projects} project={t.module} />{t.storage !== 'active' && <small>{storageLabel(t.storage, copy.storage)}</small>}</td>
   <td><Status status={t.status} /></td><td><Tags task={t} /></td>
   <td>{fieldStrings(t.fields.assignee).join(', ') || copy.unassigned}</td><td><Checks task={t} /></td>
  </tr>)}</tbody>
 </table></div>;
}

export function Overview({ tasks, statuses, openStatus, openTask }: { tasks: Task[]; statuses: string[]; openStatus: (status: string) => void; openTask: (t: Task) => void }) {
 const copy = useBoardCopy();
 const blocked = tasks.filter(t => t.status === 'Blocked');
 const counts = statuses.map(status => ({ status, count: tasks.filter(t => t.status === status).length }));
 const max = Math.max(1, ...counts.map(c => c.count));
 const done = tasks.reduce((sum, t) => sum + t.progress.done, 0);
 const total = tasks.reduce((sum, t) => sum + t.progress.total, 0);
 return <>
  <div className="metrics">
   <div><span>{copy.filteredTaskCount}</span><strong>{tasks.length}</strong></div>
   <div data-tone="blocked"><span>{copy.blocked}</span><strong>{blocked.length}</strong></div>
   <div><span>{copy.checksComplete}</span><strong>{done}/{total}</strong></div>
  </div>
  <section className="overview-chart"><h2>{copy.byStatus}</h2>
   {counts.map(({status, count}) => <button className="chart-row" data-tone={tone(status)} key={status} onClick={() => openStatus(status)} aria-label={copy.openStatus(status || copy.noStatus,count)}>
    <span>{status || copy.noStatus}</span><span className="chart-track" aria-hidden="true"><span className="chart-fill" style={{width: (100 * count / max) + '%'}} /></span><strong>{count}</strong>
   </button>)}
  </section>
  <h2 className="section-heading">{copy.blockedTasks}</h2><div className="attention">
   {blocked.map(t => <button key={t.path} onClick={() => openTask(t)}><span className="id">{t.publicId}</span><strong>{t.title}</strong>{t.sections['implementation notes']?.match(/Child blocker:.*/)?.[0] && <small>{t.sections['implementation notes'].match(/Child blocker:.*/)?.[0]}</small>}</button>)}
   {!blocked.length && <p className="empty-state">{copy.noBlocked}</p>}
  </div>
 </>;
}

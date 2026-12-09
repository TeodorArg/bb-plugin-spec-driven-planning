import { useEffect, useMemo, useState } from 'react';
import { milestoneIndex, milestoneSourceFiles, type MilestoneState, type PlanningRecord, type SourceFile } from './milestone-model';
import { milestones as en } from './locales/en/milestones';
import { milestones as ru } from './locales/ru/milestones';
import { useBoardLocale } from './locales/board';
import { Status, type Task } from './views';
import './milestone-explorer.css';

type Kind = 'milestones' | 'docs' | 'decisions';
type Props = {
  records: PlanningRecord[]; tasks: Task[]; specs?: SourceFile[]; query: string; selectedPath?: string;
  visibleModules?: readonly string[];
  onRecord: (record: PlanningRecord, reveal?: boolean) => void; onTask: (task: Task) => void; onSpec?: (spec: SourceFile) => void;
};

const kinds: Kind[] = ['milestones', 'docs', 'decisions'];
const milestoneStates: MilestoneState[] = ['active', 'completed', 'archived'];
const noSpecs: SourceFile[] = [];

export function MilestoneExplorer({records, tasks, specs = noSpecs, query, selectedPath, visibleModules, onRecord, onTask, onSpec}: Props) {
  const copy = useBoardLocale() === 'ru' ? ru : en;
  const [kind, setKind] = useState<Kind>('milestones');
  const [state, setState] = useState<MilestoneState>('active');
  const [map, setMap] = useState(false);
  const {nodes, unresolved} = useMemo(() => milestoneIndex(records, tasks, visibleModules), [records, tasks, visibleModules]);
  const selected = records.find(record => record.path === selectedPath);
  const selectedKind = selected?.kind;
  const selectedState = nodes.find(node => node.record.path === selectedPath)?.state;
  useEffect(() => {
    if (kinds.includes(selectedKind as Kind)) {
      setKind(selectedKind as Kind);
      if (selectedState) setState(selectedState);
    }
  }, [selectedPath, selectedKind, selectedState]);
  const needle = query.toLowerCase().trim();
  const matches = (record: PlanningRecord) => !needle || [record.title, record.path, record.raw].some(value => value?.toLowerCase().includes(needle));
  const shown = nodes.filter(n => n.state === state && matches(n.record));
  const documents = records.filter(r => r.kind === kind && matches(r));
  const focus = shown.find(n => n.record.path === selectedPath) || shown[0];
  const sources = map && focus && onSpec ? milestoneSourceFiles(focus.record, specs) : [];
  const groups = new Map<string, Task[]>();
  if (focus && map) for (const task of focus.tasks) {
    const status = task.status || '';
    const items = groups.get(status) || [];
    items.push(task);
    groups.set(status, items);
  }
  return <section className="milestone-explorer">
    <div className="milestone-switch">{kinds.map(key => <button key={key} aria-pressed={key === kind} onClick={() => setKind(key)}>{copy[key]}</button>)}</div>
    {kind === 'milestones' ? <>
      <p className="milestone-help">{copy.help}</p>
      <div className="milestone-controls">
        <div role="group" aria-label={copy.view} className="milestone-switch">
          <button aria-pressed={!map} onClick={() => setMap(false)}>{copy.list}</button>
          <button aria-pressed={map} onClick={() => setMap(true)}>{copy.map}</button>
        </div>
        <label>{copy.state}<select value={state} onChange={event => setState(event.target.value as MilestoneState)}>
          {milestoneStates.map(key => <option key={key} value={key}>{copy[key]} ({nodes.filter(n => n.state === key).length})</option>)}
        </select></label>
      </div>
      {!focus ? <p>{copy.none}</p> : map ? <div className="milestone-map">
        <label>{copy.select}<select value={focus.record.path} onChange={event => {const item = shown.find(n => n.record.path === event.target.value); if (item) onRecord(item.record);}}>
          {shown.map(n => <option key={n.record.path} value={n.record.path}>{n.id} {n.record.title}</option>)}
        </select></label>
        <div className="milestone-root"><small>{focus.id}</small><h3>{focus.record.title}</h3>{focus.summary && <p>{focus.summary}</p>}
          <button onClick={() => onRecord(focus.record, true)}>{copy.open}</button>
        </div>
        <h3>{copy.tasks} ({focus.tasks.length})</h3>
        {!focus.tasks.length && <p>{copy.empty}</p>}
        <div className="milestone-branches">{Array.from(groups, ([status, items]) => <section key={status}>
          <h3><Status status={status} /> <small>{items.length}</small></h3>
          <ul>{items.map(task => <li key={task.path}><button onClick={() => onTask(task)}><small>{task.publicId || task.id}</small>{task.title}</button></li>)}</ul>
        </section>)}</div>
        {sources.length > 0 && onSpec && <div className="milestone-sources"><h3>{copy.sources}</h3>{sources.map(s => <button key={s.path} onClick={() => onSpec(s)}>{s.path}</button>)}</div>}
      </div> : <div className="milestone-list">{shown.map(n => (
        <button key={n.record.path} aria-pressed={n.record.path === selectedPath} onClick={() => onRecord(n.record, true)}>
          <small>{n.id}</small><strong>{n.record.title}</strong>{n.summary && <span className="milestone-summary">{n.summary}</span>}
          <small>{copy.tasks} · {n.tasks.length}{n.total > 0 && <> · {copy.done} {n.done}/{n.total}</>}</small>
        </button>
      ))}</div>}
      {unresolved > 0 && <small>{copy.unresolved} · {unresolved}</small>}
    </> : <div className="milestone-list">{!documents.length && <p>{copy.none}</p>}{documents.map(r => <button key={r.path} aria-pressed={r.path === selectedPath} onClick={() => onRecord(r)}>
      <strong>{r.title}</strong><small>{r.path}</small></button>)}</div>}
  </section>;
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { useBbNavigate, useRealtime, useRpc } from '@get-bb/plugin-sdk/app';
import type { sourceRpc, SourceCatalog, SourceConnection } from './sources';
import './SourcePicker.css';
import { projectText } from './locales/projects';
import { boardChoices, groupChoices } from './board-navigation';
import { ProjectBadge, type ProjectMap } from './project-badge';

type Focus = {projectId:string; name:string};
type PickerProps = {showRussian?:boolean; settingsOnly?:boolean; scopeId?:string; appearances?:ProjectMap; selected?:string; onSelect?:(root:string,focus?:Focus)=>void; canChange?:()=>boolean};

export function SourcePicker({selected = '',onSelect,canChange,scopeId,appearances={},showRussian = false,settingsOnly = false}:PickerProps) {
  const text = projectText(showRussian);
  const rpc = useRpc<typeof sourceRpc>();
  const navigate=useBbNavigate();
  const [data,setData] = useState<SourceCatalog | null>(null);
  const [draft,setDraft] = useState<SourceConnection[]>([]);
  const [navigationSources,setNavigationSources]=useState<string[]>([]);
  const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [saved,setSaved] = useState(false);
  const [error,setError] = useState('');
  const refresh = useCallback(async () => {
    try {
      const next = await rpc.call('sources_list');
      setData(next); setDraft(next.connections); setNavigationSources(next.navigationSources); setError(''); setSaved(false);
      if (!next.primaryRoot && !next.connections.length) setOpen(true);
    } catch (e) { setError(String(e)); }
  },[rpc]);
  useEffect(() => { void refresh(); },[refresh]);

  useRealtime('sources-changed', () => { if (!open && !settingsOnly) void refresh(); });

  const notified = useRef('');
  useEffect(() => {
    if (!data || !selected) return;
    const project = data.projects.find(p => p.root === selected);
    const connection = data.connections.find(c => c.sourceId === project?.id);
    const focus = project && connection?.boardSourceId ? {projectId:project.projectId, name:project.name} : undefined;
    const key = JSON.stringify([selected,focus]);
    if (notified.current !== key && (focus || notified.current)) {
      notified.current = key;
      onSelect?.(selected,focus);
    }
  },[selected,data,onSelect]);

  if (!data) return <section className="source-picker">{error && <p role="alert">{error} <button onClick={refresh}>{text.retry}</button></p>}</section>;
  const {projects,primaryRoot} = data;
  const findProject = (id:string | null) => projects.find(p => p.id === id);
  const primary = projects.find(p => p.primary);
  const primaryName = primary?.name ?? primaryRoot.split('/').filter(Boolean).pop() ?? text.primary;
  const nameOf = (id:string) => id === '@primary' ? primaryName : findProject(id)?.name ?? text.disconnected;
  const boards = draft.filter(c => !c.boardSourceId && findProject(c.sourceId));
  const resolveOptions = (snapshot:SourceCatalog) => scopeId ? groupChoices(snapshot,scopeId) : boardChoices(snapshot);
  const options = resolveOptions(data);
  const current = selected ? options.find(p => p.root === selected) : options.find(p => !p.board);
  function choose(root:string) {
    if (canChange && !canChange()) return;
    const item = options.find(p => p.root === root);
    if (!item) return;
    onSelect?.(root,item?.board ? {projectId:item.projectId,name:item.name} : undefined);
  }
  function update(id:string,target:string | null) {
    setSaved(false);
    if (target!=='') setNavigationSources(previous=>previous.filter(source=>source!==id));
    setDraft(prev => {
      const updated = prev.filter(c => c.sourceId !== id);
      if (target !== null) updated.push({sourceId:id,boardSourceId:target || null});
      return updated;
    });
  }
  async function save() {
    if (!data || (canChange && !canChange())) return;
    setBusy(true); setError('');
    try {
      const next = await rpc.call('sources_set',{connections:draft,navigationSources,expectedRevision:data.revision});
      setData(next); setDraft(next.connections); setNavigationSources(next.navigationSources); setOpen(false); setSaved(true);
      const choices = resolveOptions(next);
      const active = choices.find(p => p.root === current?.root) ?? (!scopeId ? choices.find(p => !p.board) : undefined);
      onSelect?.(active?.root || '',active?.board ? {projectId:active.projectId,name:active.name} : undefined);
    } catch(e) { setError(String(e)); } finally {setBusy(false);}
  }
  const navigationBoards=boardChoices({...data,connections:draft}).filter(choice=>!choice.board);
  const appearance=current && Object.values(appearances).find(value=>value.projectId===current.projectId);
  return <section className="source-picker" aria-label={text.sourceRegion}>
    {!settingsOnly && <div className="source-switch">
      {(current || selected) && <label>{text.source}<select value={selected || current?.root || ''} onChange={e => choose(e.target.value)}>
        {selected && !current && <option disabled value={selected}>{text.disconnected} · {selected}</option>}
        {options.map(opt => <option key={opt.root} value={opt.root}>{opt.name}{opt.board ? ' · '+text.usingBoard(nameOf(opt.board)) : ''} · {opt.root}</option>)}
      </select></label>}
      {appearance && <ProjectBadge projects={{[current!.projectId]:appearance}} project={current!.projectId} />}
      <button aria-expanded={scopeId ? undefined : open} onClick={() => { if (scopeId) { if (!canChange || canChange()) navigate.experimental_toSettings(); return; } if (!open) void refresh(); setOpen(!open); }}>{text.configure}</button>
    </div>}
    {!settingsOnly && current?.board && <small>{text.sharedFolder} <code>{current.board === '@primary' ? primaryRoot : findProject(current.board)?.root}</code></small>}
    {(!scopeId && open || settingsOnly) && <div className="source-settings">
      <h2>{text.heading}</h2>
      <p>{text.instructions}</p>
      {primaryRoot && <p>{text.primary} · <strong>{primaryName}</strong> <code>{primaryRoot}</code></p>}
      {!projects.some(p => !p.primary) && <p>{text.noProjects}</p>}
      {projects.filter(p => !p.primary).map(p => {
        const c = draft.find(entry => entry.sourceId === p.id);
        const children = draft.some(entry => entry.boardSourceId === p.id);
        return <div key={p.id} className="source-setting-row">
          <label><input type="checkbox" checked={!!c} disabled={busy || children} onChange={e => update(p.id,e.target.checked ? '' : null)}/>
            <span><strong>{p.name}</strong><code>{p.root}</code></span>
          </label>
          {c && <label>{text.boardForProject}<select value={c.boardSourceId || ''} disabled={busy || children} onChange={e => update(p.id,e.target.value)}>
            <option value="">{text.own}</option>
            {primaryRoot && <option value="@primary">{primaryName} · {text.mainSuffix}</option>}
            {boards.filter(b => b.sourceId !== p.id).map(b => <option key={b.sourceId} value={b.sourceId}>{findProject(b.sourceId)?.name} · {findProject(b.sourceId)?.root}</option>)}
          </select></label>}
          {children && <small>{text.sharedByChildren}</small>}
        </div>;
      })}
      {draft.filter(c => !findProject(c.sourceId)).map(c => <label key={c.sourceId}><input type="checkbox" checked onChange={() => update(c.sourceId,null)} />{text.unavailable}</label>)}
      <h3>{text.navigationHeading}</h3><p>{text.navigationHelp}</p>
      {navigationBoards.map(board=><label key={board.id}><input type="checkbox" checked={navigationSources.includes(board.id)} disabled={busy || board.id==='@primary'} onChange={event=>{setSaved(false);setNavigationSources(previous=>event.target.checked ? [...previous,board.id] : previous.filter(id=>id!==board.id));}}/>{board.name}</label>)}
      <div className="source-actions"><button disabled={busy || JSON.stringify(draft) === JSON.stringify(data.connections) && JSON.stringify(navigationSources)===JSON.stringify(data.navigationSources)} onClick={save}>{text.save}</button><button disabled={busy} onClick={refresh}>{text.refresh}</button></div>
    </div>}
    {saved && settingsOnly && <p role="status">{text.saved}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

import {useMemo, useState} from 'react';
import en from './locales/en/specs';
import ru from './locales/ru/specs';
import {groupSpecs, matchesGroup, relatedGroups, type SpecFile, type SpecGroup, type SpecKind} from './spec-model';
import './spec-explorer.css';

type Props = { specs: SpecFile[]; query: string; onClearSearch?: () => void; selectedPath?: string; showRussian?: boolean; onSelect: (file: SpecFile) => void };
const kinds: SpecKind[] = ['active','canonical','archive','other'];
const pageSize = 25;

export function SpecExplorer({specs, query, onClearSearch, selectedPath, showRussian, onSelect}: Props) {
  const t = showRussian ? ru : en;
  const [map, setMap] = useState(true);
  const [category, setCategory] = useState<SpecKind>();
  const [page, setPage] = useState(1);
  const groups = useMemo(() => groupSpecs(specs), [specs]);
  const matches = useMemo(() => groups.filter(group => matchesGroup(group, query)), [groups, query]);
  const counts = Object.fromEntries(kinds.map(kind => [kind, matches.filter(g => g.kind === kind).length]));
  const selectedGroup = groups.find(group => group.docs.some(doc => doc.file.path === selectedPath));
  const kind = category && counts[category] ? category : selectedGroup && counts[selectedGroup.kind] ? selectedGroup.kind : kinds.find(k => counts[k]) ?? 'active';
  const choices = matches.filter(group => group.kind === kind);
  const current = choices.find(group => group === selectedGroup) ?? (map ? choices[0] : undefined);
  const limit = Math.max(page * pageSize, current ? choices.indexOf(current) + 1 : 0);
  const name = (g: SpecGroup) => g.name.replaceAll('-', ' ') || t.otherName;
  const open = (group: SpecGroup) => {
    if (!matches.includes(group)) onClearSearch?.();
    setCategory(group.kind);
    onSelect(group.docs[0].file);
  };
  const docNodes = (group: SpecGroup) => group.docs.map(({file, role, capability}) =>
    <button type="button" className="sp-node" data-role={role} key={file.path} title={file.path} aria-current={selectedPath === file.path ? 'true' : undefined} onClick={() => onSelect(file)}>
      <span>{t.roles[role]}</span><small>{capability || file.path.split('/').pop()}</small>
    </button>);
  const related = current ? relatedGroups(current, groups) : [];
  return <section className="spec-explorer" aria-label={t.title}>
    <header className="sp-head"><strong>{t.title}</strong><div className="sp-toggle">
      {[false, true].map(value => <button type="button" key={String(value)} aria-pressed={map === value} onClick={() => setMap(value)}>{value ? t.map : t.list}</button>)}
    </div></header>
    {!matches.length ? <p>{query ? t.noMatches : t.empty}</p> : <>
      <label className="sp-select">{t.collection}<select value={kind} onChange={e => {setCategory(e.target.value as SpecKind); setPage(1);}}>
        {kinds.filter(k => counts[k]).map(k => <option value={k} key={k}>{t[k]} ({counts[k]})</option>)}
      </select></label>
      <p className="sp-hint">{t.hints[kind]}</p>
      {map && <label className="sp-select">{t.item}<select value={current?.id ?? ''} onChange={e => { const g = choices.find(x => x.id === e.target.value); if (g) open(g); }}>
        <option value="" disabled>{t.item}</option>
        {choices.map(group => <option key={group.id} value={group.id}>{name(group)}{group.date && ' · ' + group.date}</option>)}
      </select></label>}
      {!map && <div className="sp-groups">
        {choices.slice(0, limit).map(group => <div key={group.id} className="sp-group">
          <button type="button" className="sp-entry" aria-expanded={current === group} onClick={() => open(group)}>
            <strong>{name(group)}</strong><small>{group.date && group.date + ' · '}{t.files} {group.docs.length}</small>
          </button>
          {!map && group === current && <div className="sp-docs">{docNodes(group)}</div>}
        </div>)}
        {choices.length > limit && <button type="button" onClick={() => setPage(Math.ceil(limit / pageSize) + 1)}>{t.more}</button>}
      </div>}
      {current && <div className="sp-detail">
        {map && <h3>{name(current)}</h3>}
        {current.date && <p className="sp-meta">{t.date} <time dateTime={current.date}>{current.date}</time></p>}
        {current.purpose && <details className="sp-purpose" open><summary>{current.kind === 'canonical' ? t.purpose : t.why}</summary><p>{current.purpose}</p></details>}
        {current.progress && <div className="sp-progress"><span>{t.checked} <b>{current.progress.checked}/{current.progress.total}</b></span>
          <progress aria-label={t.checked} value={current.progress.checked} max={current.progress.total}/></div>}
        {map && <div className="sp-branches"><section><h4>{t.files}</h4><div className="sp-docs">{docNodes(current)}</div></section>
          {current.kind !== 'other' && <section><h4>{current.kind === 'canonical' ? t.links : t.specs}</h4>
            {related.length ? <div className="sp-docs">{related.map(group => <button type="button" className="sp-node" data-role={group.kind} key={group.id} onClick={() => open(group)}>
              <span>{name(group)}</span><small>{t[group.kind]} {group.date}</small>
            </button>)}</div> : <p className="sp-hint">{t.noLinks}</p>}</section>}
        </div>}
      </div>}
    </>}
  </section>;
}

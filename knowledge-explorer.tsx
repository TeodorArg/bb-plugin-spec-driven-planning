import { useCallback, useEffect, useId, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Markdown, useRealtime, useRpc } from '@get-bb/plugin-sdk/app';
import { boardChoices } from './board-navigation';
import { KnowledgeGraph } from './knowledge-graph';
import { describeKnowledgeLink, type GraphLink } from './knowledge-graph-layout';
import { buildKnowledge, knowledgeLinks, projectScopeKnowledge, searchKnowledge, type KnowledgeDocument, type KnowledgeEdge, type KnowledgeKind, type KnowledgeNode } from './knowledge-model';
import type { sourceRpc } from './sources';
import { useBoardLocale } from './locales/board';
import { knowledge as en } from './locales/en/knowledge';
import enSpecs from './locales/en/specs';
import { knowledge as ru } from './locales/ru/knowledge';
import ruSpecs from './locales/ru/specs';
import './knowledge-explorer.css';

const kinds = Object.keys(en.types) as KnowledgeKind[];

export function useKnowledgeCopy() {
  return useBoardLocale() === 'ru' ? ru : en;
}

type Props = Parameters<typeof buildKnowledge>[0] & {
  root: string;
  initialId?: string;
  projectModules?: readonly string[];
  onOpenBoardRecord?: (path: string) => void;
  sourceLink: (path: string) => ReactNode;
  documentContext: (path: string) => ComponentProps<typeof Markdown>['experimental_document'];
};

function useSourceId(root: string) {
  const rpc = useRpc<typeof sourceRpc>();
  const [source, setSource] = useState<{root: string; id?: string}>();
  const revision = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++revision.current;
    try {
      const catalog = await rpc.call('sources_list');
      const id = boardChoices(catalog).find(choice => !choice.board && choice.root === root && choice.id !== '@primary')?.id;
      if (revision.current === request) setSource({root, id});
    } catch {
      if (revision.current === request) setSource({root});
    }
  }, [rpc, root]);
  useEffect(() => {
    void refresh();
    return () => { revision.current++; };
  }, [refresh]);
  useRealtime('sources-changed', () => void refresh());
  return source?.root === root ? source.id : undefined;
}

function recordAddress(sourceId: string, path: string) {
  if (!['http:', 'https:'].includes(window.location.protocol)) return undefined;
  // Explorer recognizes HTTP(S) links and treats bare parentheses as punctuation.
  const encodedPath = encodeURIComponent(path).replaceAll('(', '%28').replaceAll(')', '%29');
  return new URL(`/plugins/spec-driven-planning/board/record/${sourceId}/${encodedPath}`, window.location.origin).href;
}

export function KnowledgeExplorer(props: Props) {
  const scope = props.projectModules && JSON.stringify([...props.projectModules].sort());
  return <KnowledgeWorkspace {...props} scope={scope} key={JSON.stringify([props.root, scope, props.initialId])} />;
}

function KnowledgeWorkspace({root, tasks, records, specs, scope, initialId, onOpenBoardRecord, sourceLink, documentContext}: Props & {scope?: string}) {
  const t = useKnowledgeCopy();
  const locale = useBoardLocale();
  const roles = locale === 'ru' ? ruSpecs.roles : enSpecs.roles;
  const resultsHeadingId = useId();
  const selectionHeadingId = useId();
  const linksHeadingId = useId();
  const sourceId = useSourceId(root);
  const board = useMemo(() => buildKnowledge({tasks, records, specs}), [tasks, records, specs]);
  const graph = useMemo(() => scope === undefined ? board : projectScopeKnowledge(board, JSON.parse(scope)), [board, scope]);
  const nodes = useMemo(() => [...graph.nodes.values()], [graph]);
  const counts = useMemo(() => {
    const result = new Map<KnowledgeKind, number>();
    for (const node of nodes) result.set(node.kind, (result.get(node.kind) ?? 0) + 1);
    return result;
  }, [nodes]);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<KnowledgeKind>();
  const [page, setPage] = useState(0);
  const [mode, setMode] = useState<'graph' | 'list'>('graph');
  const [selection, setSelection] = useState(initialId);
  const [linkTarget, setLinkTarget] = useState<string>();
  const [copyState, setCopyState] = useState<{url: string; copied: boolean}>();
  const workspace = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const selectionHeading = useRef<HTMLHeadingElement>(null);
  const linksHeading = useRef<HTMLHeadingElement>(null);
  const focusSelection = useRef(false);
  const visibleNodes = useMemo(() => kind ? nodes.filter(node => node.kind === kind) : nodes, [kind, nodes]);
  const visibleEdges = useMemo(() => kind ? graph.edges.filter(edge =>
    graph.nodes.get(edge.from)?.kind === kind && graph.nodes.get(edge.to)?.kind === kind) : graph.edges, [graph, kind]);
  const needle = query.trim();
  const showResults = mode === 'list' || !!needle;
  const hits = useMemo(() => showResults ? searchKnowledge(graph, needle) : [], [graph, needle, showResults]);
  const visibleHits = useMemo(() => kind ? hits.filter(({node}) => node.kind === kind) : hits, [hits, kind]);
  const pageSize = mode === 'graph' ? 6 : 24;
  const pages = Math.ceil(visibleHits.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, pages - 1));
  const node = selection ? graph.nodes.get(graph.aliases.get(selection) ?? selection) : undefined;
  const document = node?.documents.find(file => file.path === selection) ?? (selection === node?.id ? node?.documents[0] : undefined);
  const selected = document ? node : undefined;
  const url = document && sourceId && recordAddress(sourceId, document.path);
  const links = useMemo(() => selected
    ? knowledgeLinks(graph, selected.id).map(link => describeKnowledgeLink(selected.id, link))
    : [], [graph, selected]);
  const target = linkTarget ? graph.nodes.get(linkTarget) : undefined;
  const shownLinks = target ? links.filter(link => link.node === target) : links;
  const label = useCallback((node: KnowledgeNode) => t.types[node.kind], [t]);
  const graphLinkName = useCallback((edge: KnowledgeEdge, incoming = false) => t.relations[edge.kind][incoming ? 1 : 0], [t]);

  useEffect(() => {
    if (focusSelection.current) {
      focusSelection.current = false;
      selectionHeading.current?.focus();
    }
  }, [selection]);

  useEffect(() => {
    if (linkTarget) linksHeading.current?.focus();
  }, [linkTarget]);

  function choose(path?: string) {
    setSelection(path);
    setLinkTarget(undefined);
    setCopyState(undefined);
  }

  function inspect(path: string) {
    if (mode === 'list' || (workspace.current?.clientWidth ?? 0) < 880) {
      if (selection === path) selectionHeading.current?.focus();
      else focusSelection.current = true;
    }
    choose(path);
  }

  function inspectNode(id: string) {
    if (id === selected?.id) {
      setLinkTarget(undefined);
      return;
    }
    const destinations = new Set(links.filter(link => link.node.id === id).map(link => link.path));
    if (destinations.size > 1) {
      setLinkTarget(id);
      return;
    }
    inspect(destinations.values().next().value ?? id);
  }

  function chooseFilter(next: KnowledgeKind | undefined) {
    setKind(next);
    setPage(0);
    setLinkTarget(undefined);
    if (next && selected?.kind !== next) choose();
  }

  function chooseRelation(link: GraphLink) {
    if (kind && link.node.kind !== kind) {
      setKind(undefined);
      setPage(0);
    }
    focusSelection.current = true;
    choose(link.path);
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopyState({url, copied: true});
    } catch {
      setCopyState({url, copied: false});
    }
  }

  function typeLabel(node: KnowledgeNode) {
    return <span className="knowledge-type" data-kind={node.kind}>{t.types[node.kind]}</span>;
  }

  function fileLabel(file: KnowledgeDocument) {
    return file.role && file.role !== 'document' && file.role !== 'delta' ? roles[file.role] : file.title;
  }

  return <div ref={workspace} className="knowledge-explorer" data-inspecting={mode === 'graph' && !!selected || undefined}>
    <div className="knowledge-toolbar">
      <label className="knowledge-search">{t.search}
        <input ref={searchInput} type="search" value={query} onChange={event => {
          setQuery(event.target.value);
          setPage(0);
          choose();
        }} />
      </label>
      <div className="knowledge-toggle" role="group" aria-label={t.presentation}>
        {(['graph', 'list'] as const).map(view => <button key={view} type="button" aria-pressed={mode === view}
          onClick={() => { setMode(view); setPage(0); }}>{view === 'graph' ? t.map : t.list}</button>)}
      </div>
    </div>
    <div className="knowledge-filters" role="group" aria-label={t.filterTypes}>
      <button type="button" aria-pressed={!kind} onClick={() => chooseFilter(undefined)}>
        {t.allTypes} <span>{nodes.length.toLocaleString(locale)}</span>
      </button>
      {kinds.map(type => <button key={type} type="button" data-kind={type} aria-pressed={kind === type}
        onClick={() => chooseFilter(kind === type ? undefined : type)}>
        {t.types[type]} <span>{(counts.get(type) ?? 0).toLocaleString(locale)}</span>
      </button>)}
    </div>
    {showResults && <section className="knowledge-results" data-search={!!needle} data-view={mode} aria-labelledby={resultsHeadingId}>
      <header>
        <h2 id={resultsHeadingId}>{needle ? t.results : t.materials} <small>{visibleHits.length.toLocaleString(locale)}</small></h2>
        {pages > 1 && <div className="knowledge-pages" role="group" aria-label={t.pagination}>
          <button type="button" aria-disabled={currentPage === 0}
            onClick={() => { if (currentPage > 0) setPage(currentPage - 1); }}>{t.previous}</button>
          <span role="status">{t.page(currentPage + 1, pages)}</span>
          <button type="button" aria-disabled={currentPage === pages - 1}
            onClick={() => { if (currentPage < pages - 1) setPage(currentPage + 1); }}>{t.next}</button>
        </div>}
      </header>
      {visibleHits.length ? <ul role="list">
        {visibleHits.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(({node, match}) => <li key={node.id}>
          <button type="button" aria-pressed={document?.path === match.path} onClick={() => inspect(match.path)}>
            <span className="knowledge-result-meta">{typeLabel(node)}{node.address && <span className="id">{node.address}</span>}</span>
            <strong>{node.title}</strong>
            {!!needle && <>
              <small className="knowledge-match-path">{match.path}{match.line ? `:${match.line}` : ''}</small>
              {match.excerpt && match.excerpt !== node.title && <small className="knowledge-excerpt">{match.excerpt}</small>}
            </>}
          </button>
        </li>)}
      </ul> : <p role="status">{needle ? t.noResults : t.noMaterials}</p>}
    </section>}
    {mode === 'graph' && (visibleNodes.length ? <KnowledgeGraph key={kind ?? 'all'} nodes={visibleNodes} edges={visibleEdges}
      selectedId={selected?.id} onSelect={inspectNode}
      label={label} linkName={graphLinkName} copy={t} /> : <p className="knowledge-empty" role="status">{t.noMaterials}</p>)}
    {!selected && selection && <div className="knowledge-empty">
      <p role="status">{t.missing} <code>{selection}</code></p>
      {onOpenBoardRecord && board.aliases.has(selection) &&
        <button type="button" onClick={() => onOpenBoardRecord(selection)}>{t.openBoardRecord}</button>}
    </div>}
    {selected && document && <section className="knowledge-inspector" aria-labelledby={selectionHeadingId}>
      <header>
        <div>
          <p className="knowledge-document-type">{typeLabel(selected)} {selected.address && <span className="id">{selected.address}</span>}</p>
          <h2 id={selectionHeadingId} ref={selectionHeading} tabIndex={-1}>{selected.title}</h2>
          <p className="knowledge-document-meta">
            {selected.status && <span className="chip">{selected.status}</span>}
            {selected.storage?.startsWith('archiv') && <span className="chip">{t.archive}</span>}
            {selected.date && <span>{t.date} <time dateTime={selected.date}>{selected.date}</time></span>}
            {selected.archiveDate && <span>{t.archiveDate} <time dateTime={selected.archiveDate}>{selected.archiveDate}</time></span>}
          </p>
        </div>
        <div className="knowledge-actions">
          {sourceLink(document.path)}
          {url && <button type="button" onClick={() => void copyLink(url)}>{t.copy}</button>}
          <button type="button" onClick={() => { choose(); searchInput.current?.focus(); }}>{t.clearSelection}</button>
        </div>
      </header>
      {url && copyState?.url === url && (copyState.copied
        ? <p role="status">{t.copied}</p>
        : <label>{t.copyManually}<input readOnly value={url} onFocus={event => event.currentTarget.select()} /></label>)}
      <div className="knowledge-inspector-body">
        <section className="knowledge-links" aria-labelledby={linksHeadingId}>
          <h3 id={linksHeadingId} ref={linksHeading} tabIndex={-1}>
            {target ? t.linkedFiles(target.title) : t.links} <small>{shownLinks.length.toLocaleString(locale)}</small>
          </h3>
          {target && <button type="button" onClick={() => { setLinkTarget(undefined); linksHeading.current?.focus(); }}>{t.allLinks}</button>}
          {shownLinks.length ? <ul className="knowledge-neighbors" role="list">
            {shownLinks.map(link => {
              const {node, edge, path, artifact, key, incoming} = link;
              return <li key={key}>
                <p className="knowledge-relation"><span aria-hidden="true">{incoming ? '←' : '→'}</span> {t.relations[edge.kind][incoming ? 1 : 0]}</p>
                <button type="button" onClick={() => chooseRelation(link)} title={path}>
                  <span className="knowledge-result-meta">{typeLabel(node)}{node.address && <span className="id">{node.address}</span>}</span>
                  <strong>{node.title}</strong>
                  {artifact && <small>{fileLabel(artifact)} <code>{path}</code></small>}
                </button>
                <small className="knowledge-evidence">{t.evidence} <code>{edge.evidence.path}{edge.evidence.line ? `:${edge.evidence.line}` : ''}</code>{edge.evidence.field && ` (${edge.evidence.field})`}</small>
              </li>;
            })}
          </ul> : <p>{t.noLinks}</p>}
        </section>
        <article className="knowledge-document" aria-label={t.source}>
          <h3>{t.source}</h3>
          {selected.documents.length > 1 && <div className="knowledge-files" role="group" aria-label={t.documents}>
            {selected.documents.map(file => <button key={file.path} type="button" title={file.path}
              aria-pressed={file.path === document.path} onClick={() => choose(file.path)}>
              {fileLabel(file)}
            </button>)}
          </div>}
          <p className="id">{document.path}</p>
          {selected.errors?.length
            ? <><p role="alert" className="error">{selected.errors.join(' ')}</p><pre>{document.raw}</pre></>
            : <Markdown content={document.raw} experimental_document={documentContext(document.path)} />}
        </article>
      </div>
    </section>}
  </div>;
}

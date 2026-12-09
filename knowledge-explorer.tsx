import { useCallback, useEffect, useId, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Markdown, useRealtime, useRpc } from '@get-bb/plugin-sdk/app';
import { boardChoices } from './board-navigation';
import { KnowledgeGraph } from './knowledge-graph';
import { describeKnowledgeLink, type GraphLink } from './knowledge-graph-layout';
import { buildKnowledge, knowledgeLinks, searchKnowledge, type KnowledgeDocument, type KnowledgeNode } from './knowledge-model';
import type { sourceRpc } from './sources';
import { useBoardLocale } from './locales/board';
import { knowledge as en } from './locales/en/knowledge';
import enSpecs from './locales/en/specs';
import { knowledge as ru } from './locales/ru/knowledge';
import ruSpecs from './locales/ru/specs';
import './knowledge-explorer.css';

const pageSize = 30;

export function useKnowledgeCopy() {
  return useBoardLocale() === 'ru' ? ru : en;
}

type Props = Parameters<typeof buildKnowledge>[0] & {
  root: string;
  initialId?: string;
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

export function KnowledgeExplorer({root, tasks, records, specs, initialId, sourceLink, documentContext}: Props) {
  const t = useKnowledgeCopy();
  const roles = useBoardLocale() === 'ru' ? ruSpecs.roles : enSpecs.roles;
  const linksHeadingId = useId();
  const sourceId = useSourceId(root);
  const graph = useMemo(() => buildKnowledge({tasks, records, specs}), [tasks, records, specs]);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const [mode, setMode] = useState<'graph' | 'list'>('graph');
  const [selection, setSelection] = useState(initialId);
  const [copyState, setCopyState] = useState<{url: string; copied: boolean}>();
  const focusHeading = useRef<HTMLHeadingElement>(null);
  const hits = useMemo(() => searchKnowledge(graph, query, limit + 1), [graph, query, limit]);
  const selected = selection
    ? graph.nodes.get(graph.aliases.get(selection) ?? selection)
    : hits[0]?.node;
  const selectedPath = selection ?? hits[0]?.match.path;
  const document = selected?.documents.find(file => file.path === selectedPath) ?? selected?.documents[0];
  const url = document && sourceId && recordAddress(sourceId, document.path);
  const links = useMemo(() => selected
    ? knowledgeLinks(graph, selected.id).map(link => describeKnowledgeLink(selected.id, link))
    : [], [graph, selected]);

  function choose(path: string, moveFocus = false) {
    setSelection(path);
    setCopyState(undefined);
    if (moveFocus) focusHeading.current?.focus();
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

  function linkName({ edge, incoming }: GraphLink) {
    return t.relations[edge.kind][incoming ? 1 : 0];
  }

  function relation(link: GraphLink) {
    return <span className="knowledge-relation"><span aria-hidden="true">{link.incoming ? '←' : '→'}</span> {linkName(link)}</span>;
  }

  return <div className="knowledge-explorer">
    <div className="knowledge-top">
      <section className="knowledge-results" aria-label={t.results}>
        <label>{t.search}<input type="search" value={query} onChange={event => {
          setQuery(event.target.value);
          setSelection(undefined);
          setLimit(pageSize);
          setCopyState(undefined);
        }} /></label>
        {hits.length ? <ul>
          {hits.slice(0, limit).map(({node, match}) => <li key={node.id}>
            <button type="button" aria-pressed={selected?.id === node.id} onClick={() => choose(match.path)}>
              <span className="knowledge-result-meta">{typeLabel(node)}{node.address && <span className="id">{node.address}</span>}</span>
              <strong>{node.title}</strong>
              {query.trim() && match.excerpt && <small>{match.excerpt}</small>}
            </button>
          </li>)}
        </ul> : <p role="status">{t.noResults}</p>}
        {hits.length > limit && <button type="button" onClick={() => setLimit(limit + pageSize)}>{t.more}</button>}
      </section>
      <section className="knowledge-links" aria-labelledby={linksHeadingId}>
        <header>
          <h2 id={linksHeadingId} ref={focusHeading} tabIndex={-1}>
            {t.links}{selected && (mode === 'list' || !links.length) && <span className="knowledge-focus-name">{selected.title}</span>}
          </h2>
          {selected && links.length > 0 && <div className="knowledge-toggle" role="group" aria-label={t.links}>
            <button type="button" aria-pressed={mode === 'graph'} onClick={() => setMode('graph')}>{t.graph}</button>
            <button type="button" aria-pressed={mode === 'list'} onClick={() => setMode('list')}>{t.list}</button>
          </div>}
        </header>
        {selected && links.length > 0 && mode === 'graph' && <KnowledgeGraph key={selected.id}
          selected={selected} links={links} choose={path => choose(path, true)} label={node => t.types[node.kind]}
          relation={relation} linkName={linkName} copy={t} />}
        {selected && links.length > 0 && mode === 'list' && <div className="knowledge-connections knowledge-list">
          <ul className="knowledge-neighbors">
            {links.map(link => {
              const { node, edge, path, artifact, key } = link;
              return <li key={key}>
                {relation(link)}
                <button type="button" onClick={() => choose(path, true)} title={path}>
                  {typeLabel(node)}<strong>{node.title}</strong>
                  {artifact ? <small>{fileLabel(artifact)}</small> : node.address && <span className="id">{node.address}</span>}
                </button>
                <small className="knowledge-evidence">{edge.evidence.path}{edge.evidence.line ? `:${edge.evidence.line}` : ''}{edge.evidence.field && ` (${edge.evidence.field})`}</small>
              </li>;
            })}
          </ul>
        </div>}
        {selected && links.length === 0 && <p>{t.noLinks}</p>}
        {!selected && selection && <p role="status">{t.missing} <code>{selection}</code></p>}
      </section>
    </div>
    {selected && document && <article className="knowledge-document" aria-label={t.source}>
      <header>
        <div>
          <p className="knowledge-document-type">{typeLabel(selected)} {t.source}</p>
          <h2>{selected.title}</h2>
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
        </div>
      </header>
      {url && copyState?.url === url && (copyState.copied
        ? <p role="status">{t.copied}</p>
        : <label>{t.copyManually}<input readOnly value={url} onFocus={event => event.currentTarget.select()} /></label>)}
      {selected.documents.length > 1 && <div className="knowledge-files" role="group" aria-label={t.documents}>
        {selected.documents.map(file => <button key={file.path} type="button" aria-pressed={file.path === document.path} onClick={() => choose(file.path)}>
          {fileLabel(file)}
        </button>)}
      </div>}
      <p className="id">{document.path}</p>
      {selected.errors?.length
        ? <><p role="alert" className="error">{selected.errors.join(' ')}</p><pre>{document.raw}</pre></>
        : <Markdown content={document.raw} experimental_document={documentContext(document.path)} />}
    </article>}
  </div>;
}

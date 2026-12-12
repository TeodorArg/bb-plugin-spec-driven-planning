import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import { graphFit, graphWire, layoutKnowledgeGraph } from './knowledge-graph-layout';
import type { KnowledgeEdge, KnowledgeNode } from './knowledge-model';
import './knowledge-graph.css';

type Point = { x: number; y: number };
type Drag = { pointerId: number; nodeId?: string; start: Point; origin: Point; moved: boolean };
type View = { pan: Point; zoom?: number; moved: ReadonlyMap<string, Point> };
type Wire = { edge: KnowledgeEdge; offset: number };

type Props = {
  nodes: readonly KnowledgeNode[];
  edges: readonly KnowledgeEdge[];
  selectedId?: string;
  onSelect: (id: string) => void;
  label: (node: KnowledgeNode) => string;
  linkName: (edge: KnowledgeEdge, incoming?: boolean) => string;
  copy: {
    zoomIn: string;
    zoomOut: string;
    resetView: string;
    graphControls: string;
    fullscreen: string;
    exitFullscreen: string;
  };
};

const origin = { x: 0, y: 0 };
const initialView: View = { pan: origin, moved: new Map() };
const maxZoom = 3;
const nodeRadius = 12;
const directions = new Map([
  ['ArrowLeft', { x: -1, y: 0 }], ['ArrowRight', { x: 1, y: 0 }],
  ['ArrowUp', { x: 0, y: -1 }], ['ArrowDown', { x: 0, y: 1 }],
]);

function topology(nodes: readonly KnowledgeNode[], edges: readonly KnowledgeEdge[]) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const pairs = new Map<string, KnowledgeEdge[]>();
  const incident = new Map<string, number[]>();
  const induced = edges.filter(edge => byId.has(edge.from) && byId.has(edge.to));
  for (const edge of induced) {
    const ids = edge.from < edge.to ? [edge.from, edge.to] : [edge.to, edge.from];
    const key = JSON.stringify(ids);
    const group = pairs.get(key) ?? [];
    group.push(edge);
    pairs.set(key, group);
  }
  const wires: Wire[] = [];
  for (const group of pairs.values()) {
    group.forEach((edge, index) => {
      const offset = (index - (group.length - 1) / 2) * 18;
      for (const id of [edge.from, edge.to]) {
        const indexes = incident.get(id) ?? [];
        indexes.push(wires.length);
        incident.set(id, indexes);
      }
      wires.push({ edge, offset: edge.from < edge.to ? offset : -offset });
    });
  }
  return { byId, induced, incident, wires };
}

function showPoint(view: View, point: Point, size: { width: number; height: number }, fit: number): View {
  const zoom = view.zoom ?? fit;
  const radius = nodeRadius * zoom + 4;
  if (Math.abs(point.x * zoom + view.pan.x) + radius <= size.width / 2
      && Math.abs(point.y * zoom + view.pan.y) + radius <= size.height / 2) return view;
  return { ...view, pan: { x: -point.x * zoom, y: -point.y * zoom } };
}

function zoomView(view: View, fit: number, factor: number, anchor: Point): View {
  const current = view.zoom ?? fit;
  const zoom = Math.max(fit / 2, Math.min(maxZoom, current * factor));
  if (zoom === current) return view;
  const scale = zoom / current;
  return {
    ...view, zoom,
    pan: { x: anchor.x - (anchor.x - view.pan.x) * scale, y: anchor.y - (anchor.y - view.pan.y) * scale },
  };
}

function wirePath({ edge, offset }: Wire, positions: ReadonlyMap<string, Point>) {
  const from = positions.get(edge.from);
  const to = positions.get(edge.to);
  return from && to ? graphWire(from, to, offset) : undefined;
}

export function KnowledgeGraph({ nodes, edges, selectedId, onSelect, label, linkName, copy }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const arrow = useId();
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [moving, setMoving] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [size, setSize] = useState({ width: 680, height: 420 });
  const [view, setView] = useState(initialView);
  const [pointed, setPointed] = useState<string>();
  const [focused, setFocused] = useState<string>();

  const { byId, induced, incident, wires } = useMemo(() => topology(nodes, edges), [nodes, edges]);
  const aspect = Math.round(size.width / size.height * 4) / 4 || 0.25;
  const layout = useMemo(() => layoutKnowledgeGraph(nodes, induced, aspect), [nodes, induced, aspect]);
  const fit = useMemo(() => graphFit(layout.values(), size), [layout, size]);
  const positions = useMemo(() => view.moved.size
    ? new Map([...layout, ...view.moved]) : layout, [layout, view.moved]);
  const zoom = view.zoom ?? fit;

  const basePaths = useMemo(() => wires.map(wire => wirePath(wire, layout)), [layout, wires]);
  const paths = useMemo(() => {
    const affected = new Set<number>();
    for (const id of view.moved.keys()) {
      for (const index of incident.get(id) ?? []) affected.add(index);
    }
    if (!affected.size) return basePaths;
    const adjusted = [...basePaths];
    for (const index of affected) adjusted[index] = wirePath(wires[index], positions);
    return adjusted;
  }, [basePaths, incident, positions, view.moved, wires]);
  const renderedWires = useMemo(() => wires.map(({ edge }, index) => paths[index] && (
    <path key={index} data-kind={edge.kind} d={paths[index]} markerEnd={`url(#${arrow})`}>
      <title>{linkName(edge)}</title>
    </path>
  )), [arrow, linkName, paths, wires]);

  const connections = useMemo(() => {
    const indexes = selectedId ? incident.get(selectedId) ?? [] : [];
    const names = new Map<string, Set<string>>();
    for (const index of indexes) {
      const { edge } = wires[index];
      const outgoing = edge.from === selectedId;
      const id = outgoing ? edge.to : edge.from;
      const relations = names.get(id) ?? new Set();
      relations.add(`${outgoing ? '→' : '←'} ${linkName(edge, !outgoing)}`);
      names.set(id, relations);
    }
    return { indexes, names };
  }, [incident, linkName, selectedId, wires]);
  const highlightedWires = useMemo(() => connections.indexes.map(index => paths[index] && (
    <path key={index} d={paths[index]} data-kind={wires[index].edge.kind} markerEnd={`url(#${arrow}-active)`} />
  )), [arrow, connections, paths, wires]);
  const tabStop = focused && byId.has(focused) ? focused
    : selectedId && byId.has(selectedId) ? selectedId : nodes[0]?.id;
  const buttons = useMemo(() => nodes.map(node => {
    const point = positions.get(node.id);
    const relations = connections.names.get(node.id);
    return point && <button key={node.id} type="button" className="planning-graph-node"
      data-graph-node={node.id} data-kind={node.kind} data-connected={relations ? true : undefined}
      aria-label={`${node.title}. ${label(node)}`} aria-pressed={selectedId === node.id}
      aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown" tabIndex={node.id === tabStop ? 0 : -1}
      aria-description={relations && [...relations].join('. ')}
      style={{ left: point.x, top: point.y }} />;
  }), [connections, label, nodes, positions, selectedId, tabStop]);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.height : 1;
      const delta = event.deltaY * unit;
      if (!delta) return;
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const anchor = {
        x: event.clientX - rect.left - rect.width / 2,
        y: event.clientY - rect.top - rect.height / 2,
      };
      const factor = Math.exp(-Math.max(-160, Math.min(160, delta)) / 300);
      setView(current => zoomView(current, fit, factor, anchor));
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, [fit, size.height]);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const document = element.ownerDocument;
    const onFullscreenChange = () => setFullscreen(document.fullscreenElement === element);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    function onEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setExpanded(false);
    }
    const document = frame.current?.ownerDocument;
    document?.addEventListener('keydown', onEscape);
    return () => document?.removeEventListener('keydown', onEscape);
  }, [expanded]);

  useEffect(() => {
    if (!selectedId) return;
    const point = layout.get(selectedId);
    if (point) setView(current => showPoint(current, current.moved.get(selectedId) ?? point, size, fit));
  }, [selectedId, layout, size, fit]);

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current) return;
    const nodeId = (event.target as Element).closest<HTMLButtonElement>('[data-graph-node]')?.dataset.graphNode;
    drag.current = {
      pointerId: event.pointerId,
      nodeId,
      start: { x: event.clientX, y: event.clientY },
      origin: nodeId ? positions.get(nodeId) ?? origin : view.pan,
      moved: false,
    };
    suppressClick.current = false;
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.start.x;
    const dy = event.clientY - gesture.start.y;
    if (!gesture.moved) {
      if (Math.hypot(dx, dy) < 5) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      gesture.moved = true;
      suppressClick.current = true;
      setMoving(true);
    }
    const { nodeId, origin } = gesture;
    setView(current => nodeId
      ? { ...current, moved: new Map(current.moved).set(nodeId, { x: origin.x + dx / zoom, y: origin.y + dy / zoom }) }
      : { ...current, pan: { x: origin.x + dx, y: origin.y + dy } });
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    setMoving(false);
  }

  async function toggleFullscreen() {
    const element = frame.current;
    if (!element) return;
    const document = element.ownerDocument;
    if (document.fullscreenElement === element) {
      await document.exitFullscreen();
      return;
    }
    if (!expanded && document.fullscreenEnabled) {
      try {
        await element.requestFullscreen();
        return;
      } catch {
        // A host can deny native fullscreen.
      }
    }
    if (element.isConnected) setExpanded(!expanded);
  }

  async function selectNode(id: string) {
    const element = frame.current;
    const document = element?.ownerDocument;
    if (element && document?.fullscreenElement === element) {
      try {
        await document.exitFullscreen();
      } catch {
        if (document.fullscreenElement === element) return;
      }
    }
    setExpanded(false);
    onSelect(id);
  }

  const displayedId = moving ? undefined : focused ?? pointed ?? selectedId;
  const captionNode = displayedId ? byId.get(displayedId) : undefined;
  const captionPoint = captionNode && positions.get(captionNode.id);
  const captionX = captionPoint ? size.width / 2 + view.pan.x + captionPoint.x * zoom : 0;
  const captionY = captionPoint ? size.height / 2 + view.pan.y + captionPoint.y * zoom : 0;
  const captionGap = nodeRadius * zoom + 8;
  const captionHalf = Math.max(0, Math.min(110, size.width / 2 - 8));
  const above = captionY + captionGap + 84 > size.height;
  const relations = captionNode && connections.names.get(captionNode.id);
  const fullscreenLabel = fullscreen || expanded ? copy.exitFullscreen : copy.fullscreen;

  return <div ref={frame} className="planning-graph" data-expanded={expanded || undefined}>
    <div className="planning-graph-controls" role="group" aria-label={copy.graphControls}>
      <button type="button" onClick={() => setView(current => zoomView(current, fit, 1 / 1.25, origin))}
        disabled={zoom <= fit / 2} aria-label={copy.zoomOut} title={copy.zoomOut}>-</button>
      <span>{Math.round(zoom / fit * 100)}%</span>
      <button type="button" onClick={() => setView(current => zoomView(current, fit, 1.25, origin))}
        disabled={zoom >= maxZoom} aria-label={copy.zoomIn} title={copy.zoomIn}>+</button>
      <button type="button" onClick={() => setView(initialView)} aria-label={copy.resetView} title={copy.resetView}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" /><circle cx="12" cy="12" r="2.5" /></svg>
      </button>
      <button type="button" onClick={() => void toggleFullscreen()} aria-label={fullscreenLabel} title={fullscreenLabel}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={fullscreen || expanded ? 'M4 4l6 6m0-5v5H5m15 10-6-6m0 5v-5h5' : 'M10 14l-6 6m0-5v5h5m5-10 6-6m0 5V4h-5'} />
        </svg>
      </button>
    </div>
    <div ref={viewport} className="planning-graph-viewport" data-moving={moving || undefined}
      onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag}
      onPointerCancel={endDrag} onLostPointerCapture={endDrag}
      onPointerLeave={event => { if (!drag.current?.moved) endDrag(event); }}
      onClick={event => {
        const node = (event.target as Element).closest<HTMLButtonElement>('[data-graph-node]');
        if (node?.dataset.graphNode && !(event.detail && suppressClick.current)) void selectNode(node.dataset.graphNode);
      }}
      onFocus={event => {
        const node = event.target;
        const id = node.dataset.graphNode;
        if (!id || !node.matches(':focus-visible')) return;
        setFocused(id);
        const point = positions.get(id);
        if (point) setView(current => showPoint(current, point, size, fit));
      }}
      onKeyDown={event => {
        const direction = directions.get(event.key);
        const id = (event.target as HTMLElement).dataset.graphNode;
        const point = id && positions.get(id);
        if (!direction || !point || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        let nearest: string | undefined;
        let distance = Infinity;
        for (const [candidate, next] of positions) {
          if (!byId.has(candidate)) continue;
          const dx = next.x - point.x;
          const dy = next.y - point.y;
          if (dx * direction.x + dy * direction.y <= 0) continue;
          const score = Math.hypot(dx, dy) + 2 * Math.abs(dx * direction.y - dy * direction.x);
          if (score < distance) {
            nearest = candidate;
            distance = score;
          }
        }
        if (nearest) viewport.current?.querySelector<HTMLButtonElement>(`[data-graph-node="${CSS.escape(nearest)}"]`)
          ?.focus({ preventScroll: true });
      }}
      onBlur={() => setFocused(undefined)}
      onPointerOver={event => {
        if (event.pointerType !== 'touch') setPointed((event.target as HTMLElement).dataset.graphNode);
      }}
      onPointerOut={() => setPointed(undefined)}>
      <div className="planning-graph-stage" style={{ transform: `translate(${view.pan.x}px, ${view.pan.y}px) scale(${zoom})` }}>
        <svg className="planning-graph-wires" data-selection={selectedId && byId.has(selectedId) || undefined} aria-hidden="true">
          <defs>
            <marker id={arrow} viewBox="0 0 8 8" refX="8" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M 0 0 L 8 4 L 0 8 Z" />
            </marker>
            <marker id={`${arrow}-active`} viewBox="0 0 8 8" refX="8" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M 0 0 L 8 4 L 0 8 Z" />
            </marker>
          </defs>
          {renderedWires}
          <g className="planning-graph-active-wires">{highlightedWires}</g>
        </svg>
        {buttons}
      </div>
      {captionNode && captionPoint && captionX >= 0 && captionX <= size.width && captionY >= 0 && captionY <= size.height &&
        <div className="planning-graph-caption" data-above={above || undefined} aria-hidden="true" style={{
          left: Math.min(size.width - captionHalf - 8, Math.max(captionHalf + 8, captionX)),
          top: captionY + (above ? -captionGap : captionGap),
        }}>
          <small>{label(captionNode)}</small>
          <strong>{captionNode.title}</strong>
          {relations && <small>{[...relations].join(' · ')}</small>}
        </div>}
    </div>
  </div>;
}
